import type { PrismaClient } from '@prisma/client';
import { searchKb } from '../kb/retrieve';
import type { Candidate, PlanContext, SearchPlan } from './types';

/**
 * The retriever step, code only. Widens the search in a fixed order until there are
 * enough viable candidates:
 *   1. the plan as given (requested area, cuisine required)
 *   2. the neighboring areas, if the requested one has fewer than 3
 *   3. the requested area without the cuisine requirement, if still fewer than 3
 * Each widening is recorded, so the trace and the final answer can say what was relaxed.
 */

export interface RetrievalResult {
  candidates: Candidate[];
  excluded: { name: string; reason: string }[];
  steps: { step: string; neighborhoods: string[] | null; cuisineTerms: string[]; relaxedCuisine: boolean; found: number }[];
  relaxations: string[];
}

const ENOUGH = 3;

export async function gatherCandidates(prisma: PrismaClient, ctx: PlanContext, plan: SearchPlan): Promise<RetrievalResult> {
  const out: RetrievalResult = { candidates: [], excluded: [], steps: [], relaxations: [] };
  const seen = new Set<string>();
  const add = (step: string, res: Awaited<ReturnType<typeof searchKb>>) => {
    let found = 0;
    for (const c of res.candidates) {
      if (seen.has(c.restaurantId!)) continue;
      seen.add(c.restaurantId!);
      out.candidates.push(c);
      found++;
    }
    out.excluded.push(...res.excluded);
    out.steps.push({ step, ...res.sql, found });
    return found;
  };

  add('requested', await searchKb(prisma, ctx, plan));

  if (out.candidates.length < ENOUGH && plan.neighborhoods && plan.fallbackNeighborhoods.length) {
    const found = add('neighboring areas', await searchKb(prisma, ctx, plan, { useFallbackArea: true, limit: 15 }));
    if (found) out.relaxations.push(`Also looked next door: ${plan.fallbackNeighborhoods.join(', ')}.`);
  }
  if (out.candidates.length < ENOUGH && plan.cuisineTerms.length) {
    const found = add('any cuisine', await searchKb(prisma, ctx, plan, { relaxCuisine: true, limit: 15 }));
    if (found) out.relaxations.push(`Widened beyond ${ctx.request.cuisines.join(', ') || 'the cuisine asked for'}.`);
  }
  return out;
}
