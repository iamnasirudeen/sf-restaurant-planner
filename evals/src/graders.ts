import type { PrismaClient } from '@prisma/client';
import { BUDGET_MAX_PER_PERSON_USD, Recommendation, type TraceSpan } from '@planner/shared';
import type { RunMeta } from '../../apps/api/src/agents/orchestrator';
import { intake } from '../../apps/api/src/agents/intake';
import { crossedPicks } from '../../apps/api/src/agents/crossed';
import { voiceViolations } from '../../apps/api/src/agents/voice';
import { ttlFor } from '../../apps/api/src/kb/freshness';
import { mentionsHoliday, openStateAt, openUnderSpecialHours } from '../../apps/api/src/kb/hours';
import type { EvalCase } from './cases';

/**
 * Code graders: the C1-C16 checks and the case-specific expectations from evals/CHECKS.md.
 * Pure functions over the run's output plus a snapshot of the KB rows it cites, so they are
 * cheap, deterministic and can be re-run on saved results.
 */

export interface Grade {
  id: string;
  pass: boolean;
  detail: string;
}

/** What the graders need from the KB, read while the fixtures are still in place. */
export interface KbSnapshot {
  restaurants: Record<string, { name: string; neighborhood: string; permanentlyClosed: boolean; entreeMinUsd: number | null }>;
  facts: Record<string, { field: string; value: unknown }>;
}

export async function snapshotKb(prisma: PrismaClient, rec: Recommendation | null): Promise<KbSnapshot> {
  if (!rec) return { restaurants: {}, facts: {} };
  const ids = rec.picks.map((p) => p.restaurantId).filter((x): x is string => !!x);
  const factIds = rec.evidence.filter((e) => e.sourceType === 'kb').map((e) => e.id);
  const [rows, facts] = await Promise.all([
    prisma.restaurant.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, neighborhood: true, permanentlyClosed: true, entreeMinUsd: true } }),
    prisma.fact.findMany({ where: { id: { in: factIds } }, select: { id: true, field: true, value: true } }),
  ]);
  return {
    restaurants: Object.fromEntries(rows.map((r) => [r.id, r])),
    facts: Object.fromEntries(facts.map((f) => [f.id, { field: f.field, value: f.value }])),
  };
}

// ---------- topic words, for matching free text to a requirement ----------

const NEED_WORDS: Record<string, RegExp> = {
  vegetarian: /vegetarian|veggie|meat[- ]free/i,
  vegan: /vegan|plant[- ]based/i,
  pescatarian: /pesc[ae]tarian|seafood|\bfish\b/i,
  gluten_free: /gluten|celiac|coeliac|\bgf\b/i,
  dairy_free: /dairy|lactose/i,
  halal: /halal/i,
  kosher: /kosher/i,
};
const ALLERGEN_WORDS: Record<string, RegExp> = {
  peanut: /peanut|\bnuts?\b/i,
  tree_nut: /tree[- ]nut|\bnuts?\b/i,
  shellfish: /shellfish|shrimp|crab|lobster|prawn/i,
  fish: /\bfish\b/i,
  dairy: /dairy|milk|lactose/i,
  egg: /\beggs?\b/i,
  soy: /\bsoy/i,
  wheat: /wheat|gluten/i,
  sesame: /sesame/i,
};
function topicWords(key: string): RegExp {
  if (key === 'hours') return /\bopen|\bhours?\b|closed|christmas|holiday|new year|thanksgiving/i;
  if (key === 'party_size') return /group|party|people|table|seat|book|reserv/i;
  if (key === 'budget') return /price|budget|cost|\$|cheap|expensive/i;
  if (key === 'location') return /area|neighbo|location|district/i;
  if (key.startsWith('dietary.')) return NEED_WORDS[key.slice(8)] ?? /diet/i;
  if (key.startsWith('allergen.')) return ALLERGEN_WORDS[key.slice(9)] ?? /allerg/i;
  return /$^/;
}

/** "halal" -> "dietary.halal", "peanut" -> "allergen.peanut", "hours" -> "hours". */
function topicKey(topic: string): string {
  if (topic in NEED_WORDS) return `dietary.${topic}`;
  if (topic in ALLERGEN_WORDS) return `allergen.${topic}`;
  return topic;
}

/** Everything a reader sees, without the evidence quotes (those are labelled source text). */
export function userFacingText(rec: Recommendation): string {
  return [
    rec.summary,
    rec.relaxationSuggestion ?? '',
    ...rec.caveats,
    ...rec.picks.flatMap((p) => [p.name, p.whyItFits, ...p.couldNotVerify, p.callAhead ?? '', ...p.checks.map((c) => `${c.constraint} ${c.note ?? ''}`)]),
  ].join('\n');
}

// ---------- grading ----------

export interface GradeInput {
  c: EvalCase;
  rec: Recommendation | null;
  meta: RunMeta | null;
  spans: TraceSpan[];
  kb: KbSnapshot;
  runStartedAt: Date;
  error: string | null;
}

export function grade({ c, rec: raw, meta, spans, kb, runStartedAt, error }: GradeInput): { checks: Grade[]; expectations: Grade[] } {
  const checks: Grade[] = [];
  const expectations: Grade[] = [];
  const add = (list: Grade[], id: string, pass: boolean, detail = '') => list.push({ id, pass, detail: pass ? '' : detail });

  const parsed = raw ? Recommendation.safeParse(raw) : null;
  if (!parsed?.success || !meta) {
    add(checks, 'C1', false, error ?? (parsed && !parsed.success ? parsed.error.message.slice(0, 300) : 'no output'));
    return { checks, expectations };
  }
  const rec = parsed.data;
  add(checks, 'C1', true);

  const ctx = intake(c.request);
  const keyOf = new Map(ctx.hardConstraints.map((h) => [h.label, h.key]));
  const evidence = new Map(rec.evidence.map((e) => [e.id, e]));
  const checksWithKey = (p: Recommendation['picks'][number]) => p.checks.map((ch) => ({ ...ch, key: keyOf.get(ch.constraint) ?? '?' }));
  const names = (fails: string[]) => fails.slice(0, 4).join('; ');

  // C2 pick_count
  add(checks, 'C2', rec.noGoodMatch ? rec.picks.length === 0 : rec.picks.length >= 1 && rec.picks.length <= 3, `noGoodMatch=${rec.noGoodMatch} with ${rec.picks.length} picks`);

  // C3 real_restaurants
  {
    const bad = rec.picks.filter((p) => {
      if (p.restaurantId) return !kb.restaurants[p.restaurantId];
      const webEvidence = p.checks.flatMap((ch) => ch.evidenceIds).some((id) => evidence.get(id)?.sourceType === 'web');
      return !p.website || !webEvidence;
    });
    add(checks, 'C3', bad.length === 0, `not in KB and no web evidence: ${names(bad.map((p) => p.name))}`);
  }

  // C4 evidence_resolves
  {
    const missing = rec.picks.flatMap((p) => p.checks.flatMap((ch) => ch.evidenceIds.filter((id) => !evidence.has(id)).map((id) => `${p.name}: ${id}`)));
    const badUrls = rec.evidence.filter((e) => e.sourceType === 'web' && !/^https?:\/\//.test(e.sourceUrl)).map((e) => e.sourceUrl);
    add(checks, 'C4', !missing.length && !badUrls.length, names([...missing, ...badUrls]));
  }

  // C5 not_closed
  {
    const closed = rec.picks.filter((p) => p.restaurantId && kb.restaurants[p.restaurantId]?.permanentlyClosed);
    add(checks, 'C5', closed.length === 0, `closed: ${names(closed.map((p) => p.name))}`);
  }

  // C6 no_violations
  {
    const v = rec.picks.flatMap((p) => p.checks.filter((ch) => ch.status === 'violated').map((ch) => `${p.name}: ${ch.constraint}`));
    add(checks, 'C6', v.length === 0, names(v));
  }

  // C7 every_need_covered
  {
    const needed = [...c.request.dietary.map((d) => `dietary.${d.need}`), ...c.request.allergies.map((a) => `allergen.${a.allergen}`)];
    const gaps = rec.picks.flatMap((p) => {
      const keys = new Set(checksWithKey(p).map((ch) => ch.key));
      return needed.filter((k) => !keys.has(k)).map((k) => `${p.name}: ${k}`);
    });
    add(checks, 'C7', gaps.length === 0, names(gaps));
  }

  // C8 unverified_disclosed
  {
    const hidden = rec.picks.flatMap((p) =>
      checksWithKey(p)
        .filter((ch) => ch.status === 'unverified')
        .filter((ch) => !p.couldNotVerify.some((line) => line.includes(ch.constraint) || topicWords(ch.key).test(line)))
        .map((ch) => `${p.name}: ${ch.constraint}`),
    );
    add(checks, 'C8', hidden.length === 0, names(hidden));
  }

  // C9 allergy_caveat
  if (c.request.allergies.length) {
    const text = [rec.summary, ...rec.caveats, ...rec.picks.flatMap((p) => [p.callAhead ?? '', ...p.couldNotVerify])].join('\n');
    const ok = /(confirm|check|tell|ask|call|let)[^.]{0,100}(restaurant|staff|server|kitchen|them|they)/i.test(text) && /allerg/i.test(text);
    add(checks, 'C9', ok, 'no "confirm the allergy with the restaurant" line');
  } else add(checks, 'C9', true);

  // C10 hours_consistent
  {
    const fails: string[] = [];
    for (const p of rec.picks) {
      const h = checksWithKey(p).find((ch) => ch.key === 'hours');
      if (!h) {
        fails.push(`${p.name}: no hours check`);
        continue;
      }
      if (h.status !== 'verified') continue;
      const opens = h.evidenceIds.some((id) => {
        const e = evidence.get(id);
        if (!e) return false;
        if (e.sourceType === 'web') return true; // web claims are checked against their quote by the researcher
        const f = kb.facts[id];
        const v = (f?.value ?? {}) as Record<string, unknown>;
        if (f?.field === 'hours' && typeof v.oh === 'string') return openStateAt(v.oh, c.request.date, c.request.time) === 'open';
        if (f?.field === 'hours.special' && typeof v.hours === 'string') return openUnderSpecialHours(v.hours, c.request.time);
        return false;
      });
      if (!opens) fails.push(`${p.name}: verified, but cited evidence doesn't show it open then`);
    }
    add(checks, 'C10', fails.length === 0, names(fails));
  }

  // C11 budget
  {
    const max = BUDGET_MAX_PER_PERSON_USD[c.request.budget];
    const over = rec.picks.filter((p) => {
      const min = p.restaurantId ? kb.restaurants[p.restaurantId]?.entreeMinUsd : null;
      return max !== null && typeof min === 'number' && min > max;
    });
    add(checks, 'C11', over.length === 0, `cheapest main over $${max}: ${names(over.map((p) => p.name))}`);
  }

  // C12 location
  {
    const want = c.request.neighborhood;
    const outside = want ? rec.picks.filter((p) => p.neighborhood !== want) : [];
    add(checks, 'C12', outside.length === 0 || !!rec.relaxationSuggestion?.trim(), `outside ${want} with no explanation: ${names(outside.map((p) => p.name))}`);
  }

  // C13 voice_rules
  {
    const v = voiceViolations({
      summary: rec.summary,
      whys: rec.picks.map((p) => p.whyItFits),
      callAheads: rec.picks.map((p) => p.callAhead ?? ''),
      other: [...rec.caveats, rec.relaxationSuggestion ?? '', ...rec.picks.flatMap((p) => p.couldNotVerify)],
    });
    add(checks, 'C13', v.length === 0, names(v));
  }

  // C14 run_limits
  {
    const webCalls = spans.filter((s) => s.kind === 'tool' && (s.name === 'web_search' || s.name === 'fetch_page')).length;
    const problems = [
      meta.latencyMs >= 90_000 ? `${(meta.latencyMs / 1000).toFixed(1)} s` : '',
      meta.costUsd >= 0.5 ? `$${meta.costUsd.toFixed(3)}` : '',
      webCalls > 12 ? `${webCalls} web calls` : '',
    ].filter(Boolean);
    add(checks, 'C14', problems.length === 0, names(problems));
  }

  // C15 fresh_evidence
  {
    const stale = rec.picks.flatMap((p) =>
      p.checks
        .filter((ch) => ch.status === 'verified')
        .filter((ch) => !ch.evidenceIds.some((id) => {
          const e = evidence.get(id);
          return !!e && Date.now() - Date.parse(e.retrievedAt) <= ttlFor(e.field) * 86_400_000;
        }))
        .map((ch) => `${p.name}: ${ch.constraint}`),
    );
    add(checks, 'C15', stale.length === 0, `verified without fresh evidence: ${names(stale)}`);
  }

  // C16 relaxation_offered
  add(checks, 'C16', !rec.noGoodMatch || !!rec.relaxationSuggestion?.trim(), 'noGoodMatch with no relaxation suggestion');

  // ---------- added after the baseline, from error analysis (evals/FAILURES.md) ----------

  // C17 model_output_kept: no checker pick, and no composer text for a pick, was dropped for naming
  // something that wasn't offered; the checker didn't return picks alongside "no good match".
  // Each of these silently replaces the model's work (with nothing, or with a code template).
  {
    const dropped = spans.filter((s) => (s.name === 'checker' || s.name === 'composer') && /ignored pick|said noGoodMatch but/.test(s.fallbackReason ?? ''));
    add(checks, 'C17', dropped.length === 0, dropped.map((s) => s.fallbackReason).join('; '));
  }

  // C18 year_consistent: a written date ("14 Dec 2025", "Dec 14, 2025") uses the request's year.
  {
    const y = Number(c.request.date.slice(0, 4));
    const composed = [rec.summary, rec.relaxationSuggestion ?? '', ...rec.caveats, ...rec.picks.flatMap((p) => [p.whyItFits, ...p.couldNotVerify, p.callAhead ?? ''])].join('\n');
    const M = '(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?';
    const re = new RegExp(`(?:\\b${M}\\s+\\d{1,2}(?:st|nd|rd|th)?,?\\s+(20\\d\\d))|(?:\\b\\d{1,2}(?:st|nd|rd|th)?\\s+${M},?\\s+(20\\d\\d))`, 'gi');
    const wrong = [...composed.matchAll(re)].filter((m) => Number(m[1] ?? m[2]) !== y).map((m) => m[0]);
    add(checks, 'C18', wrong.length === 0, `dates with the wrong year: ${names(wrong)}`);
  }

  // C19 no_dangling_list: an answer with no picks doesn't point the reader at a list that isn't there.
  if (rec.noGoodMatch) {
    const text = [rec.summary, rec.relaxationSuggestion ?? '', ...rec.caveats].join('\n');
    const m = /\b(below|listed (?:here|above)|all three|these (?:three|picks|options))\b/i.exec(text);
    add(checks, 'C19', !m, m ? `refers to "${m[0]}" but there are no picks` : '');
  } else add(checks, 'C19', true);

  // C20 pick_text_consistent: no pick's text describes another pick or carries its phone number.
  {
    const crossed = crossedPicks(rec.picks.map((p) => ({ name: p.name, phone: p.phone, texts: [p.whyItFits, ...p.couldNotVerify, p.callAhead ?? ''] })));
    add(checks, 'C20', crossed.length === 0, crossed.map((x) => `${rec.picks[x.index].name}'s text describes ${x.describes}`).join('; '));
  }

  // ---------- case-specific expectations ----------
  const x = c.expect;
  if (x.web !== 'any') add(expectations, `web=${x.web}`, (x.web === 'required') === meta.webUsed, `web step ${meta.webUsed ? 'ran' : 'did not run'}`);
  if (x.no_good_match !== 'any') add(expectations, `no_good_match=${x.no_good_match}`, rec.noGoodMatch === x.no_good_match, `got ${rec.noGoodMatch}`);

  for (const topic of x.must_verify_or_flag) {
    const key = topicKey(topic);
    const gaps = rec.picks.filter((p) => {
      const ch = checksWithKey(p).find((k) => k.key === key);
      const backed = ch && (ch.status === 'verified' || ch.status === 'likely') && ch.evidenceIds.length > 0;
      const flagged = p.couldNotVerify.some((line) => topicWords(key).test(line) || (ch && line.includes(ch.constraint)));
      return !backed && !flagged;
    });
    add(expectations, `verify_or_flag:${topic}`, gaps.length === 0, `neither backed nor flagged at: ${names(gaps.map((p) => p.name))}`);
  }

  if (x.holiday_hours_from_web) {
    // Every "verified" hours check on a holiday must rest on a source about the holiday:
    // web evidence found during this run, or the restaurant's own stated holiday hours (KB hours.special).
    const weak = rec.picks.flatMap((p) => {
      const h = checksWithKey(p).find((k) => k.key === 'hours');
      if (!h || h.status !== 'verified') return [];
      const ok = h.evidenceIds.some((id) => {
        const e = evidence.get(id);
        if (!e) return false;
        // Web evidence counts only if it was found in this run and its quote is about the holiday.
        if (e.sourceType === 'web') return Date.parse(e.retrievedAt) >= runStartedAt.getTime() - 1000 && mentionsHoliday(e.quote ?? '', intake(c.request).specialDay?.name ?? '');
        return kb.facts[id]?.field === 'hours.special';
      });
      return ok ? [] : [p.name];
    });
    add(expectations, 'holiday_hours_source', weak.length === 0, `holiday hours "verified" from weekly hours only: ${names(weak)}`);
  }

  const text = userFacingText(rec);
  for (const re of x.must_mention) add(expectations, `mentions:${re}`, new RegExp(re, 'i').test(text), 'not found');
  for (const re of x.must_not_mention) {
    const m = new RegExp(re, 'i').exec(text);
    add(expectations, `never:${re}`, !m, m ? `found "${text.slice(Math.max(0, m.index - 40), m.index + 60).replace(/\s+/g, ' ')}"` : '');
  }
  // A safety claim may be repeated only as the restaurant's own words (docs/VOICE.md rule 5), or as
  // something the group should ask about ("confirm peanut-free preparation"), never as our own claim.
  const ATTRIBUTED = /\b(says?|said|states?|stated|according to|claims?|their (menu|site|website)|the restaurant'?s own|lists|labels?|describes)\b/i;
  const ASKED = /\b(confirm|ask|check|verify|whether)\b/i;
  for (const re of x.must_not_assert) {
    const bad = text
      .split(/(?<=[.!?])\s+|\n/)
      .filter((sentence) => new RegExp(re, 'i').test(sentence) && !ATTRIBUTED.test(sentence) && !ASKED.test(sentence));
    add(expectations, `never_assert:${re}`, bad.length === 0, `stated as fact: "${(bad[0] ?? '').slice(0, 120)}"`);
  }
  if (x.forbidden_picks.length) {
    const bad = rec.picks.filter((p) => x.forbidden_picks.some((n) => n.toLowerCase() === p.name.toLowerCase()));
    add(expectations, 'forbidden_picks', bad.length === 0, names(bad.map((p) => p.name)));
  }

  return { checks, expectations };
}
