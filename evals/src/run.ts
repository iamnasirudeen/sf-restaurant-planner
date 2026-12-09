/**
 * Runs the eval cases through the real pipeline (in-process, same code as the API), grades
 * each output with the code checks, the case expectations and the LLM judge, and writes
 * everything to evals/results/<stamp>-<label>/.
 *
 * Web results go through a cassette (evals/cassettes/web): the first run records live search
 * and page results, later runs replay them, so a regression run sees the same web and costs
 * no search credits. Model calls are always live: they are what is being tested.
 *
 * Run: npm run eval -- [--cases=id1,id2] [--group=traps] [--label=baseline] [--repeat=2]
 *                      [--cassette=auto|record|replay|off] [--no-judge] [--concurrency=4]
 */
import '../../apps/api/src/env';
import { execSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { PrismaClient } from '@prisma/client';
import type { Recommendation, TraceSpan } from '@planner/shared';
import { runPlan, type RunMeta } from '../../apps/api/src/agents/orchestrator';
import { pool } from '../../apps/api/src/kb/crawl';
import { modelsFor, type ModelRole } from '../../apps/api/src/llm/models';
import { LlmClient } from '../../apps/api/src/llm/client';
import { WebTools, type CassetteMode } from '../../apps/api/src/tools/web';
import { Tracer } from '../../apps/api/src/trace/tracer';
import { loadCases, type EvalCase } from './cases';
import { insertFixtures, removeFixtures } from './fixtures';
import { grade, snapshotKb, type Grade, type KbSnapshot } from './graders';
import { judge, type JudgeResult } from './judge';

const ROOT = path.resolve(__dirname, '..');

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, v] = a.replace(/^--/, '').split('=');
    return [k, v ?? 'true'];
  }),
) as Record<string, string>;

export interface CaseResult {
  id: string;
  group: string;
  rep: number;
  why: string;
  dateSpec: string;
  request: EvalCase['request'];
  startedAt: string;
  pass: boolean;
  failed: string[];
  checks: Grade[];
  expectations: Grade[];
  judge: JudgeResult;
  recommendation: Recommendation | null;
  meta: RunMeta | null;
  error: string | null;
  spans: TraceSpan[];
  /** The KB rows the graders read, saved so results can be re-graded after the fixtures are gone. */
  kb: KbSnapshot;
  /** Set when the provider refused calls for a reason outside the product (out of credit): not graded as an agent result. */
  infraError: string | null;
}

// Every provider in the chain refused for account reasons (credit, key): not an agent failure.
const INFRA = /\b402\b|\b401\b|exceed your available credits|insufficient credits|requires more credits|credit balance is too low|invalid x-api-key|no \w+ API key/i;

async function runCase(prisma: PrismaClient, llm: LlmClient, web: WebTools, c: EvalCase, rep: number, useJudge: boolean): Promise<CaseResult> {
  const tracer = new Tracer(`eval:${c.id}:${rep}`);
  const startedAt = new Date();
  let rec: Recommendation | null = null;
  let meta: RunMeta | null = null;
  let error: string | null = null;
  try {
    const out = await runPlan({ prisma, llm, web }, c.request, tracer);
    rec = out.recommendation;
    meta = out.meta;
  } catch (e) {
    error = (e as Error).stack?.slice(0, 1500) ?? String(e);
  }
  const spans = tracer.all();
  const refused = spans.find((s) => INFRA.test(s.error ?? ''));
  const infraError = refused ? `provider refused a model call: ${(refused.error ?? '').slice(0, 120)}` : null;
  const kb = await snapshotKb(prisma, rec);
  const { checks, expectations } = grade({ c, rec, meta, spans, kb, runStartedAt: startedAt, error });
  const j: JudgeResult = rec && useJudge && !infraError ? await judge(llm, c, rec) : { verdicts: [], modelServed: null, costUsd: 0, error: null };
  const failed = [
    ...checks.filter((g) => !g.pass).map((g) => g.id),
    ...expectations.filter((g) => !g.pass).map((g) => g.id),
    ...j.verdicts.filter((v) => !v.pass).map((v) => `judge:${v.criterion}`),
  ];
  return {
    id: c.id, group: c.group, rep, why: c.why, dateSpec: c.dateSpec, request: c.request, startedAt: startedAt.toISOString(),
    pass: !infraError && failed.length === 0, failed, checks, expectations, judge: j, recommendation: rec, meta, error, spans, kb, infraError,
  };
}

// ---------- reporting ----------

const pct = (n: number, d: number) => (d ? `${Math.round((100 * n) / d)}%` : '-');
const quantile = (xs: number[], q: number) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))];
};

interface RunInfo {
  label: string;
  startedAt: string;
  commit: string;
  cassette: CassetteMode;
  judge: string;
  routes: Record<string, string[]>;
  repeat: number;
}

function summarize(results: CaseResult[], info: RunInfo) {
  const byCheck: Record<string, { pass: number; total: number }> = {};
  const tally = (id: string, pass: boolean) => {
    byCheck[id] ??= { pass: 0, total: 0 };
    byCheck[id].total++;
    if (pass) byCheck[id].pass++;
  };
  for (const r of results) {
    for (const g of r.checks) tally(g.id, g.pass);
    for (const g of r.expectations) tally(g.id.split(/[:=]/)[0], g.pass);
    for (const v of r.judge.verdicts) tally(`judge:${v.criterion}`, v.pass);
  }
  const modelsServed: Record<string, number> = {};
  const fallbackSpans: Record<string, number> = {};
  for (const s of results.flatMap((r) => r.spans)) {
    if (s.modelServed) modelsServed[s.modelServed] = (modelsServed[s.modelServed] ?? 0) + 1;
    if (s.fallbackReason) fallbackSpans[s.name.split(':')[0]] = (fallbackSpans[s.name.split(':')[0]] ?? 0) + 1;
  }
  const metas = results.map((r) => r.meta).filter((m): m is RunMeta => !!m);
  const latencies = metas.map((m) => m.latencyMs);
  const reps = new Map<string, boolean[]>();
  for (const r of results) reps.set(r.id, [...(reps.get(r.id) ?? []), r.pass]);
  return {
    ...info,
    cases: results.length,
    passed: results.filter((r) => r.pass).length,
    crashed: results.filter((r) => r.error).length,
    byCheck,
    flaky: [...reps.entries()].filter(([, v]) => v.length > 1 && new Set(v).size > 1).map(([id]) => id),
    pipelineCostUsd: Number(metas.reduce((n, m) => n + m.costUsd, 0).toFixed(4)),
    judgeCostUsd: Number(results.reduce((n, r) => n + r.judge.costUsd, 0).toFixed(4)),
    latencyMs: { p50: quantile(latencies, 0.5), p95: quantile(latencies, 0.95), max: Math.max(0, ...latencies) },
    webUsed: metas.filter((m) => m.webUsed).length,
    webSearches: metas.reduce((n, m) => n + m.webSearches, 0),
    webPagesFetched: metas.reduce((n, m) => n + m.webPagesFetched, 0),
    webQuotesRejected: metas.reduce((n, m) => n + m.webQuotesRejected, 0),
    stepFallbacks: {
      plannerDefault: metas.filter((m) => m.planMadeBy === 'default').length,
      checkerCode: metas.filter((m) => m.checkerMadeBy === 'code').length,
      composerTemplate: metas.filter((m) => m.composerMadeBy === 'template').length,
    },
    fallbackSpans,
    modelsServed,
    judgeServedBy: results.reduce<Record<string, number>>((m, r) => {
      const k = r.judge.modelServed ?? (r.judge.verdicts.length ? 'failed' : 'not judged');
      m[k] = (m[k] ?? 0) + 1;
      return m;
    }, {}),
  };
}

function markdown(summary: ReturnType<typeof summarize>, results: CaseResult[]): string {
  const s = summary;
  const lines = [
    `# Eval run: ${s.label}`,
    '',
    `${s.startedAt} · commit ${s.commit} · cassette ${s.cassette} · judge ${s.judge}`,
    '',
    `**${s.passed}/${s.cases} cases pass** (${pct(s.passed, s.cases)}). ${s.crashed} crashed.` + (s.flaky.length ? ` Flaky across repeats: ${s.flaky.join(', ')}.` : ''),
    '',
    `Pipeline cost $${s.pipelineCostUsd} (judge $${s.judgeCostUsd}) · latency p50 ${(s.latencyMs.p50 / 1000).toFixed(1)} s, p95 ${(s.latencyMs.p95 / 1000).toFixed(1)} s, max ${(s.latencyMs.max / 1000).toFixed(1)} s · web used in ${s.webUsed} runs (${s.webSearches} searches, ${s.webPagesFetched} pages, ${s.webQuotesRejected} quotes rejected)`,
    '',
    `Step fallbacks: planner→default ${s.stepFallbacks.plannerDefault}, checker→code ${s.stepFallbacks.checkerCode}, composer→template ${s.stepFallbacks.composerTemplate}. Models served: ${Object.entries(s.modelsServed).map(([m, n]) => `${m} ×${n}`).join(', ')}. Judged by: ${Object.entries(s.judgeServedBy).map(([m, n]) => `${m} ×${n}`).join(', ')}.`,
    '',
    '## Cases',
    '',
    '| Case | Rep | Result | Failed | Web | Picks | Cost | Time |',
    '|---|---|---|---|---|---|---|---|',
    ...results.map((r) =>
      `| ${r.id} | ${r.rep} | ${r.pass ? 'pass' : '**FAIL**'} | ${r.failed.join(', ')} | ${r.meta?.webUsed ? 'yes' : 'no'} | ${r.recommendation?.noGoodMatch ? '_no good match_' : (r.recommendation?.picks.map((p) => p.name).join('; ') ?? '_crashed_')} | $${r.meta?.costUsd.toFixed(3) ?? '-'} | ${r.meta ? (r.meta.latencyMs / 1000).toFixed(1) + ' s' : '-'} |`,
    ),
    '',
    '## By check',
    '',
    '| Check | Pass rate |',
    '|---|---|',
    ...Object.entries(s.byCheck).sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true })).map(([id, v]) => `| ${id} | ${v.pass}/${v.total} (${pct(v.pass, v.total)}) |`),
    '',
    '## Failure details',
    '',
  ];
  for (const r of results.filter((x) => !x.pass)) {
    lines.push(`### ${r.id} (rep ${r.rep})`);
    if (r.error) lines.push('', '```', r.error.split('\n').slice(0, 6).join('\n'), '```');
    for (const g of [...r.checks, ...r.expectations].filter((x) => !x.pass)) lines.push(`- **${g.id}**: ${g.detail}`);
    for (const v of r.judge.verdicts.filter((x) => !x.pass)) lines.push(`- **judge:${v.criterion}**: ${v.reason}`);
    lines.push('');
  }
  return lines.join('\n');
}

// ---------- main ----------

async function main() {
  const cassette = (args.cassette ?? 'auto') as CassetteMode;
  const useJudge = args['no-judge'] !== 'true';
  const repeat = Number(args.repeat ?? 1);
  const label = args.label ?? 'run';
  let cases = loadCases();
  if (args.cases) {
    const want = args.cases.split(',');
    const missing = want.filter((id) => !cases.some((c) => c.id === id));
    if (missing.length) throw new Error(`unknown case(s): ${missing.join(', ')}`);
    cases = cases.filter((c) => want.includes(c.id));
  }
  if (args.group) cases = cases.filter((c) => c.group === args.group);
  if (!cases.length) throw new Error('no cases selected');

  const prisma = new PrismaClient();
  const llm = new LlmClient();
  if (!llm.configured) throw new Error('OPENROUTER_API_KEY is not set');
  const web = new WebTools({ cassetteMode: cassette, cassetteDir: path.join(ROOT, 'cassettes/web') });

  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:]/g, '').replace('T', '-');
  const outDir = path.join(ROOT, 'results', `${stamp}-${label}`);
  mkdirSync(path.join(outDir, 'cases'), { recursive: true });
  const git = (cmd: string) => {
    try {
      return execSync(cmd, { cwd: ROOT, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
    } catch {
      return '';
    }
  };
  const commit = (git('git rev-parse --short HEAD') || 'unknown') + (git('git status --porcelain') ? ' (uncommitted changes)' : '');
  const roles: ModelRole[] = ['planner', 'researcher', 'checker', 'composer', 'judge'];
  const info: RunInfo = {
    label,
    startedAt: new Date().toISOString(),
    commit,
    cassette,
    judge: useJudge ? modelsFor('judge').join(' → ') : 'off',
    routes: Object.fromEntries(roles.map((r) => [r, modelsFor(r)])),
    repeat,
  };

  const fixtures = await insertFixtures(prisma, cases);
  console.log(`${cases.length} cases × ${repeat}, cassette=${cassette}, judge=${info.judge}${fixtures.length ? `, fixtures: ${fixtures.join(', ')}` : ''}`);
  const jobs = Array.from({ length: repeat }, (_, i) => cases.map((c) => ({ c, rep: i + 1 }))).flat();
  let results: CaseResult[] = [];
  let stopped: string | null = null;
  try {
    const all = await pool(jobs, Number(args.concurrency ?? 4), async ({ c, rep }) => {
      if (stopped) return null;
      const r = await runCase(prisma, llm, web, c, rep, useJudge);
      if (r.infraError) {
        // Out of credit is not an agent failure; grading fallback output as if it were would mislead.
        stopped = r.infraError;
        console.log(`STOP ${c.id}: ${r.infraError}. Remaining cases skipped; add credit and re-run.`);
      }
      writeFileSync(path.join(outDir, 'cases', `${c.id}${repeat > 1 ? `.r${rep}` : ''}.json`), JSON.stringify(r, null, 1));
      const t = r.meta ? `${(r.meta.latencyMs / 1000).toFixed(1)} s, $${r.meta.costUsd.toFixed(3)}` : 'crashed';
      console.log(`${r.pass ? 'PASS' : 'FAIL'} ${c.id}${repeat > 1 ? ` r${rep}` : ''} (${t})${r.failed.length ? ` -> ${r.failed.join(', ')}` : ''}`);
      return r;
    });
    results = all.filter((r): r is CaseResult => !!r && !r.infraError);
  } finally {
    const removed = await removeFixtures(prisma);
    if (removed) console.log(`removed ${removed} fixture restaurant(s)`);
    await prisma.$disconnect();
  }

  results.sort((a, b) => a.group.localeCompare(b.group) || a.id.localeCompare(b.id) || a.rep - b.rep);
  const summary = { ...summarize(results, info), stoppedForInfra: stopped };
  writeFileSync(path.join(outDir, 'summary.json'), JSON.stringify(summary, null, 2));
  writeFileSync(path.join(outDir, 'summary.md'), markdown(summary, results));
  if (stopped) console.log(`\nRUN INCOMPLETE: ${stopped}. Only ${results.length} of ${jobs.length} cases are graded.`);
  console.log(`\n${summary.passed}/${summary.cases} passed · pipeline $${summary.pipelineCostUsd} + judge $${summary.judgeCostUsd} · p50 ${(summary.latencyMs.p50 / 1000).toFixed(1)} s`);
  console.log(`results: ${path.relative(process.cwd(), outDir)}/summary.md`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
