import { z } from 'zod';

/** One sourced claim. Picks may only rely on claims that exist as Evidence. */
export const Evidence = z.object({
  id: z.string(),
  restaurantName: z.string(),
  restaurantId: z.string().nullable(),
  /** e.g. "hours", "dietary.halal", "price", "reservations". */
  field: z.string(),
  claim: z.string(),
  quote: z.string().nullable(),
  sourceUrl: z.string(),
  sourceType: z.enum(['kb', 'web']),
  retrievedAt: z.string(),
});
export type Evidence = z.infer<typeof Evidence>;

/**
 * verified   - a fresh source says it is satisfied
 * likely     - a source suggests it, but not explicitly (e.g. "several GF dishes" for a GF diner)
 * unverified - no source either way; shown to the user as "couldn't verify"
 * violated   - a source says it is NOT satisfied; such a candidate is never a pick
 */
export const ConstraintStatus = z.enum(['verified', 'likely', 'unverified', 'violated']);
export type ConstraintStatus = z.infer<typeof ConstraintStatus>;

export const ConstraintCheck = z.object({
  /** Human-readable, e.g. "Open Thu 25 Dec at 19:00", "Halal (1 diner)". */
  constraint: z.string(),
  status: ConstraintStatus,
  evidenceIds: z.array(z.string()),
  note: z.string().nullable(),
});
export type ConstraintCheck = z.infer<typeof ConstraintCheck>;

export const Pick = z.object({
  /** null when the restaurant came only from the live web, not the KB. */
  restaurantId: z.string().nullable(),
  name: z.string(),
  neighborhood: z.string().nullable(),
  address: z.string().nullable(),
  phone: z.string().nullable(),
  website: z.string().nullable(),
  whyItFits: z.string(),
  checks: z.array(ConstraintCheck),
  /** Plain statements of what we could not confirm. */
  couldNotVerify: z.array(z.string()),
  /** What to ask when calling ahead, if anything. */
  callAhead: z.string().nullable(),
});
export type Pick = z.infer<typeof Pick>;

export const Recommendation = z.object({
  summary: z.string(),
  picks: z.array(Pick).max(3),
  /** True when nothing passed the hard constraints. */
  noGoodMatch: z.boolean(),
  /** The closest relaxation to offer when noGoodMatch is true. */
  relaxationSuggestion: z.string().nullable(),
  caveats: z.array(z.string()),
  evidence: z.array(Evidence),
});
export type Recommendation = z.infer<typeof Recommendation>;
