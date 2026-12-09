import type { PrismaClient } from '@prisma/client';
import type { KbMeta } from '../agents/planner';

/** Cuisine labels and neighborhood coverage, cached for 10 minutes. Used by the planner and the form. */

let cache: { at: number; meta: KbMeta & { neighborhoods: { name: string; tier: string; restaurants: number }[] } } | null = null;

export async function loadKbMeta(prisma: PrismaClient) {
  if (cache && Date.now() - cache.at < 10 * 60_000) return cache.meta;
  const [labels, hoods] = await Promise.all([
    prisma.$queryRaw<{ label: string; count: number }[]>`
      SELECT c AS label, count(*)::int AS count
      FROM "Restaurant", unnest(cuisines) c
      WHERE "permanentlyClosed" = false
      GROUP BY c HAVING count(*) >= 2
      ORDER BY count(*) DESC LIMIT 90`,
    prisma.$queryRaw<{ name: string; tier: string; restaurants: number }[]>`
      SELECT neighborhood AS name, max(tier::text) AS tier, count(*)::int AS restaurants
      FROM "Restaurant" WHERE "permanentlyClosed" = false
      GROUP BY neighborhood ORDER BY neighborhood`,
  ]);
  cache = { at: Date.now(), meta: { cuisineLabels: labels, neighborhoods: hoods } };
  return cache.meta;
}
