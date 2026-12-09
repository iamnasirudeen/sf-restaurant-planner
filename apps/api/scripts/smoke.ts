/**
 * Checks the API keys and both call shapes work, directly on each model (no fallback):
 *   1. a structured call on Claude Sonnet 5.5 and Haiku 5.5 (Anthropic API)
 *   2. a two-turn tool call on Haiku 5.5, sending Claude's thinking blocks back (the researcher's shape)
 *   3. one Tavily search
 * Run: npm run smoke -w @planner/api
 */
import '../src/env';
import type OpenAI from 'openai';
import { z } from 'zod';
import { LlmClient } from '../src/llm/client';
import { Tracer } from '../src/trace/tracer';

const llm = new LlmClient();

async function step(name: string, fn: () => Promise<string>): Promise<boolean> {
  const t = Date.now();
  try {
    console.log(`OK   ${name}: ${await fn()} (${Date.now() - t} ms)`);
    return true;
  } catch (e) {
    const err = e as { reason?: string; message: string };
    console.error(`FAIL ${name}: ${err.reason ?? ''} ${err.message}`);
    return false;
  }
}

async function structured(model: string) {
  const res = await llm.structured({
    name: 'smoke',
    models: [model],
    system: 'Answer with JSON only.',
    user: 'Name one dish a Mission District taqueria serves, and say if it is usually vegetarian.',
    schema: z.object({ dish: z.string(), usuallyVegetarian: z.boolean(), note: z.string().nullable() }),
    schemaName: 'smoke',
    maxTokens: 1000,
    reasoningEffort: 'low',
  });
  return `${JSON.stringify(res.data)} | served by ${res.modelServed} | tokens ${res.usage.tokensIn}/${res.usage.tokensOut} | $${res.usage.costUsd?.toFixed(5)}`;
}

async function toolLoop(model: string) {
  const tools: OpenAI.Chat.ChatCompletionTool[] = [
    {
      type: 'function',
      function: {
        name: 'opening_hours',
        description: 'Look up a restaurant\'s weekly opening hours.',
        parameters: { type: 'object', properties: { restaurant: { type: 'string' } }, required: ['restaurant'], additionalProperties: false },
      },
    },
  ];
  const messages: OpenAI.Chat.ChatCompletionMessageParam[] = [
    { role: 'system', content: 'Use the tool to answer. Then reply in one sentence.' },
    { role: 'user', content: 'Is Taqueria Smoke Test open at 13:00 on a Tuesday?' },
  ];
  const tracer = new Tracer('smoke');
  const root = tracer.start({ kind: 'step', name: 'smoke' });
  const first = await llm.chat({ name: 'turn 1', models: [model], messages, tools, maxTokens: 800, reasoningEffort: 'low', parent: root });
  const call = first.message.tool_calls?.find((c) => c.type === 'function');
  if (!call || call.type !== 'function') return `no tool call on turn 1 (finish: ${first.finishReason})`;
  // Pass the assistant turn back whole, as the researcher does (Claude's blocks ride on anthropic_content).
  messages.push({ ...(first.message as object), role: 'assistant' } as OpenAI.Chat.ChatCompletionMessageParam);
  messages.push({ role: 'tool', tool_call_id: call.id, content: 'Mo-Fr 11:00-21:00; Sa,Su 10:00-22:00' });
  const second = await llm.chat({ name: 'turn 2', models: [model], messages, tools, toolChoice: 'none', maxTokens: 800, reasoningEffort: 'low', parent: root });
  root.end();
  return `called ${call.function.name}(${call.function.arguments}) -> "${second.message.content}"`;
}

async function tavily() {
  const t = await fetch('https://api.tavily.com/search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.TAVILY_API_KEY}` },
    body: JSON.stringify({ query: 'Mission District San Francisco taqueria hours', max_results: 2, search_depth: 'basic' }),
  });
  if (!t.ok) throw new Error(`HTTP ${t.status}`);
  const body = (await t.json()) as { results?: { url: string }[] };
  return `${(body.results ?? []).length} results`;
}

async function main() {
  if (!llm.anthropic.configured) console.error('ANTHROPIC_API_KEY is not set in apps/api/.env');
  const results = [
    await step('structured on claude-sonnet-5-5', () => structured('claude-sonnet-5-5')),
    await step('structured on claude-haiku-5-5', () => structured('claude-haiku-5-5')),
    await step('tool loop on claude-haiku-5-5', () => toolLoop('claude-haiku-5-5')),
    await step('tavily search', tavily),
  ];
  if (results.includes(false)) process.exit(1);
}

void main();
