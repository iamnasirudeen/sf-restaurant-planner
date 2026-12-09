/**
 * Loads the OpenStreetMap snapshot (data/raw/osm_sf.json) into Postgres as the BASIC tier.
 *
 * Inclusion rule (docs/DECISIONS.md D7): a restaurant needs a valid phone number AND a website.
 * Kept: amenity=restaurant and independent amenity=fast_food (taquerias, delis...).
 * Dropped: cafes (mostly coffee shops, not group meals) and branded fast-food chains.
 * Every field we keep becomes a Fact row pointing back to the OSM object it came from.
 *
 * Run: npm run kb:osm -w @planner/api
 */
import '../src/env';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { Prisma, PrismaClient } from '@prisma/client';
import type { DietaryNeed } from '@planner/shared';
import { isDeepNeighborhood } from '../src/kb/coverage';
import { ttlFor } from '../src/kb/freshness';
import { isValidOpeningHours } from '../src/kb/hours';
import { neighborhoodAt } from '../src/kb/neighborhoods';
import {
  composeAddress,
  nameKey,
  normalizePhone,
  normalizeWebsite,
  parseCuisines,
} from '../src/kb/normalize';

const RAW = path.resolve(__dirname, '../../../data/raw/osm_sf.json');
const REPORT = path.resolve(__dirname, '../../../data/raw/osm-ingest-report.json');

const KEPT_AMENITIES = new Set(['restaurant', 'fast_food']);

/** OSM diet:* keys -> our dietary needs. */
const OSM_DIET: Record<string, DietaryNeed> = {
  vegan: 'vegan',
  vegetarian: 'vegetarian',
  gluten_free: 'gluten_free',
  halal: 'halal',
  kosher: 'kosher',
  lactose_free: 'dairy_free',
  pescetarian: 'pescatarian',
};

type OsmElement = {
  type: 'node' | 'way' | 'relation';
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
};

type FactInput = Omit<Prisma.FactCreateManyInput, 'restaurantId'>;

async function main() {
  const prisma = new PrismaClient();
  const raw = JSON.parse(readFileSync(RAW, 'utf8')) as {
    osm3s?: { timestamp_osm_base?: string };
    elements: OsmElement[];
  };
  const retrievedAt = new Date(raw.osm3s?.timestamp_osm_base ?? Date.now());

  const skipped: Record<string, number> = {};
  const skip = (why: string) => (skipped[why] = (skipped[why] ?? 0) + 1);
  const seen = new Set<string>();
  const perNeighborhood: Record<
    string,
    { total: number; hours: number; dietTagged: number; halal: number; glutenFree: number; vegan: number; cuisines: Set<string> }
  > = {};

  let loaded = 0;
  for (const el of raw.elements) {
    const tags = el.tags ?? {};
    if (!KEPT_AMENITIES.has(tags.amenity)) {
      skip(`amenity=${tags.amenity}`);
      continue;
    }
    if (tags.amenity === 'fast_food' && (tags.brand || tags['brand:wikidata'])) {
      skip('fast-food chain');
      continue;
    }
    if (!tags.name) {
      skip('no name');
      continue;
    }
    const lat = el.lat ?? el.center?.lat;
    const lng = el.lon ?? el.center?.lon;
    if (lat == null || lng == null) {
      skip('no location');
      continue;
    }
    const neighborhood = neighborhoodAt(lng, lat);
    if (!neighborhood) {
      skip('outside San Francisco');
      continue;
    }
    const rawPhone = tags.phone ?? tags['contact:phone'];
    const rawWebsite = tags.website ?? tags['contact:website'];
    const phone = normalizePhone(rawPhone);
    const website = normalizeWebsite(rawWebsite);
    if (!phone || !website) {
      if (!rawPhone && !rawWebsite) skip('no phone, no website');
      else if (!rawPhone) skip('website only, no phone');
      else if (!rawWebsite) skip('phone only, no website');
      else skip(!phone ? 'phone not a valid US number' : 'website not a valid URL');
      continue;
    }
    const key = `${nameKey(tags.name)}|${phone}`;
    if (seen.has(key)) {
      skip('duplicate');
      continue;
    }
    seen.add(key);

    const osmId = `${el.type}/${el.id}`;
    const sourceUrl = `https://www.openstreetmap.org/${osmId}`;
    const fact = (field: string, value: Prisma.InputJsonValue, quote: string): FactInput => ({
      field,
      value,
      quote,
      sourceUrl,
      sourceType: 'OSM',
      method: 'osm-tag',
      retrievedAt,
      ttlDays: ttlFor(field),
    });

    const facts: FactInput[] = [
      fact('phone', phone, `phone=${rawPhone}`),
      fact('website', website, `website=${rawWebsite}`),
    ];
    const address = composeAddress(tags);
    if (address) facts.push(fact('address', address, `addr:street=${tags['addr:street']}`));
    const cuisines = parseCuisines(tags.cuisine);
    if (cuisines.length) facts.push(fact('cuisines', cuisines, `cuisine=${tags.cuisine}`));

    let hours: Prisma.InputJsonValue | undefined;
    if (tags.opening_hours) {
      const valid = isValidOpeningHours(tags.opening_hours);
      facts.push(fact('hours', { oh: tags.opening_hours, valid }, `opening_hours=${tags.opening_hours}`));
      if (valid) hours = { oh: tags.opening_hours };
    }

    const dietary: DietaryNeed[] = [];
    for (const [osmKey, need] of Object.entries(OSM_DIET)) {
      const level = tags[`diet:${osmKey}`];
      if (!level) continue;
      facts.push(fact(`dietary.${need}`, { level }, `diet:${osmKey}=${level}`));
      if (level === 'yes' || level === 'only') dietary.push(need);
    }

    const styleTags: string[] = [];
    if (tags.outdoor_seating === 'yes') {
      styleTags.push('outdoor_seating');
      facts.push(fact('style.outdoor_seating', true, 'outdoor_seating=yes'));
    }
    if (tags.reservation) facts.push(fact('reservations', tags.reservation, `reservation=${tags.reservation}`));

    const base = {
      name: tags.name,
      address,
      lat,
      lng,
      neighborhood,
      phone,
      website,
      cuisines,
      hours: hours ?? Prisma.DbNull,
      dietary,
      styleTags,
      reservations: tags.reservation ?? null,
    };

    const tier = isDeepNeighborhood(neighborhood) ? 'DEEP' : 'BASIC';
    await prisma.$transaction(async (tx) => {
      const r = await tx.restaurant.upsert({
        where: { osmId },
        create: { osmId, tier, ...base },
        update: { tier, ...base },
      });
      await tx.fact.deleteMany({ where: { restaurantId: r.id, sourceType: 'OSM' } });
      await tx.fact.createMany({ data: facts.map((f) => ({ ...f, restaurantId: r.id })) });
    });
    loaded++;

    const n = (perNeighborhood[neighborhood] ??= {
      total: 0, hours: 0, dietTagged: 0, halal: 0, glutenFree: 0, vegan: 0, cuisines: new Set(),
    });
    n.total++;
    if (hours) n.hours++;
    if (Object.keys(tags).some((k) => k.startsWith('diet:'))) n.dietTagged++;
    if (dietary.includes('halal') || cuisines.some((c) => /halal|middle_eastern|pakistani|afghan|yemeni|arab|lebanese|turkish|persian|mediterranean/.test(c))) n.halal++;
    if (dietary.includes('gluten_free')) n.glutenFree++;
    if (dietary.includes('vegan')) n.vegan++;
    cuisines.forEach((c) => n.cuisines.add(c));
  }

  const table = Object.entries(perNeighborhood)
    .map(([name, s]) => ({
      neighborhood: name,
      restaurants: s.total,
      withHours: s.hours,
      dietTagged: s.dietTagged,
      halalOrLikely: s.halal,
      glutenFree: s.glutenFree,
      vegan: s.vegan,
      distinctCuisines: s.cuisines.size,
    }))
    .sort((a, b) => b.restaurants - a.restaurants);

  const report = { snapshot: retrievedAt.toISOString(), elements: raw.elements.length, loaded, skipped, byNeighborhood: table };
  writeFileSync(REPORT, JSON.stringify(report, null, 2));

  console.log(`OSM snapshot ${retrievedAt.toISOString()}: ${raw.elements.length} elements, ${loaded} loaded`);
  console.log('Skipped:', skipped);
  console.table(table);
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
