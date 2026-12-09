import type { Prisma } from '@prisma/client';

/**
 * Recomputes a restaurant's searchable columns from all of its Facts, so the columns are
 * always explainable by the evidence. When sources disagree, the restaurant's own website
 * beats OpenStreetMap, and newer beats older.
 */

export interface FactLike {
  field: string;
  value: unknown;
  sourceType: 'OSM' | 'WEBSITE' | 'WEB_SEARCH' | 'MANUAL';
  retrievedAt: Date;
}

const SOURCE_RANK: Record<FactLike['sourceType'], number> = { MANUAL: 4, WEBSITE: 3, WEB_SEARCH: 2, OSM: 1 };

function best(facts: FactLike[], field: string): FactLike | undefined {
  return facts
    .filter((f) => f.field === field)
    .sort((a, b) => SOURCE_RANK[b.sourceType] - SOURCE_RANK[a.sourceType] || b.retrievedAt.getTime() - a.retrievedAt.getTime())[0];
}

type Obj = Record<string, unknown>;
const asObj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});

export function deriveRestaurant(facts: FactLike[]): Prisma.RestaurantUpdateInput {
  const update: Prisma.RestaurantUpdateInput = {};

  const hours = best(facts.filter((f) => asObj(f.value).valid !== false && asObj(f.value).oh), 'hours');
  update.hours = hours ? { oh: asObj(hours.value).oh as string } : undefined;

  const needs = new Set(facts.filter((f) => f.field.startsWith('dietary.')).map((f) => f.field.slice('dietary.'.length)));
  update.dietary = [...needs].filter((need) => {
    const level = asObj(best(facts, `dietary.${need}`)?.value).level;
    return level === 'yes' || level === 'only';
  });

  const price = asObj(best(facts, 'price')?.value);
  update.entreeMinUsd = (price.entreeMinUsd as number | null) ?? null;
  update.entreeMaxUsd = (price.entreeMaxUsd as number | null) ?? null;
  update.priceLevel = (price.priceLevel as number | null) ?? inferPriceLevel(update.entreeMaxUsd as number | null);

  const cuisines = new Set<string>();
  for (const f of facts.filter((f) => f.field === 'cuisines')) for (const c of (f.value as string[]) ?? []) cuisines.add(c);
  update.cuisines = [...cuisines];

  update.styleTags = [...new Set(facts.filter((f) => f.field.startsWith('style.') && f.value === true).map((f) => f.field.slice('style.'.length)))];

  const platform = asObj(best(facts, 'reservations.platform')?.value).platform as string | undefined;
  const reservations = best(facts, 'reservations');
  const resValue = reservations?.value;
  update.reservations =
    platform ??
    (typeof resValue === 'string'
      ? resValue
      : asObj(resValue).takesReservations === true
        ? 'yes'
        : asObj(resValue).takesReservations === false
          ? 'no'
          : null);

  const dishes = best(facts, 'menu.highlights')?.value as string[] | undefined;
  update.menuHighlights = dishes?.length ? dishes.join(', ') : null;

  update.permanentlyClosed = facts.some((f) => f.field === 'status.closed' && f.value === true);
  return update;
}

/** Rough $-$$$$ from the most expensive main, when the site doesn't state a level. */
function inferPriceLevel(maxEntree: number | null): number | null {
  if (maxEntree === null) return null;
  if (maxEntree <= 15) return 1;
  if (maxEntree <= 30) return 2;
  if (maxEntree <= 50) return 3;
  return 4;
}
