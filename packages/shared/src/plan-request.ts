import { z } from 'zod';

/**
 * What the preset form collects. Every field is a fixed choice except `notes`,
 * which is free text and is treated as untrusted input by the agents.
 */

export const DietaryNeed = z.enum([
  'vegetarian',
  'vegan',
  'pescatarian',
  'gluten_free',
  'dairy_free',
  'halal',
  'kosher',
]);
export type DietaryNeed = z.infer<typeof DietaryNeed>;

export const Allergen = z.enum([
  'peanut',
  'tree_nut',
  'shellfish',
  'fish',
  'dairy',
  'egg',
  'soy',
  'wheat',
  'sesame',
]);
export type Allergen = z.infer<typeof Allergen>;

export const Style = z.enum([
  'casual',
  'upscale',
  'lively',
  'quiet',
  'outdoor_seating',
  'family_friendly',
]);
export type Style = z.infer<typeof Style>;

/** Per-person budget bands, before tax and tip. */
export const BudgetBand = z.enum(['$', '$$', '$$$', '$$$$']);
export type BudgetBand = z.infer<typeof BudgetBand>;

export const BUDGET_MAX_PER_PERSON_USD: Record<BudgetBand, number | null> = {
  $: 20,
  $$: 40,
  $$$: 80,
  $$$$: null, // no ceiling
};

export const PlanRequest = z
  .object({
    /** null means "anywhere in San Francisco". */
    neighborhood: z.string().min(1).nullable(),
    groupSize: z.number().int().min(1).max(30),
    /** Empty means no preference. */
    cuisines: z.array(z.string().min(1)).max(8).default([]),
    /** How many people in the group have each need. */
    dietary: z
      .array(z.object({ need: DietaryNeed, count: z.number().int().min(1) }))
      .default([]),
    allergies: z
      .array(
        z.object({
          allergen: Allergen,
          severity: z.enum(['intolerance', 'severe']),
          count: z.number().int().min(1),
        }),
      )
      .default([]),
    budget: BudgetBand,
    styles: z.array(Style).default([]),
    /** Local San Francisco date and time. */
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD'),
    time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'HH:MM, 24-hour'),
    notes: z.string().max(500).optional(),
  })
  .superRefine((req, ctx) => {
    for (const d of req.dietary) {
      if (d.count > req.groupSize) {
        ctx.addIssue({
          code: 'custom',
          path: ['dietary'],
          message: `${d.count} people need ${d.need}, but the group is only ${req.groupSize}`,
        });
      }
    }
    for (const a of req.allergies) {
      if (a.count > req.groupSize) {
        ctx.addIssue({
          code: 'custom',
          path: ['allergies'],
          message: `${a.count} people have a ${a.allergen} allergy, but the group is only ${req.groupSize}`,
        });
      }
    }
  });
export type PlanRequest = z.infer<typeof PlanRequest>;
export type PlanRequestInput = z.input<typeof PlanRequest>;
