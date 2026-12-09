import Holidays from 'date-holidays';
import { BUDGET_MAX_PER_PERSON_USD, PlanRequest } from '@planner/shared';
import { isDeepNeighborhood } from '../kb/coverage';
import adjacency from '../kb/neighborhood-adjacency.json';
import type { HardConstraint, PlanContext, SearchPlan } from './types';

/**
 * Step 1, code only: turns the validated form into the context every later step uses.
 * No model involved, so it can't fail in interesting ways.
 */

const holidays = new Holidays('US', 'CA');
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const NEED_LABELS: Record<string, string> = {
  vegetarian: 'Vegetarian',
  vegan: 'Vegan',
  pescatarian: 'Pescatarian',
  gluten_free: 'Gluten-free',
  dairy_free: 'Dairy-free',
  halal: 'Halal',
  kosher: 'Kosher',
};
const ALLERGEN_LABELS: Record<string, string> = {
  peanut: 'Peanut',
  tree_nut: 'Tree nut',
  shellfish: 'Shellfish',
  fish: 'Fish',
  dairy: 'Dairy',
  egg: 'Egg',
  soy: 'Soy',
  wheat: 'Wheat',
  sesame: 'Sesame',
};

/** Days when weekly opening hours can't be trusted. */
function specialDayOn(date: string): PlanContext['specialDay'] {
  const found = holidays.isHoliday(new Date(`${date}T12:00:00`));
  if (!found) return null;
  const h = found.find((x) => x.type === 'public' || /Christmas Eve|New Year/.test(x.name));
  return h ? { name: h.name, type: h.type } : null;
}

export function intake(request: PlanRequest): PlanContext {
  const [y, m, d] = request.date.split('-').map(Number);
  const day = new Date(Date.UTC(y, m - 1, d));
  const weekdayName = WEEKDAYS[day.getUTCDay()];
  // The year is included so no model has to guess it (one wrote "14 Dec 2025" for a 2026 date).
  const dateLabel = `${weekdayName.slice(0, 3)} ${d} ${MONTHS[m - 1]} ${y}`;
  const specialDay = specialDayOn(request.date);
  const budgetMax = BUDGET_MAX_PER_PERSON_USD[request.budget];

  const hard: HardConstraint[] = [];
  if (request.neighborhood) hard.push({ key: 'location', label: `In ${request.neighborhood}`, webCheckable: false });
  hard.push({
    key: 'hours',
    label: `Open ${dateLabel} at ${request.time}${specialDay ? ` (${specialDay.name})` : ''}`,
    webCheckable: true,
  });
  if (budgetMax !== null) hard.push({ key: 'budget', label: `Mains up to $${budgetMax} per person`, webCheckable: false });
  if (request.groupSize >= 6) hard.push({ key: 'party_size', label: `Seats a group of ${request.groupSize}`, webCheckable: true });
  for (const n of request.dietary) {
    hard.push({
      key: `dietary.${n.need}`,
      label: `${NEED_LABELS[n.need]} (${n.count} ${n.count === 1 ? 'diner' : 'diners'})`,
      webCheckable: true,
    });
  }
  for (const a of request.allergies) {
    hard.push({
      key: `allergen.${a.allergen}`,
      label: `${ALLERGEN_LABELS[a.allergen]} allergy, ${a.severity} (${a.count} ${a.count === 1 ? 'diner' : 'diners'})`,
      webCheckable: false,
    });
  }

  return {
    request,
    weekdayName,
    dateLabel,
    specialDay,
    budgetMaxPerPersonUsd: budgetMax,
    hardConstraints: hard,
    requestedTier: request.neighborhood ? (isDeepNeighborhood(request.neighborhood) ? 'DEEP' : 'BASIC') : 'CITYWIDE',
    adjacentNeighborhoods: request.neighborhood ? ((adjacency as Record<string, string[]>)[request.neighborhood] ?? []) : [],
  };
}

/** Cuisine labels as they appear in the KB, for the code-only default plan. */
const CUISINE_SYNONYMS: Record<string, string[]> = {
  mexican: ['mexican', 'tacos', 'burrito', 'taqueria'],
  japanese: ['japanese', 'sushi', 'ramen', 'izakaya'],
  chinese: ['chinese', 'dim_sum', 'cantonese', 'dumpling', 'hotpot', 'sichuan', 'szechuan'],
  indian: ['indian', 'curry', 'nepalese', 'pakistani'],
  middle_eastern: ['middle_eastern', 'mediterranean', 'kebab', 'lebanese', 'turkish', 'persian', 'falafel'],
  mediterranean: ['mediterranean', 'middle_eastern', 'greek', 'lebanese', 'turkish'],
  italian: ['italian', 'pizza', 'pasta'],
  american: ['american', 'burger', 'diner', 'barbecue', 'southern', 'steak_house', 'sandwich'],
  vietnamese: ['vietnamese', 'pho'],
  seafood: ['seafood', 'fish', 'sushi'],
  ramen: ['ramen', 'noodle'],
  thai: ['thai'],
  korean: ['korean'],
};

function normalizeCuisine(c: string): string {
  return c.trim().toLowerCase().replace(/[\s-]+/g, '_');
}

/** The plan used when the planner model fails: the form taken literally, plus synonyms. */
export function defaultPlan(ctx: PlanContext): SearchPlan {
  const terms = new Set<string>();
  for (const c of ctx.request.cuisines.map(normalizeCuisine)) for (const t of CUISINE_SYNONYMS[c] ?? [c]) terms.add(t);
  return {
    cuisineTerms: [...terms],
    styleTerms: [...ctx.request.styles],
    neighborhoods: ctx.request.neighborhood ? [ctx.request.neighborhood] : null,
    fallbackNeighborhoods: ctx.adjacentNeighborhoods,
    dietaryStrategy: null,
    dietaryFriendlyCuisines: [],
    notesInterpretation: null,
    madeBy: 'default',
  };
}
