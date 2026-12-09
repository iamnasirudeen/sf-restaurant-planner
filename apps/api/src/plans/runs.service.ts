import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { from, mergeMap, Observable, ReplaySubject } from 'rxjs';
import type { PlanRequest, RunEvent, TraceSpan } from '@planner/shared';
import { runPlan } from '../agents/orchestrator';
import { OpenRouterClient } from '../llm/openrouter';
import { PrismaService, RedisService } from '../prisma/infra.module';
import { WebTools } from '../tools/web';
import { Tracer } from '../trace/tracer';

/**
 * Starts runs in the background, streams their spans live, and saves everything to Postgres
 * so a finished run's trace can be read back later.
 */
@Injectable()
export class RunsService {
  private readonly logger = new Logger(RunsService.name);
  private readonly llm = new OpenRouterClient();
  private readonly web: WebTools;
  private readonly live = new Map<string, ReplaySubject<RunEvent>>();

  constructor(
    private readonly prisma: PrismaService,
    redis: RedisService,
  ) {
    this.web = new WebTools({ redis: redis.client });
  }

  async start(request: PlanRequest): Promise<string> {
    const run = await this.prisma.run.create({ data: { request: request as unknown as Prisma.InputJsonValue } });
    const events = new ReplaySubject<RunEvent>();
    this.live.set(run.id, events);

    const tracer = new Tracer(run.id);
    let writes = Promise.resolve();
    tracer.onSpan((span) => {
      events.next({ type: 'span', span });
      // Serialize writes so a span's end never lands before its start.
      writes = writes.then(() => this.saveSpan(span)).catch((e) => this.logger.warn(`span save failed: ${(e as Error).message}`));
    });

    const started = Date.now();
    runPlan({ prisma: this.prisma, llm: this.llm, web: this.web }, request, tracer)
      .then(async (out) => {
        await writes;
        await this.prisma.run.update({
          where: { id: run.id },
          data: {
            status: 'SUCCEEDED',
            result: out.recommendation as unknown as Prisma.InputJsonValue,
            costUsd: out.meta.costUsd,
            latencyMs: Date.now() - started,
          },
        });
        events.next({ type: 'result', runId: run.id, result: out.recommendation });
      })
      .catch(async (e: Error) => {
        this.logger.error(`run ${run.id} failed: ${e.message}`);
        await writes;
        await this.prisma.run.update({ where: { id: run.id }, data: { status: 'FAILED', error: e.message, latencyMs: Date.now() - started } });
        events.next({ type: 'error', runId: run.id, message: 'Something went wrong while planning. Please try again.' });
      })
      .finally(() => {
        events.complete();
        setTimeout(() => this.live.delete(run.id), 10 * 60_000).unref();
      });

    return run.id;
  }

  /** Live events for a running run; for a finished one, its saved spans and result. */
  stream(runId: string): Observable<RunEvent> {
    const live = this.live.get(runId);
    if (live) return live.asObservable();
    return from(this.savedEvents(runId)).pipe(mergeMap((events) => from(events)));
  }

  async get(runId: string) {
    const run = await this.prisma.run.findUnique({ where: { id: runId }, include: { spans: { orderBy: { startedAt: 'asc' } } } });
    if (!run) throw new NotFoundException('No such run');
    return { ...run, spans: run.spans.map(toTraceSpan) };
  }

  private async savedEvents(runId: string): Promise<RunEvent[]> {
    const run = await this.get(runId);
    const events: RunEvent[] = run.spans.map((span) => ({ type: 'span', span }));
    if (run.status === 'SUCCEEDED' && run.result) events.push({ type: 'result', runId, result: run.result as never });
    if (run.status === 'FAILED') events.push({ type: 'error', runId, message: 'This run failed.' });
    return events;
  }

  private async saveSpan(s: TraceSpan) {
    const data = {
      runId: s.runId,
      parentId: s.parentId,
      kind: s.kind.toUpperCase() as 'STEP' | 'LLM' | 'TOOL',
      name: s.name,
      status: s.status,
      modelRequested: s.modelRequested,
      modelServed: s.modelServed,
      tokensIn: s.tokensIn,
      tokensOut: s.tokensOut,
      costUsd: s.costUsd,
      latencyMs: s.latencyMs,
      fallbackReason: s.fallbackReason,
      input: (s.input ?? undefined) as Prisma.InputJsonValue | undefined,
      output: (s.output ?? undefined) as Prisma.InputJsonValue | undefined,
      error: s.error,
      startedAt: new Date(s.startedAt),
      endedAt: s.endedAt ? new Date(s.endedAt) : null,
    };
    await this.prisma.span.upsert({ where: { id: s.id }, create: { id: s.id, ...data }, update: data });
  }
}

function toTraceSpan(s: {
  id: string; runId: string; parentId: string | null; kind: string; name: string; status: string; startedAt: Date; endedAt: Date | null;
  latencyMs: number | null; modelRequested: string | null; modelServed: string | null; tokensIn: number | null; tokensOut: number | null;
  costUsd: number | null; fallbackReason: string | null; input: unknown; output: unknown; error: string | null;
}): TraceSpan {
  return {
    ...s,
    kind: s.kind.toLowerCase() as TraceSpan['kind'],
    status: s.status as TraceSpan['status'],
    startedAt: s.startedAt.toISOString(),
    endedAt: s.endedAt?.toISOString() ?? null,
  };
}
