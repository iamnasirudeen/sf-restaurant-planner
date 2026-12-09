/**
 * Checks the API keys work: one tiny structured call through OpenRouter, one Tavily search.
 * Run: npm run smoke -w @planner/api
 */
import '../src/env';
import { z } from 'zod';
import { modelsFor } from '../src/llm/models';
import { OpenRouterClient } from '../src/llm/openrouter';
import { Tracer } from '../src/trace/tracer';

async function main() {
  let failed = false;
  try {
    await openRouter();
  } catch (e) {
    failed = true;
    const err = e as { reason?: string; message: string };
    console.error('OpenRouter FAILED:', err.reason ?? '', err.message);
  }
  try {
    await tavily();
  } catch (e) {
    failed = true;
    console.error('Tavily FAILED:', (e as Error).message);
  }
  if (failed) process.exit(1);
}

async function openRouter() {
  const tracer = new Tracer('smoke');
  const root = tracer.start({ kind: 'step', name: 'smoke' });
  const llm = new OpenRouterClient();
  const res = await llm.structured({
    name: 'smoke',
    models: modelsFor('extractor'),
    parent: root,
    system: 'Answer with JSON only.',
    user: 'Name one dish a Mission District taqueria serves, and say if it is usually vegetarian.',
    schema: z.object({ dish: z.string(), usuallyVegetarian: z.boolean(), note: z.string().nullable() }),
    schemaName: 'smoke',
    maxTokens: 2000,
    reasoningEffort: 'low',
  });
  root.end();
  const span = tracer.all().find((s) => s.kind === 'llm')!;
  console.log(
    `OpenRouter OK: ${JSON.stringify(res.data)} | served by ${res.modelServed} | tokens ${res.usage.tokensIn}/${res.usage.tokensOut} | cost $${res.usage.costUsd} | ${span.latencyMs} ms`,
  );
}

async function tavily() {
  const t = await fetch('https://api.tavily.com/search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.TAVILY_API_KEY}` },
    body: JSON.stringify({ query: 'Mission District San Francisco taqueria hours', max_results: 2, search_depth: 'basic' }),
  });
  const body = (await t.json()) as { results?: { url: string }[]; detail?: unknown };
  console.log(
    `Tavily HTTP ${t.status} | results: ${(body.results ?? []).map((r) => r.url).join(', ')}${body.detail ? ` | detail: ${JSON.stringify(body.detail)}` : ''} | response keys: ${Object.keys(body).join(', ')}`,
  );
}

void main();
