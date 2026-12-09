import type { Candidate, ConstraintEvidence, PlanContext, WebDecision } from './types';

/**
 * THE FALLBACK RULE (docs/PLAN.md §2, docs/DECISIONS.md). Code, not a model, decides when the
 * knowledge base is enough, so the decision is the same every time and can be tested directly.
 *
 * The KB alone is enough when at least 3 candidates meet every web-checkable requirement
 * (hours, dietary needs, group size) with fresh evidence, and the day is not a holiday.
 *
 * Go to the live web when:
 *   - the requested neighborhood is BASIC tier (no menus or dietary evidence there), or
 *   - the day is a public holiday / Christmas Eve / New Year's Eve (weekly hours don't apply), or
 *   - fewer than 3 candidates are fully supported by fresh evidence.
 * Then: verify the open questions for the top candidates, and look for new ones if fewer than
 * 3 candidates are even viable.
 */

const ENOUGH = 3;
const MAX_VERIFY = 4;

/** A requirement that needs checking: web-checkable and not supported by fresh evidence. */
function isOpen(e: ConstraintEvidence, webCheckable: boolean): boolean {
  return webCheckable && !(e.satisfied === true && e.freshness === 'fresh');
}

export function decideWeb(ctx: PlanContext, candidates: Candidate[]): WebDecision {
  const webCheckable = new Map(ctx.hardConstraints.map((c) => [c.key, c.webCheckable]));
  const openQuestions = (c: Candidate) => c.constraints.filter((e) => isOpen(e, webCheckable.get(e.key) ?? false));
  const supported = candidates.filter((c) => openQuestions(c).length === 0);

  const reasons: string[] = [];
  let discover = false;

  if (ctx.requestedTier === 'BASIC') {
    reasons.push(`${ctx.request.neighborhood} is covered thinly: the KB has no menus or dietary evidence there.`);
    discover = true;
  }
  if (ctx.specialDay) {
    reasons.push(`${ctx.dateLabel} is ${ctx.specialDay.name}; weekly hours on record don't apply.`);
  }
  if (supported.length < ENOUGH) {
    reasons.push(
      supported.length === 0
        ? `No candidate has fresh evidence for every requirement.`
        : `Only ${supported.length} candidate${supported.length === 1 ? '' : 's'} ha${supported.length === 1 ? 's' : 've'} fresh evidence for every requirement.`,
    );
  }
  if (candidates.length < ENOUGH) {
    reasons.push(`Only ${candidates.length} viable candidate${candidates.length === 1 ? '' : 's'} in the KB; looking for more.`);
    discover = true;
  }

  const needed = reasons.length > 0;
  const verify = needed
    ? candidates
        .filter((c) => openQuestions(c).length > 0)
        .slice(0, MAX_VERIFY)
        .map((c) => ({
          restaurantId: c.restaurantId,
          name: c.name,
          website: c.website,
          topics: openQuestions(c).map((e) => ({ key: e.key, label: e.label })),
        }))
    : [];

  return { needed, reasons, discover, verify };
}
