import type OpenAI from 'openai';
import type { Span } from '../trace/tracer';
import { AnthropicClient } from './anthropic';
import { OpenRouterClient } from './openrouter';
import { LlmError, type ChatCall, type ChatResult, type StructuredCall, type StructuredResult, type Usage } from './types';

export { LlmError } from './types';
export type { ChatCall, ChatResult, StructuredCall, StructuredResult, Usage } from './types';

/**
 * The one place every model call goes through (docs/DECISIONS.md D4, D25).
 * Each step names a fallback chain (src/llm/models.ts). Claude IDs ("claude-sonnet-5-5") go to
 * Anthropic's API directly; "provider/model" slugs go to OpenRouter as one group, which tries them
 * in turn. The router walks the chain until a model answers, so an Anthropic outage falls back to
 * another provider and the reverse.
 * One trace span per logical call: the model requested (the whole chain), the one that served,
 * tokens and cost summed across attempts, and every failed attempt in the fallback reason.
 */

type Attempt = { provider: 'anthropic' | 'openrouter'; models: string[] };

/** Consecutive OpenRouter slugs form one attempt; each Claude ID is its own attempt. */
export function attemptsFor(models: readonly string[]): Attempt[] {
  const out: Attempt[] = [];
  for (const m of models) {
    if (!m.includes('/')) out.push({ provider: 'anthropic', models: [m] });
    else {
      const last = out[out.length - 1];
      if (last?.provider === 'openrouter') last.models.push(m);
      else out.push({ provider: 'openrouter', models: [m] });
    }
  }
  return out;
}

export class LlmClient {
  constructor(
    readonly anthropic = new AnthropicClient(),
    readonly openrouter = new OpenRouterClient(),
  ) {}

  get configured(): boolean {
    return this.anthropic.configured || this.openrouter.configured;
  }

  async structured<T>(call: StructuredCall<T>): Promise<StructuredResult<T>> {
    const span = call.parent?.child({
      kind: 'llm',
      name: call.name,
      modelRequested: call.models.join(' → '),
      input: { system: clip(call.system), user: clip(call.user) },
    });
    return this.walk(call.models, span, (a) =>
      a.provider === 'anthropic' ? this.anthropic.structured(a.models[0], call) : this.openrouter.structured(a.models, call),
    (res) => ({ output: res.data, note: res.repaired ? 'repaired invalid output' : null }));
  }

  /** A plain chat turn, optionally with tools; used by the agent loop that picks its own tool calls. */
  async chat(call: ChatCall): Promise<ChatResult> {
    const span = call.parent?.child({
      kind: 'llm',
      name: call.name,
      modelRequested: call.models.join(' → '),
      input: { messages: call.messages.length, lastMessage: clip(lastContent(call.messages)) },
    });
    return this.walk(call.models, span, (a) =>
      a.provider === 'anthropic' ? this.anthropic.chat(a.models[0], call) : this.openrouter.chat(a.models, call),
    (res) => ({
      output: {
        text: clip(res.message.content ?? ''),
        toolCalls: res.message.tool_calls?.map((t) => (t.type === 'function' ? t.function.name : t.type)),
        finishReason: res.finishReason,
      },
      note: null,
    }));
  }

  private async walk<R extends { modelServed: string; usage: Usage }>(
    models: readonly string[],
    span: Span | undefined,
    run: (a: Attempt) => Promise<R>,
    describe: (r: R) => { output: unknown; note: string | null },
  ): Promise<R> {
    const failures: string[] = [];
    let last: LlmError | null = null;
    for (const a of attemptsFor(models)) {
      const configured = a.provider === 'anthropic' ? this.anthropic.configured : this.openrouter.configured;
      if (!configured) {
        failures.push(`${a.models.join(', ')}: no ${a.provider} key`);
        last = new LlmError(`no ${a.provider} API key`, 'no_api_key', a.models);
        continue;
      }
      try {
        const res = await run(a);
        const { output, note } = describe(res);
        const fallbackReason = [failures.length ? `${failures.join('; ')}; served by ${res.modelServed}` : '', note ?? ''].filter(Boolean).join('; ') || null;
        span?.end({ modelServed: res.modelServed, ...res.usage, fallbackReason, output });
        return res;
      } catch (e) {
        last = e instanceof LlmError ? e : new LlmError(String(e), 'provider_error', a.models);
        failures.push(`${a.models.join(', ')} failed (${last.reason}: ${last.message.slice(0, 120)})`);
      }
    }
    const err = last ?? new LlmError('no models configured', 'no_api_key', models);
    span?.fail(err, { fallbackReason: failures.join('; ').slice(0, 600) });
    throw err;
  }
}

function lastContent(messages: OpenAI.Chat.ChatCompletionMessageParam[]): string {
  const last = messages[messages.length - 1];
  return typeof last?.content === 'string' ? last.content : JSON.stringify(last?.content ?? '');
}

function clip(text: string, max = 4000): string {
  return text.length > max ? `${text.slice(0, max)}… [${text.length - max} more chars]` : text;
}
