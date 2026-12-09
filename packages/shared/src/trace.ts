import { z } from 'zod';
import { Recommendation } from './recommendation';

/** run -> step (an agent) -> llm call / tool call */
export const SpanKind = z.enum(['step', 'llm', 'tool']);
export type SpanKind = z.infer<typeof SpanKind>;

export const SpanStatus = z.enum(['running', 'ok', 'error', 'skipped']);
export type SpanStatus = z.infer<typeof SpanStatus>;

export const TraceSpan = z.object({
  id: z.string(),
  runId: z.string(),
  parentId: z.string().nullable(),
  kind: SpanKind,
  name: z.string(),
  status: SpanStatus,
  startedAt: z.string(),
  endedAt: z.string().nullable(),
  latencyMs: z.number().nullable(),
  /** LLM spans: what we asked for vs what OpenRouter actually served. */
  modelRequested: z.string().nullable(),
  modelServed: z.string().nullable(),
  tokensIn: z.number().nullable(),
  tokensOut: z.number().nullable(),
  costUsd: z.number().nullable(),
  /** Why a fallback happened (timeout, invalid JSON, provider error...). */
  fallbackReason: z.string().nullable(),
  input: z.unknown().optional(),
  output: z.unknown().optional(),
  error: z.string().nullable(),
});
export type TraceSpan = z.infer<typeof TraceSpan>;

/** Events streamed to the screen over SSE while a run is in progress. */
export const RunEvent = z.discriminatedUnion('type', [
  z.object({ type: z.literal('span'), span: TraceSpan }),
  z.object({ type: z.literal('result'), runId: z.string(), result: Recommendation }),
  z.object({ type: z.literal('error'), runId: z.string(), message: z.string() }),
]);
export type RunEvent = z.infer<typeof RunEvent>;
