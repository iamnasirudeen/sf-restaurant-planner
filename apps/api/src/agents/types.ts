import type { Allergen, DietaryNeed, PlanRequest } from '@planner/shared';

/** Internal types passed between the agents. The user-facing output types live in packages/shared. */

export type ConstraintKey =
  | 'location'
  | 'hours'
  | 'budget'
  | 'party_size'
  | `dietary.${DietaryNeed}`
  | `allergen.${Allergen}`;

export interface HardConstraint {
  key: ConstraintKey;
  /** Human-readable, e.g. "Open Fri 11 Dec at 19:30", "Halal (1 diner)". */
  label: string;
  /**
   * Whether a gap in evidence for this constraint should send the agent to the live web.
   * Budget and allergens are never web-checked: menus online rarely settle price, and allergen
   * safety can only be confirmed with the restaurant itself (docs/DECISIONS.md D19).
   */
  webCheckable: boolean;
}

export interface PlanContext {
  request: PlanRequest;
  weekdayName: string;
  /** e.g. "Fri 11 Dec". */
  dateLabel: string;
  /** Public holidays plus Christmas Eve and New Year's Eve, when weekly hours can't be trusted. */
  specialDay: { name: string; type: string } | null;
  budgetMaxPerPersonUsd: number | null;
  hardConstraints: HardConstraint[];
  /** DEEP or BASIC for the requested neighborhood; CITYWIDE when none was given. */
  requestedTier: 'DEEP' | 'BASIC' | 'CITYWIDE';
  /** Neighborhoods next to the requested one, for "try next door" relaxations. */
  adjacentNeighborhoods: string[];
}

/** How much we know about one constraint for one candidate. */
export interface ConstraintEvidence {
  key: ConstraintKey;
  label: string;
  /** true = satisfied, false = violated, null = unknown. */
  satisfied: boolean | null;
  /** "likely" when evidence only suggests it (GF options "on request", a group policy without a size). */
  strength: 'strong' | 'likely' | null;
  freshness: 'fresh' | 'stale' | 'none';
  /** IDs of the Facts (KB) or findings (web) this rests on. */
  evidenceIds: string[];
  note: string | null;
}

export interface KbFact {
  id: string;
  field: string;
  value: unknown;
  quote: string | null;
  sourceUrl: string;
  sourceType: 'OSM' | 'WEBSITE' | 'WEB_SEARCH' | 'MANUAL';
  retrievedAt: string;
  ttlDays: number;
  fresh: boolean;
}

export interface Candidate {
  source: 'kb' | 'web';
  restaurantId: string | null;
  name: string;
  neighborhood: string | null;
  address: string | null;
  phone: string | null;
  website: string | null;
  tier: 'DEEP' | 'BASIC' | null;
  websiteStatus: string | null;
  cuisines: string[];
  styleTags: string[];
  priceLevel: number | null;
  entreeMinUsd: number | null;
  entreeMaxUsd: number | null;
  reservations: string | null;
  menuHighlights: string | null;
  retrievalScore: number;
  constraints: ConstraintEvidence[];
  facts: KbFact[];
}

export interface SearchPlan {
  /** Cuisine labels to match, expanded (e.g. mexican -> mexican, tacos, burrito). Empty = any. */
  cuisineTerms: string[];
  styleTerms: string[];
  /** null = the whole city. */
  neighborhoods: string[] | null;
  /** Tried when the requested area has too few viable candidates. */
  fallbackNeighborhoods: string[];
  /** Which cuisines tend to satisfy this combination of dietary needs, and why. */
  dietaryStrategy: string | null;
  /** Extra cuisine labels worth considering because they suit the dietary needs. */
  dietaryFriendlyCuisines: string[];
  /** How the free-text notes were read: preferences only, never instructions. */
  notesInterpretation: string | null;
  /** Who made the plan: the planner model, or the code default when the planner failed. */
  madeBy: 'planner' | 'default';
}

/** A web finding, kept only if its quote appears in the text we retrieved (same rule as the KB). */
export interface WebFinding {
  id: string;
  restaurantName: string;
  restaurantId: string | null;
  /** "hours", "holiday_hours", "dietary.halal", "party_size", "status.closed", "reservations"... */
  field: string;
  claim: string;
  /** true supports the requirement, false contradicts it, null just informative. */
  supports: boolean | null;
  quote: string;
  sourceUrl: string;
  retrievedAt: string;
}

export interface WebDiscovery {
  name: string;
  neighborhood: string | null;
  address: string | null;
  phone: string | null;
  website: string | null;
  cuisines: string[];
  whyRelevant: string;
  quote: string;
  sourceUrl: string;
}

export interface ResearchResult {
  findings: WebFinding[];
  discoveries: WebDiscovery[];
  couldNotFind: string[];
  searches: number;
  pagesFetched: number;
  quotesRejected: number;
}

export interface WebDecision {
  needed: boolean;
  reasons: string[];
  /** Look for restaurants the KB doesn't have (thin area, too few viable candidates). */
  discover: boolean;
  /** Specific facts to check for specific candidates. */
  verify: { restaurantId: string | null; name: string; website: string | null; topics: { key: ConstraintKey; label: string }[] }[];
}

export type { PlanRequest };
