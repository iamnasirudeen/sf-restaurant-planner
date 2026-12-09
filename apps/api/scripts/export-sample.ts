/**
 * Exports a sample of the knowledge base for reviewers: data/sample/restaurants.jsonl (every
 * field plus every Fact with its quote and source), restaurants.csv (one row per restaurant)
 * and stats.json (coverage numbers for the whole KB). Selection is deterministic.
 *
 * Run: npm run kb:sample -w @planner/api
 */
import '../src/env';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { PrismaClient, type Prisma } from '@prisma/client';
import { isFresh } from '../src/kb/freshness';

const OUT = path.resolve(__dirname, '../../../data/sample');

type Row = Prisma.RestaurantGetPayload<{ include: { facts: true } }>;

const csvCell = (v: unknown) => {
  const s = v === null || v === undefined ? '' : Array.isArray(v) ? v.join('; ') : typeof v === 'object' ? JSON.stringify(v) : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

async function main() {
  const prisma = new PrismaClient();
  // Eval fixtures (evals/src/fixtures.ts) may be in the KB while an eval runs; they are test data.
  const all = await prisma.restaurant.findMany({
    where: { NOT: { osmId: { startsWith: 'fixture/' } } },
    include: { facts: true },
    orderBy: { name: 'asc' },
  });
  const now = new Date();

  // 10 per deep neighborhood with a readable site (most facts first), 6 deep ones whose site
  // blocked us or was dead, the restaurants the eval write-ups mention, and 10 basic-tier ones.
  const pick = new Map<string, Row>();
  const add = (rows: Row[]) => rows.forEach((r) => pick.set(r.id, r));
  for (const n of ['Mission', 'Tenderloin', 'Hayes Valley']) {
    add(all.filter((r) => r.neighborhood === n && r.websiteStatus === 'ok').sort((a, b) => b.facts.length - a.facts.length).slice(0, 10));
  }
  add(all.filter((r) => r.tier === 'DEEP' && (r.websiteStatus === 'blocked' || r.websiteStatus === 'unreachable')).slice(0, 6));
  add(all.filter((r) => ['Old Mandarin Islamic Restaurant', '4505 Burgers & BBQ', 'ABSteak', 'Absinthe Brasserie & Bar'].includes(r.name)));
  add(all.filter((r) => r.tier === 'BASIC' && ['Sunset/Parkside', 'Bayview Hunters Point', 'North Beach'].includes(r.neighborhood)).slice(0, 10));
  const sample = [...pick.values()].sort((a, b) => a.neighborhood.localeCompare(b.neighborhood) || a.name.localeCompare(b.name));

  mkdirSync(OUT, { recursive: true });
  const record = (r: Row) => ({
    id: r.id,
    osmId: r.osmId,
    name: r.name,
    neighborhood: r.neighborhood,
    tier: r.tier,
    address: r.address,
    phone: r.phone,
    website: r.website,
    websiteStatus: r.websiteStatus,
    permanentlyClosed: r.permanentlyClosed,
    cuisines: r.cuisines,
    priceLevel: r.priceLevel,
    entreeMinUsd: r.entreeMinUsd,
    entreeMaxUsd: r.entreeMaxUsd,
    hours: r.hours,
    dietary: r.dietary,
    styleTags: r.styleTags,
    reservations: r.reservations,
    menuHighlights: r.menuHighlights,
    facts: r.facts
      .sort((a, b) => a.field.localeCompare(b.field))
      .map((f) => ({
        field: f.field,
        value: f.value,
        quote: f.quote,
        sourceUrl: f.sourceUrl,
        sourceType: f.sourceType,
        method: f.method,
        retrievedAt: f.retrievedAt.toISOString(),
        ttlDays: f.ttlDays,
        freshAtExport: isFresh(f.retrievedAt, f.ttlDays, now),
      })),
  });
  writeFileSync(path.join(OUT, 'restaurants.jsonl'), sample.map((r) => JSON.stringify(record(r))).join('\n') + '\n');

  const cols = ['name', 'neighborhood', 'tier', 'address', 'phone', 'website', 'websiteStatus', 'cuisines', 'priceLevel', 'entreeMinUsd', 'entreeMaxUsd', 'hours', 'dietary', 'styleTags', 'reservations', 'menuHighlights', 'factCount'] as const;
  const csv = [cols.join(','), ...sample.map((r) => cols.map((c) => csvCell(c === 'factCount' ? r.facts.length : c === 'hours' ? (r.hours as { oh?: string } | null)?.oh : r[c])).join(','))];
  writeFileSync(path.join(OUT, 'restaurants.csv'), csv.join('\n') + '\n');

  // Coverage of the whole KB, not just the sample.
  const count = <T>(xs: T[], key: (x: T) => string) => xs.reduce<Record<string, number>>((m, x) => ((m[key(x)] = (m[key(x)] ?? 0) + 1), m), {});
  const facts = all.flatMap((r) => r.facts.map((f) => ({ ...f, tier: r.tier })));
  const deep = all.filter((r) => r.tier === 'DEEP');
  const has = (rows: Row[], field: string) => rows.filter((r) => r.facts.some((f) => f.field === field || f.field.startsWith(`${field}.`))).length;
  const stats = {
    exportedAt: now.toISOString(),
    restaurants: all.length,
    byTier: count(all, (r) => r.tier),
    byNeighborhoodTop12: Object.fromEntries(Object.entries(count(all, (r) => r.neighborhood)).sort((a, b) => b[1] - a[1]).slice(0, 12)),
    deepWebsiteStatus: count(deep, (r) => r.websiteStatus ?? 'not crawled'),
    deepCoverage: {
      restaurants: deep.length,
      withHours: has(deep, 'hours'),
      withHolidayHours: has(deep, 'hours.special'),
      withPrices: has(deep, 'price'),
      withDietaryFacts: has(deep, 'dietary'),
      withAllergenStatements: has(deep, 'allergen'),
      withReservationInfo: has(deep, 'reservations'),
      withMenuHighlights: has(deep, 'menu'),
    },
    factsBySource: count(facts, (f) => f.sourceType),
    factsByField: Object.fromEntries(Object.entries(count(facts, (f) => f.field.split('.')[0])).sort((a, b) => b[1] - a[1])),
    factsFreshAtExport: facts.filter((f) => isFresh(f.retrievedAt, f.ttlDays, now)).length,
    factsTotal: facts.length,
    sample: sample.length,
  };
  writeFileSync(path.join(OUT, 'stats.json'), JSON.stringify(stats, null, 2) + '\n');
  console.log(JSON.stringify({ sample: sample.length, restaurants: all.length, facts: facts.length, deepCoverage: stats.deepCoverage }, null, 2));
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
