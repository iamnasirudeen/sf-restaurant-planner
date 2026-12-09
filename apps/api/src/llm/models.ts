/**
 * Which models handle which step, in fallback order (OpenRouter's `models` parameter tries
 * them in turn when one errors, is rate-limited or is down). Each chain crosses providers so
 * one provider's outage doesn't take the step down. Reasons: docs/DECISIONS.md and docs/PLAN.md.
 *
 * Override a chain for an experiment with MODEL_ROUTE_<ROLE>="a,b,c",
 * e.g. MODEL_ROUTE_PLANNER="anthropic/claude-opus-5.5".
 */
const DEFAULT_ROUTES = {
  planner: ['anthropic/claude-sonnet-5.5', 'openai/gpt-6.2-sol', 'google/gemini-4-hydrogen'],
  researcher: ['anthropic/claude-haiku-5.5', 'openai/gpt-6-luna', 'google/gemini-3.5-flash-lite'],
  checker: ['anthropic/claude-sonnet-5.5', 'openai/gpt-6.2-sol', 'google/gemini-4-hydrogen'],
  composer: ['anthropic/claude-sonnet-5.5', 'openai/gpt-6.2-sol', 'google/gemini-4-hydrogen'],
  extractor: ['anthropic/claude-haiku-5.5', 'openai/gpt-6-luna'],
  // Deliberately not Claude: the judge shouldn't grade its own model family's output.
  judge: ['openai/gpt-6.2-sol'],
} as const;

export type ModelRole = keyof typeof DEFAULT_ROUTES;

export function modelsFor(role: ModelRole): string[] {
  const override = process.env[`MODEL_ROUTE_${role.toUpperCase()}`];
  if (override) return override.split(',').map((m) => m.trim()).filter(Boolean);
  return [...DEFAULT_ROUTES[role]];
}
