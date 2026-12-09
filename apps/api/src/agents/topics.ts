/**
 * Words that show a sentence is about a given requirement. Used to check that every unverified
 * requirement is actually disclosed (composer guarantee, eval check C8).
 */
const PATTERNS: Record<string, RegExp> = {
  hours: /\b(hours?|open|opens|opening|closed|closes|closing|christmas|holiday|new year)/i,
  party_size: /\b(group|party|parties|seat|seats|seating|table|book|booking|reserv)/i,
  budget: /\b(price|prices|priced|cost|budget|\$|expensive|cheap)/i,
  location: /\b(neighbou?rhood|area|located|location|next door|nearby)/i,
  'dietary.vegetarian': /\bvegetarian/i,
  'dietary.vegan': /\bvegan/i,
  'dietary.pescatarian': /\bpesc[ae]tarian/i,
  'dietary.gluten_free': /\b(gluten|celiac|coeliac|gf\b)/i,
  'dietary.dairy_free': /\b(dairy|lactose|milk)/i,
  'dietary.halal': /\bhalal/i,
  'dietary.kosher': /\bkosher/i,
  'allergen.peanut': /\b(peanut|nut)/i,
  'allergen.tree_nut': /\b(tree[- ]?nut|nut|almond|walnut|cashew)/i,
  'allergen.shellfish': /\b(shellfish|shrimp|crab|lobster)/i,
  'allergen.fish': /\bfish/i,
  'allergen.dairy': /\b(dairy|milk|lactose)/i,
  'allergen.egg': /\beggs?\b/i,
  'allergen.soy': /\bsoy/i,
  'allergen.wheat': /\b(wheat|gluten|celiac|coeliac)/i,
  'allergen.sesame': /\bsesame/i,
};

export function topicPattern(key: string): RegExp {
  return PATTERNS[key] ?? new RegExp(key.split('.').pop()!.replace(/_/g, '[ -]?'), 'i');
}

export function mentionsTopic(texts: string[], key: string): boolean {
  const re = topicPattern(key);
  return texts.some((t) => re.test(t));
}
