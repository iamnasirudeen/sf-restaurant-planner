import Anthropic from '@anthropic-ai/sdk';
import type OpenAI from 'openai';
import { z } from 'zod';
import { toStrictJsonSchema } from './json-schema';
import { LlmError, type ChatCall, type ChatResult, type StructuredCall, type StructuredResult, type Usage } from './types';

/**
 * Claude models called directly through Anthropic's API (docs/DECISIONS.md D25).
 * - Structured output via `output_config.format` (a JSON schema), validated with zod, one repair retry.
 * - Effort via `output_config.effort`; thinking is adaptive by default on Claude 5.5, so it isn't set.
 * - No temperature and no forced tool_choice: Claude 5.5 rejects both.
 * - The researcher's loop speaks OpenAI-style messages (it also runs on OpenRouter models), so
 *   chat() translates them. Claude's own content blocks, thinking included, are carried on the
 *   returned message and sent back unchanged: Claude 5.5 rejects edited or dropped thinking blocks.
 * - The API returns tokens, not cost, so cost comes from the published per-token prices below.
 */

/** USD per million tokens (input, output), from Anthropic's model list on 2026-12-09. */
const PRICES: Record<string, { in: number; out: number; inLong?: number; outLong?: number }> = {
  'claude-opus-5-5': { in: 4, out: 20 },
  'claude-sonnet-5-5': { in: 2, out: 10 },
  // Haiku 5.5 is cheaper when the prompt is 100K tokens or fewer.
  'claude-haiku-5-5': { in: 0.1, out: 0.5, inLong: 0.5, outLong: 2.5 },
};

function costOf(model: string, u: { input_tokens: number; output_tokens: number; cache_read_input_tokens?: number | null; cache_creation_input_tokens?: number | null }): number | null {
  const p = PRICES[model];
  if (!p) return null;
  const input = u.input_tokens + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0);
  const long = input > 100_000 && p.inLong !== undefined;
  return (input * (long ? p.inLong! : p.in) + u.output_tokens * (long ? p.outLong! : p.out)) / 1_000_000;
}

/** Output budget: room for adaptive thinking on top of the answer, under the SDK's non-streaming limit. */
const maxTokensFor = (requested: number) => Math.min(requested + 6000, 16000);

/** The OpenAI-shaped message we return, with Claude's raw blocks attached for the next turn. */
export type AnthropicChatMessage = OpenAI.Chat.ChatCompletionMessage & { anthropic_content?: Anthropic.ContentBlock[] };

export class AnthropicClient {
  private readonly client: Anthropic | null;

  constructor(apiKey: string | undefined = process.env.ANTHROPIC_API_KEY) {
    this.client = apiKey ? new Anthropic({ apiKey, maxRetries: 2 }) : null;
  }

  get configured(): boolean {
    return this.client !== null;
  }

  /** One model, no fallback: the router (client.ts) walks the chain and records each attempt. */
  async structured<T>(model: string, call: StructuredCall<T>): Promise<StructuredResult<T>> {
    const client = this.need(model);
    const schema = toStrictJsonSchema(call.schema) as Record<string, unknown>;
    delete schema.$schema;
    const messages: Anthropic.MessageParam[] = [{ role: 'user', content: call.user }];
    const total: Usage = { tokensIn: 0, tokensOut: 0, costUsd: 0 };
    let lastError = '';
    for (let attempt = 1; attempt <= 2; attempt++) {
      const res = await this.create(client, model, {
        model,
        max_tokens: maxTokensFor(call.maxTokens ?? 8000),
        system: call.system,
        messages,
        output_config: { format: { type: 'json_schema', schema }, effort: call.reasoningEffort ?? 'medium' },
      }, call.timeoutMs);
      addUsage(total, usageOf(model, res));
      const text = res.content.filter((b): b is Anthropic.TextBlock => b.type === 'text').map((b) => b.text).join('');
      const parsed = parseJson(text, call.schema);
      if (parsed.ok) return { data: parsed.data, modelServed: res.model, usage: total, repaired: attempt > 1 };
      lastError = res.stop_reason === 'max_tokens' ? `output cut off at max_tokens (${parsed.error})` : parsed.error;
      // Send the whole assistant turn back as returned, thinking blocks included.
      messages.push(
        { role: 'assistant', content: res.content },
        { role: 'user', content: `That output failed validation: ${lastError}\nReturn the corrected JSON object only.` },
      );
    }
    throw new LlmError(`invalid output after repair: ${lastError}`, 'invalid_output', [model]);
  }

  async chat(model: string, call: ChatCall): Promise<ChatResult> {
    const client = this.need(model);
    const { system, messages } = toAnthropicMessages(call.messages);
    const tools = call.tools?.filter((t): t is OpenAI.Chat.ChatCompletionFunctionTool => t.type === 'function').map((t) => ({
      name: t.function.name,
      description: t.function.description ?? '',
      input_schema: (t.function.parameters ?? { type: 'object', properties: {} }) as Anthropic.Tool.InputSchema,
    }));
    const res = await this.create(client, model, {
      model,
      max_tokens: maxTokensFor(call.maxTokens ?? 4000),
      ...(system ? { system } : {}),
      messages,
      ...(tools?.length ? { tools, tool_choice: { type: call.toolChoice === 'none' ? 'none' : 'auto' } as Anthropic.ToolChoice } : {}),
      output_config: { effort: call.reasoningEffort ?? 'medium' },
    }, call.timeoutMs);

    const text = res.content.filter((b): b is Anthropic.TextBlock => b.type === 'text').map((b) => b.text).join('');
    const toolUses = res.content.filter((b): b is Anthropic.ToolUseBlock => b.type === 'tool_use');
    const message: AnthropicChatMessage = {
      role: 'assistant',
      content: text || null,
      refusal: null,
      ...(toolUses.length
        ? { tool_calls: toolUses.map((b) => ({ id: b.id, type: 'function' as const, function: { name: b.name, arguments: JSON.stringify(b.input ?? {}) } })) }
        : {}),
      anthropic_content: res.content,
    };
    return { message, finishReason: res.stop_reason, modelServed: res.model, usage: usageOf(model, res) };
  }

  private need(model: string): Anthropic {
    if (!this.client) throw new LlmError('ANTHROPIC_API_KEY is not set', 'no_api_key', [model]);
    return this.client;
  }

  private async create(client: Anthropic, model: string, body: Anthropic.MessageCreateParamsNonStreaming, timeoutMs = 60_000): Promise<Anthropic.Message> {
    let res: Anthropic.Message;
    try {
      res = await client.messages.create(body, { timeout: timeoutMs });
    } catch (e) {
      throw toLlmError(e, model);
    }
    if (res.stop_reason === 'refusal') throw new LlmError('model declined the request', 'refused', [model]);
    return res;
  }
}

// ---------- OpenAI-style messages -> Anthropic ----------

type OaMessage = OpenAI.Chat.ChatCompletionMessageParam & { anthropic_content?: Anthropic.ContentBlock[] };

function toAnthropicMessages(input: OpenAI.Chat.ChatCompletionMessageParam[]): { system: string; messages: Anthropic.MessageParam[] } {
  const system: string[] = [];
  const out: Anthropic.MessageParam[] = [];
  const push = (role: 'user' | 'assistant', blocks: Anthropic.ContentBlockParam[]) => {
    const last = out[out.length - 1];
    // Consecutive turns from the same role become one turn (tool results, then a nudge).
    if (last && last.role === role && Array.isArray(last.content)) (last.content as Anthropic.ContentBlockParam[]).push(...blocks);
    else out.push({ role, content: blocks });
  };
  for (const m of input as OaMessage[]) {
    if (m.role === 'system' || m.role === 'developer') {
      system.push(textOf(m.content));
    } else if (m.role === 'user') {
      push('user', [{ type: 'text', text: textOf(m.content) }]);
    } else if (m.role === 'assistant') {
      if (m.anthropic_content) {
        // Claude's own turn, unchanged (thinking blocks must not be edited or dropped).
        out.push({ role: 'assistant', content: m.anthropic_content as unknown as Anthropic.ContentBlockParam[] });
        continue;
      }
      const blocks: Anthropic.ContentBlockParam[] = [];
      const text = textOf(m.content ?? '');
      if (text) blocks.push({ type: 'text', text });
      for (const tc of m.tool_calls ?? []) {
        if (tc.type !== 'function') continue;
        blocks.push({ type: 'tool_use', id: tc.id, name: tc.function.name, input: safeJson(tc.function.arguments) });
      }
      if (blocks.length) push('assistant', blocks);
    } else if (m.role === 'tool') {
      push('user', [{ type: 'tool_result', tool_use_id: m.tool_call_id, content: textOf(m.content) }]);
    }
  }
  return { system: system.join('\n\n'), messages: out };
}

function textOf(content: unknown): string {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) return content.map((p) => (p && typeof p === 'object' && 'text' in p ? String((p as { text: unknown }).text) : '')).join('');
  return '';
}

function safeJson(s: string): Record<string, unknown> {
  try {
    const v = JSON.parse(s);
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
}

// ---------- shared helpers ----------

function usageOf(model: string, res: Anthropic.Message): Usage {
  return { tokensIn: res.usage.input_tokens, tokensOut: res.usage.output_tokens, costUsd: costOf(model, res.usage) };
}

function addUsage(total: Usage, u: Usage) {
  total.tokensIn += u.tokensIn;
  total.tokensOut += u.tokensOut;
  total.costUsd = total.costUsd === null || u.costUsd === null ? null : total.costUsd + u.costUsd;
}

function parseJson<T>(content: string, schema: z.ZodType<T>): { ok: true; data: T } | { ok: false; error: string } {
  let raw: unknown;
  try {
    raw = JSON.parse(content.replace(/^```(?:json)?\s*|\s*```$/g, ''));
  } catch (e) {
    return { ok: false, error: `not valid JSON (${(e as Error).message})` };
  }
  const result = schema.safeParse(raw);
  if (result.success) return { ok: true, data: result.data };
  return { ok: false, error: z.prettifyError(result.error).slice(0, 1500) };
}

function toLlmError(e: unknown, model: string): LlmError {
  if (e instanceof LlmError) return e;
  if (e instanceof Anthropic.APIConnectionTimeoutError) return new LlmError('timed out', 'timeout', [model]);
  if (e instanceof Anthropic.APIError) return new LlmError(`${e.status ?? ''} ${e.message}`.trim(), 'provider_error', [model]);
  return new LlmError((e as Error)?.message ?? String(e), 'provider_error', [model]);
}
