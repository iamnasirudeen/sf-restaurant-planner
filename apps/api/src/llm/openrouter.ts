import OpenAI from 'openai';
import { z } from 'zod';
import type { Span } from '../trace/tracer';
import { toStrictJsonSchema } from './json-schema';

/**
 * The one place every model call goes through (docs/DECISIONS.md D4).
 * - OpenRouter's `models` fallback chain; the response's `model` field records who served it.
 * - Strict JSON-schema output, validated with zod, with one repair retry on invalid output.
 * - `provider.require_parameters` so requests only route to endpoints supporting what we send.
 * - No `temperature`: Claude 5.x rejects it.
 * - A trace span per call: model requested vs served, tokens, cost, latency, fallback reason.
 */

export type LlmFailure = 'no_api_key' | 'timeout' | 'provider_error' | 'invalid_output' | 'refused';

export class LlmError extends Error {
  constructor(
    message: string,
    readonly reason: LlmFailure,
    readonly models: readonly string[],
  ) {
    super(message);
  }
}

export interface Usage {
  tokensIn: number;
  tokensOut: number;
  costUsd: number | null;
}

export interface StructuredCall<T> {
  /** Span name, e.g. "planner" or "extract:Taqueria X". */
  name: string;
  models: readonly string[];
  system: string;
  user: string;
  schema: z.ZodType<T>;
  /** Name for the JSON schema sent to the provider. */
  schemaName: string;
  maxTokens?: number;
  timeoutMs?: number;
  reasoningEffort?: 'low' | 'medium' | 'high';
  parent?: Span | null;
}

export interface StructuredResult<T> {
  data: T;
  modelServed: string;
  usage: Usage;
  repaired: boolean;
}

export interface ChatCall {
  name: string;
  models: readonly string[];
  messages: OpenAI.Chat.ChatCompletionMessageParam[];
  tools?: OpenAI.Chat.ChatCompletionTool[];
  maxTokens?: number;
  timeoutMs?: number;
  reasoningEffort?: 'low' | 'medium' | 'high';
  parent?: Span | null;
}

export interface ChatResult {
  message: OpenAI.Chat.ChatCompletionMessage;
  finishReason: string | null;
  modelServed: string;
  usage: Usage;
}

const BASE_URL = 'https://openrouter.ai/api/v1';

export class OpenRouterClient {
  private readonly client: OpenAI | null;

  constructor(apiKey: string | undefined = process.env.OPENROUTER_API_KEY) {
    this.client = apiKey
      ? new OpenAI({
          baseURL: BASE_URL,
          apiKey,
          maxRetries: 1,
          defaultHeaders: { 'X-Title': 'SF Restaurant Planner' },
        })
      : null;
  }

  get configured(): boolean {
    return this.client !== null;
  }

  async structured<T>(call: StructuredCall<T>): Promise<StructuredResult<T>> {
    const span = call.parent?.child({
      kind: 'llm',
      name: call.name,
      modelRequested: call.models.join(' → '),
      input: { system: clip(call.system), user: clip(call.user) },
    });
    const messages: OpenAI.Chat.ChatCompletionMessageParam[] = [
      { role: 'system', content: call.system },
      { role: 'user', content: call.user },
    ];
    const total: Usage = { tokensIn: 0, tokensOut: 0, costUsd: 0 };
    let lastError = '';

    try {
      for (let attempt = 1; attempt <= 2; attempt++) {
        const res = await this.complete({
          models: call.models,
          messages,
          maxTokens: call.maxTokens ?? 8000,
          timeoutMs: call.timeoutMs ?? 60_000,
          reasoningEffort: call.reasoningEffort,
          responseFormat: {
            type: 'json_schema',
            json_schema: { name: call.schemaName, strict: true, schema: toStrictJsonSchema(call.schema) },
          },
        });
        addUsage(total, res.usage);
        const content = res.message.content ?? '';
        const parsed = parseJson(content, call.schema);
        if (parsed.ok) {
          span?.end({
            modelServed: res.modelServed,
            ...total,
            fallbackReason: fallbackNote(call.models, res.modelServed, attempt > 1 ? lastError : null),
            output: parsed.data,
          });
          return { data: parsed.data, modelServed: res.modelServed, usage: total, repaired: attempt > 1 };
        }
        lastError = parsed.error;
        messages.push(
          { role: 'assistant', content },
          {
            role: 'user',
            content: `That output failed validation: ${parsed.error}\nReturn the corrected JSON object only.`,
          },
        );
      }
      throw new LlmError(`invalid output after repair: ${lastError}`, 'invalid_output', call.models);
    } catch (e) {
      const err = toLlmError(e, call.models);
      span?.fail(err, { ...total, fallbackReason: err.reason });
      throw err;
    }
  }

  /** A plain chat turn, optionally with tools; used by the agent loop that picks its own tool calls. */
  async chat(call: ChatCall): Promise<ChatResult> {
    const span = call.parent?.child({
      kind: 'llm',
      name: call.name,
      modelRequested: call.models.join(' → '),
      input: { messages: call.messages.length, lastMessage: clip(lastContent(call.messages)) },
    });
    try {
      const res = await this.complete({
        models: call.models,
        messages: call.messages,
        tools: call.tools,
        maxTokens: call.maxTokens ?? 4000,
        timeoutMs: call.timeoutMs ?? 60_000,
        reasoningEffort: call.reasoningEffort,
      });
      span?.end({
        modelServed: res.modelServed,
        ...res.usage,
        fallbackReason: fallbackNote(call.models, res.modelServed, null),
        output: {
          text: clip(res.message.content ?? ''),
          toolCalls: res.message.tool_calls?.map((t) => (t.type === 'function' ? t.function.name : t.type)),
          finishReason: res.finishReason,
        },
      });
      return res;
    } catch (e) {
      const err = toLlmError(e, call.models);
      span?.fail(err, { fallbackReason: err.reason });
      throw err;
    }
  }

  private async complete(opts: {
    models: readonly string[];
    messages: OpenAI.Chat.ChatCompletionMessageParam[];
    tools?: OpenAI.Chat.ChatCompletionTool[];
    maxTokens: number;
    timeoutMs: number;
    reasoningEffort?: 'low' | 'medium' | 'high';
    responseFormat?: Record<string, unknown>;
  }): Promise<ChatResult> {
    if (!this.client) throw new LlmError('OPENROUTER_API_KEY is not set', 'no_api_key', opts.models);
    // OpenRouter-specific fields (models, provider, usage, reasoning) are passed through as-is.
    const body: Record<string, unknown> = {
      model: opts.models[0],
      models: opts.models.length > 1 ? [...opts.models] : undefined,
      messages: opts.messages,
      max_tokens: opts.maxTokens,
      provider: { require_parameters: true },
      usage: { include: true },
    };
    if (opts.tools?.length) body.tools = opts.tools;
    if (opts.responseFormat) body.response_format = opts.responseFormat;
    if (opts.reasoningEffort) body.reasoning = { effort: opts.reasoningEffort };

    const res = (await this.client.chat.completions.create(
      body as unknown as OpenAI.Chat.ChatCompletionCreateParamsNonStreaming,
      { timeout: opts.timeoutMs },
    )) as OpenAI.Chat.ChatCompletion;

    const choice = res.choices?.[0];
    if (!choice) throw new LlmError('provider returned no choices', 'provider_error', opts.models);
    if (choice.finish_reason === 'content_filter') {
      throw new LlmError('model declined the request', 'refused', opts.models);
    }
    const usage = res.usage as (OpenAI.CompletionUsage & { cost?: number }) | undefined;
    return {
      message: choice.message,
      finishReason: choice.finish_reason ?? null,
      modelServed: res.model,
      usage: {
        tokensIn: usage?.prompt_tokens ?? 0,
        tokensOut: usage?.completion_tokens ?? 0,
        costUsd: typeof usage?.cost === 'number' ? usage.cost : null,
      },
    };
  }
}

function parseJson<T>(content: string, schema: z.ZodType<T>): { ok: true; data: T } | { ok: false; error: string } {
  let raw: unknown;
  try {
    // Some models wrap JSON in a code fence even in JSON mode.
    raw = JSON.parse(content.replace(/^```(?:json)?\s*|\s*```$/g, ''));
  } catch (e) {
    return { ok: false, error: `not valid JSON (${(e as Error).message})` };
  }
  const result = schema.safeParse(raw);
  if (result.success) return { ok: true, data: result.data };
  return { ok: false, error: z.prettifyError(result.error).slice(0, 1500) };
}

function toLlmError(e: unknown, models: readonly string[]): LlmError {
  if (e instanceof LlmError) return e;
  if (e instanceof OpenAI.APIConnectionTimeoutError) return new LlmError('timed out', 'timeout', models);
  if (e instanceof OpenAI.APIError) return new LlmError(`${e.status ?? ''} ${e.message}`.trim(), 'provider_error', models);
  return new LlmError((e as Error)?.message ?? String(e), 'provider_error', models);
}

function addUsage(total: Usage, u: Usage) {
  total.tokensIn += u.tokensIn;
  total.tokensOut += u.tokensOut;
  total.costUsd = total.costUsd === null || u.costUsd === null ? null : total.costUsd + u.costUsd;
}

function fallbackNote(models: readonly string[], served: string, repairReason: string | null): string | null {
  const notes: string[] = [];
  if (served && !served.startsWith(models[0])) notes.push(`primary ${models[0]} unavailable; served by ${served}`);
  if (repairReason) notes.push(`repaired invalid output: ${repairReason.slice(0, 200)}`);
  return notes.length ? notes.join('; ') : null;
}

function lastContent(messages: OpenAI.Chat.ChatCompletionMessageParam[]): string {
  const last = messages[messages.length - 1];
  return typeof last?.content === 'string' ? last.content : JSON.stringify(last?.content ?? '');
}

function clip(text: string, max = 4000): string {
  return text.length > max ? `${text.slice(0, max)}… [${text.length - max} more chars]` : text;
}
