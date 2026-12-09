/**
 * Which models handle which step, in fallback order. Claude IDs ("claude-sonnet-5-5") are called
 * on Anthropic's API directly; "provider/model" slugs go through OpenRouter (src/llm/client.ts).
 * Each chain ends on another provider, so one provider's outage doesn't take a step down.
 * Reasons: docs/DECISIONS.md D18, D25.
 *
 * Override a chain for an experiment with MODEL_ROUTE_<ROLE>="a,b,c",
 * e.g. MODEL_ROUTE_COMPOSER="openai/gpt-6.2-sol" to test the voice on another model.
 */
const DEFAULT_ROUTES = {
  planner: ['claude-sonnet-5-5', 'claude-opus-5-5', 'openai/gpt-6.2-sol', 'google/gemini-4-hydrogen'],
  // The tool loop falls back across providers, not to another Claude model: Claude's thinking blocks
  // are tied to the model that wrote them, so a mid-loop switch between Claude models would be rejected.
  researcher: ['claude-haiku-5-5', 'openai/gpt-6-luna', 'google/gemini-3.5-flash-lite'],
  checker: ['claude-sonnet-5-5', 'claude-opus-5-5', 'openai/gpt-6.2-sol', 'google/gemini-4-hydrogen'],
  composer: ['claude-sonnet-5-5', 'claude-opus-5-5', 'openai/gpt-6.2-sol', 'google/gemini-4-hydrogen'],
  extractor: ['claude-haiku-5-5', 'claude-sonnet-5-5', 'openai/gpt-6-luna'],
  // Not Claude first: the judge shouldn't grade its own model family's output. Opus only if GPT is unavailable,
  // and the run's summary records which model judged.
  judge: ['openai/gpt-6.2-sol', 'claude-opus-5-5'],
} as const;

export type ModelRole = keyof typeof DEFAULT_ROUTES;

export function modelsFor(role: ModelRole): string[] {
  const override = process.env[`MODEL_ROUTE_${role.toUpperCase()}`];
  if (override) return override.split(',').map((m) => m.trim()).filter(Boolean);
  return [...DEFAULT_ROUTES[role]];
}
