import type { PrismaClient } from '@prisma/client';
import type { PlanRequest, Recommendation } from '@planner/shared';
import { loadKbMeta } from '../kb/meta';
import type { OpenRouterClient } from '../llm/openrouter';
import type { WebTools } from '../tools/web';
import type { Tracer } from '../trace/tracer';
import { check } from './checker';
import { compose } from './composer';
import { decideWeb } from './fallback-rule';
import { intake } from './intake';
import { planSearch } from './planner';
import { research as runResearch } from './researcher';
import { gatherCandidates } from './retriever';
import type { ResearchResult } from './types';

/**
 * Runs one plan, step by step, each step a span in the trace:
 *   intake -> planner -> search_kb -> fallback_rule -> web_researcher (if needed) -> checker -> composer
 * Every model step has a fallback, so a failing model degrades the answer instead of ending it:
 *   planner -> the form taken literally; researcher -> everything it would have checked stays
 *   unverified; checker -> code ranking; composer -> plain template.
 */

export interface OrchestratorDeps {
  prisma: PrismaClient;
  llm: OpenRouterClient;
  web: WebTools;
}

export interface RunMeta {
  webUsed: boolean;
  webReasons: string[];
  webSearches: number;
  webPagesFetched: number;
  webQuotesRejected: number;
  relaxations: string[];
  planMadeBy: 'planner' | 'default';
  checkerMadeBy: 'checker' | 'code';
  composerMadeBy: 'composer' | 'template';
  voiceIssues: string[];
  candidatesConsidered: number;
  excluded: { name: string; reason: string }[];
  costUsd: number;
  latencyMs: number;
}

export interface RunOutput {
  recommendation: Recommendation;
  meta: RunMeta;
}

/** Whole-run time budget; the researcher stops early enough to leave time for checker and composer. */
const RUN_BUDGET_MS = 90_000;
const RESERVED_FOR_LAST_STEPS_MS = 30_000;

const EMPTY_RESEARCH = (why: string): ResearchResult => ({
  findings: [], discoveries: [], couldNotFind: [why], searches: 0, pagesFetched: 0, quotesRejected: 0,
});

export async function runPlan(deps: OrchestratorDeps, request: PlanRequest, tracer: Tracer): Promise<RunOutput> {
  const started = Date.now();
  const root = tracer.start({ kind: 'step', name: 'plan', input: request });
  try {
    const ctx = await root.run({ kind: 'step', name: 'intake' }, async () => intake(request), (c) => ({
      when: `${c.dateLabel} ${c.request.time}`,
      specialDay: c.specialDay,
      tier: c.requestedTier,
      requirements: c.hardConstraints.map((h) => h.label),
      adjacent: c.adjacentNeighborhoods,
    }));

    const meta = await loadKbMeta(deps.prisma);
    const plan = await root.run({ kind: 'step', name: 'planner' }, (s) => planSearch(deps, ctx, meta, s));

    const retrieval = await root.run(
      { kind: 'tool', name: 'search_kb', input: { neighborhoods: plan.neighborhoods, cuisineTerms: plan.cuisineTerms, styles: plan.styleTerms } },
      () => gatherCandidates(deps.prisma, ctx, plan),
      (r) => ({
        steps: r.steps,
        relaxations: r.relaxations,
        candidates: r.candidates.slice(0, 12).map((c) => ({
          name: c.name,
          neighborhood: c.neighborhood,
          tier: c.tier,
          score: Number(c.retrievalScore.toFixed(2)),
          requirements: Object.fromEntries(c.constraints.map((e) => [e.key, e.satisfied === null ? `unknown (${e.freshness})` : `${e.satisfied ? 'met' : 'not met'} (${e.freshness})`])),
        })),
        excluded: r.excluded.slice(0, 15),
      }),
    );

    const decision = await root.run({ kind: 'step', name: 'fallback_rule' }, async () => decideWeb(ctx, retrieval.candidates));

    let research: ResearchResult | null = null;
    if (decision.needed) {
      research = await root.run(
        { kind: 'step', name: 'web_researcher', input: { verify: decision.verify, discover: decision.discover } },
        async (s) => {
          try {
            return await runResearch(deps, ctx, plan, decision, retrieval.candidates, s, started + RUN_BUDGET_MS - RESERVED_FOR_LAST_STEPS_MS);
          } catch (e) {
            s.update({ fallbackReason: `web research failed (${(e as Error).message.slice(0, 120)})` });
            return EMPTY_RESEARCH("The live web check failed, so anything it would have confirmed stays unverified.");
          }
        },
        (r) => r,
      );
    } else {
      root.child({ kind: 'step', name: 'web_researcher' }).end({ status: 'skipped', output: { reason: 'The knowledge base had fresh evidence for at least 3 candidates.' } });
    }

    const checked = await root.run(
      { kind: 'step', name: 'checker' },
      (s) => check(deps, ctx, plan, retrieval.candidates, research, s),
      (c) => ({
        madeBy: c.madeBy,
        noGoodMatch: c.noGoodMatch,
        picks: c.picks.map((p) => ({ name: p.candidate.name, reason: p.fitReason, checks: p.checks.map((x) => `${x.constraint}: ${x.status}`) })),
        dropped: c.dropped,
      }),
    );

    const composed = await root.run(
      { kind: 'step', name: 'composer' },
      (s) => compose(deps, ctx, plan, checked, research, retrieval.relaxations, s),
      (c) => ({ madeBy: c.madeBy, voiceIssues: c.voiceIssues, summary: c.recommendation.summary }),
    );

    const totals = tracer.totals();
    const runMeta: RunMeta = {
      webUsed: decision.needed,
      webReasons: decision.reasons,
      webSearches: research?.searches ?? 0,
      webPagesFetched: research?.pagesFetched ?? 0,
      webQuotesRejected: research?.quotesRejected ?? 0,
      relaxations: retrieval.relaxations,
      planMadeBy: plan.madeBy,
      checkerMadeBy: checked.madeBy,
      composerMadeBy: composed.madeBy,
      voiceIssues: composed.voiceIssues,
      candidatesConsidered: retrieval.candidates.length,
      excluded: [...retrieval.excluded, ...checked.dropped],
      costUsd: Number(totals.costUsd.toFixed(5)),
      latencyMs: Date.now() - started,
    };
    root.end({ output: { picks: composed.recommendation.picks.map((p) => p.name), noGoodMatch: composed.recommendation.noGoodMatch, meta: runMeta } });
    return { recommendation: composed.recommendation, meta: runMeta };
  } catch (e) {
    root.fail(e);
    throw e;
  }
}
