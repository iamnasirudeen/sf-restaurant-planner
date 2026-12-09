import type OpenAI from 'openai';
import type { z } from 'zod';
import type { Span } from '../trace/tracer';

/** Shared by both providers (anthropic.ts, openrouter.ts) and the router (client.ts). */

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
  /** Fallback chain: Claude IDs ("claude-sonnet-5-5") go to Anthropic, "provider/model" slugs to OpenRouter. */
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

/** OpenAI-style messages and tools, so one agent loop runs on either provider. */
export interface ChatCall {
  name: string;
  models: readonly string[];
  messages: OpenAI.Chat.ChatCompletionMessageParam[];
  tools?: OpenAI.Chat.ChatCompletionTool[];
  /** "none": tools stay declared (Claude needs them once the history has tool calls) but can't be called. */
  toolChoice?: 'auto' | 'none';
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
