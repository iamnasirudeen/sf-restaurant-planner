import type { Restaurant } from '@prisma/client';
import { BUDGET_MAX_PER_PERSON_USD } from '@planner/shared';
import type { Candidate, ConstraintEvidence, HardConstraint, KbFact, PlanContext } from '../agents/types';
import { isFresh, ttlFor } from './freshness';
import { coversPublicHolidays, openStateAt, openUnderSpecialHours, specialDayKeysFor } from './hours';

/**
 * For one KB restaurant: what do its Facts say about each hard constraint, and how fresh is it?
 * Pure code, deterministic, so the checker and the evals can rely on it.
 */

const SOURCE_RANK: Record<KbFact['sourceType'], number> = { MANUAL: 4, WEBSITE: 3, WEB_SEARCH: 2, OSM: 1 };
type Obj = Record<string, unknown>;
const asObj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});

function bestFact(facts: KbFact[], field: string, accept: (f: KbFact) => boolean = () => true): KbFact | undefined {
  return facts
    .filter((f) => f.field === field && accept(f))
    .sort(
      (a, b) =>
        Number(b.fresh) - Number(a.fresh) ||
        SOURCE_RANK[b.sourceType] - SOURCE_RANK[a.sourceType] ||
        Date.parse(b.retrievedAt) - Date.parse(a.retrievedAt),
    )[0];
}

const freshnessOf = (f: KbFact | undefined): ConstraintEvidence['freshness'] => (!f ? 'none' : f.fresh ? 'fresh' : 'stale');

export function toKbFact(f: {
  id: string;
  field: string;
  value: unknown;
  quote: string | null;
  sourceUrl: string;
  sourceType: KbFact['sourceType'];
  retrievedAt: Date;
  ttlDays: number;
}, now = new Date()): KbFact {
  return {
    id: f.id,
    field: f.field,
    value: f.value,
    quote: f.quote,
    sourceUrl: f.sourceUrl,
    sourceType: f.sourceType,
    retrievedAt: f.retrievedAt.toISOString(),
    ttlDays: f.ttlDays,
    fresh: isFresh(f.retrievedAt, f.ttlDays, now),
  };
}

function assessOne(ctx: PlanContext, c: HardConstraint, r: Restaurant, facts: KbFact[], inFallbackArea: boolean): ConstraintEvidence {
  const base = { key: c.key, label: c.label };
  const unknown = (note: string | null = null, f?: KbFact): ConstraintEvidence => ({
    ...base, satisfied: null, strength: null, freshness: freshnessOf(f), evidenceIds: f ? [f.id] : [], note,
  });
  const known = (satisfied: boolean, f: KbFact | undefined, note: string | null = null, strength: 'strong' | 'likely' = 'strong'): ConstraintEvidence => ({
    ...base, satisfied, strength: satisfied ? strength : null, freshness: freshnessOf(f), evidenceIds: f ? [f.id] : [], note,
  });

  switch (true) {
    case c.key === 'location': {
      const loc = [locationFactId(r)];
      if (!inFallbackArea) return { ...base, satisfied: true, strength: 'strong', freshness: 'fresh', evidenceIds: loc, note: null };
      return { ...base, satisfied: true, strength: 'likely', freshness: 'fresh', evidenceIds: loc, note: `Next door, in ${r.neighborhood}` };
    }

    case c.key === 'hours': {
      // On a holiday, the restaurant's own holiday hours ("Closed Christmas Day") come first.
      if (ctx.specialDay) {
        const keys = specialDayKeysFor(ctx.request.date, ctx.specialDay.type === 'public');
        const special = keys
          .map((k) => bestFact(facts, 'hours.special', (x) => asObj(x.value).day === k))
          .find((x): x is KbFact => !!x);
        if (special) {
          const hours = asObj(special.value).hours as string;
          const open = openUnderSpecialHours(hours, ctx.request.time);
          const said = hours === 'off' ? 'closed' : `open ${hours}`;
          return known(open, special, `Site says ${said} on ${ctx.specialDay.name}: "${special.quote}"`);
        }
      }
      const f = bestFact(facts, 'hours', (x) => asObj(x.value).valid !== false && typeof asObj(x.value).oh === 'string');
      if (!f) return unknown('No opening hours on record');
      const oh = asObj(f.value).oh as string;
      if (ctx.specialDay && !coversPublicHolidays(oh)) {
        return unknown(`Weekly hours on record say nothing about ${ctx.specialDay.name}`, f);
      }
      const state = openStateAt(oh, ctx.request.date, ctx.request.time);
      if (state === 'unknown') return unknown(`Hours "${oh}" don't settle this time`, f);
      const note = f.fresh ? `Hours on record: ${oh}` : `Hours on record are ${ageDays(f)} days old: ${oh}`;
      return known(state === 'open', f, note);
    }

    case c.key === 'budget': {
      const max = ctx.budgetMaxPerPersonUsd;
      const f = bestFact(facts, 'price');
      const price = asObj(f?.value);
      const min = price.entreeMinUsd as number | null | undefined;
      const top = price.entreeMaxUsd as number | null | undefined;
      if (max !== null && typeof min === 'number') {
        const range = `Mains from $${min}${top ? ` to $${top}` : ''}`;
        // Every main within budget: met. Only the cheapest ones: likely, since the group has to choose carefully.
        if (min > max) return known(false, f, range);
        if (typeof top === 'number' && top <= max) return known(true, f, range);
        return known(true, f, `${range}; only some mains fit $${max} a head`, 'likely');
      }
      if (max !== null && r.priceLevel) {
        const bandLevel = Object.keys(BUDGET_MAX_PER_PERSON_USD).indexOf(ctx.request.budget) + 1;
        return known(r.priceLevel <= bandLevel, f, `Price level ${'$'.repeat(r.priceLevel)}`, 'likely');
      }
      return unknown('No prices on record');
    }

    case c.key === 'party_size': {
      const n = ctx.request.groupSize;
      const res = bestFact(facts, 'reservations');
      const v = asObj(res?.value);
      if (typeof v.maxPartySize === 'number') {
        return known(v.maxPartySize >= n, res, `Site says parties up to ${v.maxPartySize}`);
      }
      if (typeof v.groupPolicy === 'string' && v.groupPolicy) {
        return known(true, res, `Group policy: ${v.groupPolicy}`, 'likely');
      }
      const platform = bestFact(facts, 'reservations.platform');
      const how = platform ? `books through ${asObj(platform.value).platform}` : r.reservations ? `reservations: ${r.reservations}` : null;
      return unknown(how ? `Group size not stated (${how})` : 'Nothing on record about groups', platform ?? res);
    }

    case c.key.startsWith('dietary.'): {
      const need = c.key.slice('dietary.'.length);
      const f = bestFact(facts, `dietary.${need}`);
      const level = asObj(f?.value).level;
      if (level === 'yes' || level === 'only') return known(true, f, f?.quote ? `"${f.quote}"` : null);
      if (level === 'limited') return known(true, f, f?.quote ? `Limited: "${f.quote}"` : 'Limited options', 'likely');
      if (level === 'no') return known(false, f, f?.quote ? `"${f.quote}"` : 'Not offered');
      // A vegan dish also suits vegetarian and dairy-free diners.
      if (need === 'vegetarian' || need === 'dairy_free') {
        const vegan = bestFact(facts, 'dietary.vegan');
        const vl = asObj(vegan?.value).level;
        if (vl === 'yes' || vl === 'only') return known(true, vegan, 'Has vegan dishes', 'likely');
      }
      return unknown('Nothing on record');
    }

    case c.key.startsWith('allergen.'): {
      // Allergen safety is never "verified" from data: only the restaurant can confirm it.
      // A statement about this allergen, else the site's general allergy policy if it has one.
      const f = bestFact(facts, c.key) ?? bestFact(facts, 'allergen.policy');
      const statement = asObj(f?.value).statement as string | undefined;
      return {
        ...base,
        satisfied: null,
        strength: null,
        freshness: freshnessOf(f),
        evidenceIds: f ? [f.id] : [],
        note: statement ? `Restaurant says: ${statement}` : 'Must be confirmed with the restaurant',
      };
    }
  }
  return unknown();
}

function ageDays(f: KbFact): number {
  return Math.round((Date.now() - Date.parse(f.retrievedAt)) / 86_400_000);
}

/**
 * The neighborhood comes from the restaurant's own record (OSM coordinates placed in a DataSF
 * neighborhood), not from a Fact row. It still needs an evidence item so a "verified" location
 * cites something checkable: the OSM record and its address.
 */
const locationFactId = (r: Restaurant) => `location:${r.id}`;
function locationFact(r: Restaurant): KbFact {
  return {
    id: locationFactId(r),
    field: 'location',
    value: { neighborhood: r.neighborhood, address: r.address, phone: r.phone, website: r.website, cuisines: r.cuisines, lat: r.lat, lng: r.lng },
    quote: [r.address ?? `${r.lat.toFixed(5)}, ${r.lng.toFixed(5)}`, `phone ${r.phone}`, r.cuisines.length ? `cuisine ${r.cuisines.join(';')}` : ''].filter(Boolean).join(' | '),
    sourceUrl: r.osmId && /^(node|way|relation)\//.test(r.osmId) ? `https://www.openstreetmap.org/${r.osmId}` : r.website,
    sourceType: 'OSM',
    retrievedAt: r.updatedAt.toISOString(),
    ttlDays: ttlFor('address'),
    fresh: true,
  };
}

export function toCandidate(
  ctx: PlanContext,
  r: Restaurant,
  rawFacts: Parameters<typeof toKbFact>[0][],
  score: number,
  requestedNeighborhoods: string[] | null,
): Candidate {
  const facts = [...rawFacts.map((f) => toKbFact(f)), locationFact(r)];
  const inFallbackArea = !!requestedNeighborhoods && !requestedNeighborhoods.includes(r.neighborhood);
  return {
    source: 'kb',
    restaurantId: r.id,
    name: r.name,
    neighborhood: r.neighborhood,
    address: r.address,
    phone: r.phone,
    website: r.website,
    tier: r.tier,
    websiteStatus: r.websiteStatus,
    cuisines: r.cuisines,
    styleTags: r.styleTags,
    priceLevel: r.priceLevel,
    entreeMinUsd: r.entreeMinUsd,
    entreeMaxUsd: r.entreeMaxUsd,
    reservations: r.reservations,
    menuHighlights: r.menuHighlights,
    retrievalScore: score,
    constraints: ctx.hardConstraints.map((c) => assessOne(ctx, c, r, facts, inFallbackArea)),
    facts,
  };
}

/** True when fresh evidence shows a hard requirement is NOT met. Such a candidate is never picked. */
export function hasFreshViolation(c: Candidate): boolean {
  return c.constraints.some((e) => e.satisfied === false && e.freshness === 'fresh');
}
