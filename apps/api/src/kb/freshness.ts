/**
 * How long each kind of fact stays trustworthy. A fact older than its TTL counts as
 * "unverified" at query time, which can trigger a live web check.
 * Reasons are in docs/PLAN.md (fields table) and docs/DECISIONS.md.
 */
export const TTL_DAYS = {
  phone: 180,
  website: 180,
  address: 365,
  cuisines: 365,
  hours: 21, // changes often; never covers holidays
  dietary: 90,
  allergen: 90,
  price: 90,
  reservations: 90,
  style: 180,
  menu: 90,
} as const;

export type FactKind = keyof typeof TTL_DAYS;

/** "dietary.halal" -> TTL for "dietary". */
export function ttlFor(field: string): number {
  const kind = field.split('.')[0] as FactKind;
  return TTL_DAYS[kind] ?? 90;
}

export function isFresh(retrievedAt: Date, ttlDays: number, now: Date = new Date()): boolean {
  return now.getTime() - retrievedAt.getTime() <= ttlDays * 86_400_000;
}
