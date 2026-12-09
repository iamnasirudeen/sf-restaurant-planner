import { randomUUID } from 'node:crypto';
import type { SpanKind, TraceSpan } from '@planner/shared';

/**
 * Records every step, model call and tool call of a run as a tree of spans:
 * run -> step (an agent) -> llm call / tool call.
 * Listeners receive each change, which is how spans are streamed to the screen and saved.
 */

export interface SpanStart {
  kind: SpanKind;
  name: string;
  modelRequested?: string | null;
  input?: unknown;
}

export type SpanPatch = Partial<
  Pick<
    TraceSpan,
    'status' | 'modelRequested' | 'modelServed' | 'tokensIn' | 'tokensOut' | 'costUsd' | 'fallbackReason' | 'output' | 'error'
  >
>;

export class Tracer {
  private readonly spans = new Map<string, TraceSpan>();
  private readonly listeners = new Set<(span: TraceSpan) => void>();

  constructor(readonly runId: string) {}

  onSpan(fn: (span: TraceSpan) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  start(s: SpanStart, parentId: string | null = null): Span {
    const span: TraceSpan = {
      id: randomUUID(),
      runId: this.runId,
      parentId,
      kind: s.kind,
      name: s.name,
      status: 'running',
      startedAt: new Date().toISOString(),
      endedAt: null,
      latencyMs: null,
      modelRequested: s.modelRequested ?? null,
      modelServed: null,
      tokensIn: null,
      tokensOut: null,
      costUsd: null,
      fallbackReason: null,
      input: s.input,
      output: undefined,
      error: null,
    };
    this.spans.set(span.id, span);
    this.emit(span);
    return new Span(this, span.id);
  }

  /** @internal Used by Span. */
  patch(id: string, patch: SpanPatch, end: boolean): void {
    const current = this.spans.get(id);
    if (!current) return;
    const next: TraceSpan = { ...current, ...patch };
    if (end) {
      next.endedAt = new Date().toISOString();
      next.latencyMs = Date.parse(next.endedAt) - Date.parse(current.startedAt);
      if (next.status === 'running') next.status = 'ok';
    }
    this.spans.set(id, next);
    this.emit(next);
  }

  all(): TraceSpan[] {
    return [...this.spans.values()];
  }

  totals() {
    let costUsd = 0;
    let tokensIn = 0;
    let tokensOut = 0;
    for (const s of this.spans.values()) {
      costUsd += s.costUsd ?? 0;
      tokensIn += s.tokensIn ?? 0;
      tokensOut += s.tokensOut ?? 0;
    }
    return { costUsd, tokensIn, tokensOut };
  }

  private emit(span: TraceSpan) {
    for (const listener of this.listeners) {
      try {
        listener(span);
      } catch {
        /* a broken listener must not break the run */
      }
    }
  }
}

export class Span {
  constructor(
    private readonly tracer: Tracer,
    readonly id: string,
  ) {}

  child(s: SpanStart): Span {
    return this.tracer.start(s, this.id);
  }

  update(patch: SpanPatch): void {
    this.tracer.patch(this.id, patch, false);
  }

  end(patch: SpanPatch = {}): void {
    this.tracer.patch(this.id, patch, true);
  }

  fail(error: unknown, patch: SpanPatch = {}): void {
    this.end({ ...patch, status: 'error', error: error instanceof Error ? error.message : String(error) });
  }

  /** Runs `fn` inside a child span that ends as ok or error. */
  async run<T>(s: SpanStart, fn: (span: Span) => Promise<T>, summarize?: (result: T) => unknown): Promise<T> {
    const span = this.child(s);
    try {
      const result = await fn(span);
      span.end({ output: summarize ? summarize(result) : result });
      return result;
    } catch (e) {
      span.fail(e);
      throw e;
    }
  }
}
