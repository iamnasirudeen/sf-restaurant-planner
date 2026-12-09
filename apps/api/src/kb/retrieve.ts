import { Prisma, PrismaClient, Restaurant } from '@prisma/client';
import type { Candidate, PlanContext, SearchPlan } from '../agents/types';
import { hasFreshViolation, toCandidate } from './assess';

/**
 * The knowledge-base search tool (docs/DECISIONS.md D10): SQL filters for what must hold,
 * a score for what's preferred, then per-constraint evidence from each candidate's Facts.
 *
 * score = 3 x cuisine label match + 2 x full-text rank + 2 x dietary match
 *       + 1 x style match + 0.3 if DEEP tier (more evidence to work with)
 */

export interface RetrieveOptions {
  limit?: number;
  /** Search the fallback neighborhoods instead of the requested ones. */
  useFallbackArea?: boolean;
  /** Drop the cuisine requirement (when the strict search finds too little). */
  relaxCuisine?: boolean;
}

const sanitizeTerm = (t: string) => t.toLowerCase().replace(/[^a-z_ ]/g, '').trim();

export async function searchKb(
  prisma: PrismaClient,
  ctx: PlanContext,
  plan: SearchPlan,
  opts: RetrieveOptions = {},
): Promise<{ candidates: Candidate[]; excluded: { name: string; reason: string }[]; sql: { neighborhoods: string[] | null; cuisineTerms: string[]; relaxedCuisine: boolean } }> {
  const limit = opts.limit ?? 25;
  const neighborhoods = opts.useFallbackArea ? plan.fallbackNeighborhoods : plan.neighborhoods;
  const cuisineTerms = [...new Set([...plan.cuisineTerms, ...(opts.relaxCuisine ? plan.dietaryFriendlyCuisines : [])].map(sanitizeTerm).filter(Boolean))];
  const ftsWords = [...new Set([...cuisineTerms, ...plan.styleTerms.map(sanitizeTerm)].flatMap((t) => t.split(/[_ ]+/)).filter((w) => w.length > 2))];
  const ftsQuery = ftsWords.join(' OR ');
  const dietary = ctx.request.dietary.map((d) => d.need as string);
  const styles = plan.styleTerms.map(sanitizeTerm);

  const where: Prisma.Sql[] = [Prisma.sql`r."permanentlyClosed" = false`];
  if (neighborhoods && neighborhoods.length) where.push(Prisma.sql`r.neighborhood = ANY(${neighborhoods}::text[])`);
  const requireCuisine = cuisineTerms.length > 0 && !opts.relaxCuisine;
  if (requireCuisine) {
    where.push(
      Prisma.sql`(r.cuisines && ${cuisineTerms}::text[] OR r."searchDoc" @@ websearch_to_tsquery('english', ${cuisineTerms.map((t) => t.replace(/_/g, ' ')).join(' OR ')}))`,
    );
  }

  const rank = ftsQuery ? Prisma.sql`ts_rank(r."searchDoc", websearch_to_tsquery('english', ${ftsQuery}))` : Prisma.sql`0`;
  const rows = await prisma.$queryRaw<{ id: string; score: number }[]>`
    SELECT r.id,
      ( CASE WHEN cardinality(${cuisineTerms}::text[]) > 0 AND r.cuisines && ${cuisineTerms}::text[] THEN 3 ELSE 0 END
      + 2 * ${rank}
      + CASE WHEN cardinality(${dietary}::text[]) > 0 AND r.dietary && ${dietary}::text[] THEN 2 ELSE 0 END
      + CASE WHEN cardinality(${styles}::text[]) > 0 AND r."styleTags" && ${styles}::text[] THEN 1 ELSE 0 END
      + CASE WHEN r.tier = 'DEEP' THEN 0.3 ELSE 0 END
      )::float AS score
    FROM "Restaurant" r
    WHERE ${Prisma.join(where, ' AND ')}
    ORDER BY score DESC, r.name ASC
    LIMIT ${limit}`;

  if (!rows.length) return { candidates: [], excluded: [], sql: { neighborhoods, cuisineTerms, relaxedCuisine: !requireCuisine } };

  const ids = rows.map((r) => r.id);
  const [restaurants, facts] = await Promise.all([
    prisma.restaurant.findMany({ where: { id: { in: ids } } }),
    prisma.fact.findMany({ where: { restaurantId: { in: ids } } }),
  ]);
  const byId = new Map<string, Restaurant>(restaurants.map((r) => [r.id, r]));
  const candidates: Candidate[] = [];
  const excluded: { name: string; reason: string }[] = [];
  for (const row of rows) {
    const r = byId.get(row.id);
    if (!r) continue;
    const c = toCandidate(ctx, r, facts.filter((f) => f.restaurantId === r.id), row.score, plan.neighborhoods);
    if (hasFreshViolation(c)) {
      const why = c.constraints.find((e) => e.satisfied === false && e.freshness === 'fresh')!;
      excluded.push({ name: r.name, reason: `${why.label}: ${why.note ?? 'not met'}` });
      continue;
    }
    candidates.push(c);
  }
  return { candidates, excluded, sql: { neighborhoods, cuisineTerms, relaxedCuisine: !requireCuisine } };
}
