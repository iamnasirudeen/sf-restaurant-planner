/**
 * Re-runs only the LLM judge on a saved run's answers, so two runs can be compared under the same
 * judge. Pin the judge with MODEL_ROUTE_JUDGE (one model, no fallback). Code checks and expectations
 * are re-applied as in regrade.ts. The case files are left as they were; the result goes to
 * <run>/rejudge-<model>.md and .json.
 *
 * --only-judged-by=<model> re-judges only the runs whose saved verdicts came from that model and keeps
 * the rest, e.g. to replace the fallback judge's verdicts after the primary judge was rate-limited.
 *
 * Run: MODEL_ROUTE_JUDGE=openai/gpt-6.2-sol npm run eval:rejudge -- --results=evals/results/<run> [--only-judged-by=claude-opus-5-5]
 */
import '../../apps/api/src/env';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { LlmClient } from '../../apps/api/src/llm/client';
import { modelsFor } from '../../apps/api/src/llm/models';
import { loadCases } from './cases';
import { grade } from './graders';
import { judge, type JudgeResult } from './judge';
import type { CaseResult } from './run';

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, '').split('='))) as Record<string, string>;
const dir = path.resolve(process.env.INIT_CWD ?? process.cwd(), args.results ?? '');
if (!args.results || !existsSync(path.join(dir, 'cases'))) throw new Error('pass --results=evals/results/<run>');
const chain = modelsFor('judge');
if (chain.length !== 1) throw new Error(`pin one judge model with MODEL_ROUTE_JUDGE (now: ${chain.join(' → ')})`);
const onlyJudgedBy = args['only-judged-by'];

async function judgeWithRetry(llm: LlmClient, ...a: Parameters<typeof judge> extends [LlmClient, ...infer R] ? R : never): Promise<JudgeResult> {
  let last: JudgeResult | null = null;
  for (let attempt = 1; attempt <= 3; attempt++) {
    last = await judge(llm, ...a);
    if (!last.error) return last;
    await new Promise((r) => setTimeout(r, 5000 * attempt));
  }
  return last!;
}

async function main() {
  const llm = new LlmClient();
  const cases = loadCases();
  const rows: { id: string; rep: number; rejudged: boolean; judgedBy: string | null; pass: boolean; failed: string[]; notJudged: boolean }[] = [];
  let cost = 0;
  let judgeErrors = 0;
  // One at a time: the point is that every verdict comes from the pinned model.
  for (const f of readdirSync(path.join(dir, 'cases')).filter((x) => x.endsWith('.json')).sort()) {
    const r = JSON.parse(readFileSync(path.join(dir, 'cases', f), 'utf8')) as CaseResult;
    const c = cases.find((x) => x.id === r.id);
    if (!c || !r.kb || r.infraError) continue;
    const withRequest = { ...c, request: r.request };
    const g = grade({ c: withRequest, rec: r.recommendation, meta: r.meta, spans: r.spans, kb: r.kb, runStartedAt: new Date(r.startedAt), error: r.error });
    const redo = r.recommendation && (!onlyJudgedBy || r.judge.modelServed === onlyJudgedBy);
    const j = redo ? await judgeWithRetry(llm, withRequest, r.recommendation!) : r.judge;
    if (redo) {
      cost += j.costUsd;
      if (j.error) judgeErrors++;
    }
    // A judge call that failed is not a verdict: such a run is reported as not judged, never as a fail.
    const notJudged = !!redo && !!j.error;
    const failed = [
      ...g.checks.filter((x) => !x.pass).map((x) => x.id),
      ...g.expectations.filter((x) => !x.pass).map((x) => x.id),
      ...(notJudged ? [] : j.verdicts.filter((v) => !v.pass).map((v) => `judge:${v.criterion}`)),
    ];
    rows.push({ id: r.id, rep: r.rep, rejudged: !!redo, judgedBy: j.modelServed, pass: !notJudged && failed.length === 0, failed, notJudged });
    console.log(`${notJudged ? 'NOT JUDGED' : failed.length ? 'FAIL' : 'PASS'} ${r.id} r${r.rep}${redo ? ` (re-judged by ${j.modelServed ?? 'nobody: judge failed'})` : ''}${failed.length ? ` -> ${failed.join(', ')}` : ''}`);
  }
  const passed = rows.filter((x) => x.pass).length;
  const notJudged = rows.filter((x) => x.notJudged).length;
  const by = rows.reduce<Record<string, number>>((m, x) => ((m[x.judgedBy ?? 'not judged'] = (m[x.judgedBy ?? 'not judged'] ?? 0) + 1), m), {});
  const slug = chain[0].replace(/[^a-z0-9.-]+/gi, '-');
  const md = [
    `# Re-judge of ${path.basename(dir)} with ${chain[0]} only`,
    '',
    `${onlyJudgedBy ? `Re-judged the runs first judged by ${onlyJudgedBy}; the others keep their verdicts.` : 'Every run re-judged.'} Code checks and expectations re-applied with the current code.`,
    '',
    `**${passed}/${rows.length} pass**${notJudged ? ` (${notJudged} could not be judged and are not counted as passes or fails)` : ''}. Judged by: ${Object.entries(by).map(([m, n]) => `${m} ×${n}`).join(', ')}. Re-judge cost $${cost.toFixed(4)}${judgeErrors ? `; ${judgeErrors} judge calls failed after 3 tries` : ''}.`,
    '',
    '| Case | Rep | Result | Failed | Re-judged |',
    '|---|---|---|---|---|',
    ...rows.map((x) => `| ${x.id} | ${x.rep} | ${x.notJudged ? 'not judged' : x.pass ? 'pass' : '**FAIL**'} | ${x.failed.join(', ')} | ${x.rejudged ? 'yes' : ''} |`),
  ].join('\n');
  writeFileSync(path.join(dir, `rejudge-${slug}.md`), md + '\n');
  writeFileSync(path.join(dir, `rejudge-${slug}.json`), JSON.stringify({ judge: chain[0], onlyJudgedBy: onlyJudgedBy ?? null, passed, notJudged, total: rows.length, costUsd: Number(cost.toFixed(4)), judgeErrors, judgedBy: by, rows }, null, 1) + '\n');
  console.log(`\n${passed}/${rows.length} pass${notJudged ? `, ${notJudged} not judged` : ''} · re-judge $${cost.toFixed(4)} · judged by ${JSON.stringify(by)}`);
}

void main();
