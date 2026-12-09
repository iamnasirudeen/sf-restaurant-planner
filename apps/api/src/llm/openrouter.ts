import OpenAI from 'openai';
import { z } from 'zod';
import { toStrictJsonSchema } from './json-schema';
import { LlmError, type ChatCall, type ChatResult, type StructuredCall, type StructuredResult, type Usage } from './types';

/**
 * Non-Anthropic models (GPT, Gemini) through OpenRouter: the cross-provider fallback (D25).
 * - Given a group of slugs, OpenRouter's own `models` parameter tries them in turn; the response's
 *   `model` field records who served it.
 * - Strict JSON-schema output, validated with zod, with one repair retry on invalid output.
 * - `provider.require_parameters` so requests only route to endpoints supporting what we send.
 * Spans and the cross-provider chain live in the router (client.ts).
 */

const BASE_URL = 'https://openrouter.ai/api/v1';

export class OpenRouterClient {
  private readonly client: OpenAI | null;

  constructor(apiKey: string | undefined = process.env.OPENROUTER_API_KEY) {
    this.client = apiKey
      ? new OpenAI({ baseURL: BASE_URL, apiKey, maxRetries: 1, defaultHeaders: { 'X-Title': 'SF Restaurant Planner' } })
      : null;
  }

  get configured(): boolean {
    return this.client !== null;
  }

  async structured<T>(models: readonly string[], call: StructuredCall<T>): Promise<StructuredResult<T>> {
    const messages: OpenAI.Chat.ChatCompletionMessageParam[] = [
      { role: 'system', content: call.system },
      { role: 'user', content: call.user },
    ];
    const total: Usage = { tokensIn: 0, tokensOut: 0, costUsd: 0 };
    let lastError = '';
    for (let attempt = 1; attempt <= 2; attempt++) {
      const res = await this.complete({
        models,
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
      if (parsed.ok) return { data: parsed.data, modelServed: res.modelServed, usage: total, repaired: attempt > 1 };
      lastError = parsed.error;
      messages.push(
        { role: 'assistant', content },
        { role: 'user', content: `That output failed validation: ${parsed.error}\nReturn the corrected JSON object only.` },
      );
    }
    throw new LlmError(`invalid output after repair: ${lastError}`, 'invalid_output', models);
  }

  async chat(models: readonly string[], call: ChatCall): Promise<ChatResult> {
    return this.complete({
      models,
      // Claude's raw blocks ride along on assistant messages; other providers don't want them.
      messages: call.messages.map((m) => {
        if (m.role !== 'assistant' || !('anthropic_content' in m)) return m;
        const { anthropic_content: _drop, ...rest } = m as typeof m & { anthropic_content?: unknown };
        return rest;
      }),
      tools: call.toolChoice === 'none' ? undefined : call.tools,
      maxTokens: call.maxTokens ?? 4000,
      timeoutMs: call.timeoutMs ?? 60_000,
      reasoningEffort: call.reasoningEffort,
    });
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

    let res: OpenAI.Chat.ChatCompletion;
    try {
      res = (await this.client.chat.completions.create(body as unknown as OpenAI.Chat.ChatCompletionCreateParamsNonStreaming, {
        timeout: opts.timeoutMs,
      })) as OpenAI.Chat.ChatCompletion;
    } catch (e) {
      throw toLlmError(e, opts.models);
    }
    const choice = res.choices?.[0];
    if (!choice) throw new LlmError('provider returned no choices', 'provider_error', opts.models);
    if (choice.finish_reason === 'content_filter') throw new LlmError('model declined the request', 'refused', opts.models);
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
