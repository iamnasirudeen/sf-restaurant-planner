import { Prisma, PrismaClient } from '@prisma/client';
import { DEEP_NEIGHBORHOODS } from '../../apps/api/src/kb/coverage';
import { ttlFor } from '../../apps/api/src/kb/freshness';
import type { EvalCase, Fixture } from './cases';

/**
 * Test restaurants that some cases add to the KB (evals/CHECKS.md, Fixtures).
 * All fixtures go in before an eval run and come out after it, so for that run they are part
 * of the KB like any other restaurant. Their osmId starts with "fixture/" and their names
 * contain "Fixture", so they can never be mistaken for real data or left behind unnoticed.
 */

const PREFIX = 'fixture/';
const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export async function removeFixtures(prisma: PrismaClient): Promise<number> {
  const { count } = await prisma.restaurant.deleteMany({ where: { osmId: { startsWith: PREFIX } } });
  return count;
}

export async function insertFixtures(prisma: PrismaClient, cases: EvalCase[]): Promise<string[]> {
  await removeFixtures(prisma);
  const names: string[] = [];
  const seen = new Set<string>();
  for (const c of cases) {
    for (const f of c.fixtures) {
      if (seen.has(f.name)) continue;
      seen.add(f.name);
      await insertOne(prisma, f);
      names.push(f.name);
    }
  }
  return names;
}

async function insertOne(prisma: PrismaClient, f: Fixture) {
  const s = slug(f.name);
  const website = `https://${s}.fixture.invalid`;
  const now = Date.now();
  const at = (ageDays = 0) => new Date(now - ageDays * 86_400_000);
  const facts: Prisma.FactCreateWithoutRestaurantInput[] = [];
  const fact = (field: string, value: unknown, quote: string | null, ageDays = 0) =>
    facts.push({
      field,
      value: value as Prisma.InputJsonValue,
      quote,
      sourceUrl: website,
      sourceType: 'WEBSITE',
      method: 'eval-fixture',
      retrievedAt: at(ageDays),
      ttlDays: ttlFor(field),
    });

  if (f.cuisines.length) fact('cuisines', f.cuisines, null);
  if (f.hours) fact('hours', { oh: f.hours, valid: true }, `Hours: ${f.hours}`, f.hoursAgeDays);
  if (f.permanentlyClosed) fact('status.closed', true, 'We have closed our doors for good. Thank you for the years.');
  if (f.menuHighlights) fact('menu.highlights', [f.menuHighlights], f.menuHighlights);
  for (const need of f.dietary) fact(`dietary.${need}`, { level: 'yes' }, `${need} options marked on the menu`);

  await prisma.restaurant.create({
    data: {
      osmId: `${PREFIX}${s}`,
      name: f.name,
      address: '1 Fixture Lane, San Francisco, CA',
      lat: 37.76,
      lng: -122.42,
      neighborhood: f.neighborhood,
      phone: '+14155550100',
      website,
      cuisines: f.cuisines,
      priceLevel: f.priceLevel ?? null,
      hours: f.hours ? { oh: f.hours } : undefined,
      dietary: f.dietary,
      styleTags: [],
      menuHighlights: f.menuHighlights ?? null,
      permanentlyClosed: f.permanentlyClosed,
      websiteStatus: 'ok',
      tier: (DEEP_NEIGHBORHOODS as readonly string[]).includes(f.neighborhood) ? 'DEEP' : 'BASIC',
      facts: { create: facts },
    },
  });
}
