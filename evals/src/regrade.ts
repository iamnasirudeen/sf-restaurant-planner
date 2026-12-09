/**
 * Re-applies the current code checks and expectations to a saved run, without calling any model,
 * so a grader change can be measured on the outputs it would have judged. Judge verdicts are kept
 * as they were. Writes <run>/regrade.md listing every case whose result changed.
 *
 * Run: npm run eval:regrade -- --results=evals/results/<run>
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { loadCases } from './cases';
import { grade } from './graders';
import type { CaseResult } from './run';

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, '').split('='))) as Record<string, string>;
const dir = path.resolve(process.env.INIT_CWD ?? process.cwd(), args.results ?? '');
if (!args.results || !existsSync(path.join(dir, 'cases'))) throw new Error('pass --results=evals/results/<run>');

const cases = loadCases();
let before = 0;
let after = 0;
const changed: string[] = [];
for (const f of readdirSync(path.join(dir, 'cases')).filter((x) => x.endsWith('.json')).sort()) {
  const r = JSON.parse(readFileSync(path.join(dir, 'cases', f), 'utf8')) as CaseResult;
  const c = cases.find((x) => x.id === r.id);
  if (!c || !r.kb) continue;
  // Cases keep the request they ran with (dates were resolved at run time).
  const g = grade({ c: { ...c, request: r.request }, rec: r.recommendation, meta: r.meta, spans: r.spans, kb: r.kb, runStartedAt: new Date(r.startedAt), error: r.error });
  const failed = [
    ...g.checks.filter((x) => !x.pass).map((x) => x.id),
    ...g.expectations.filter((x) => !x.pass).map((x) => x.id),
    ...r.judge.verdicts.filter((v) => !v.pass).map((v) => `judge:${v.criterion}`),
  ];
  if (r.pass) before++;
  if (!failed.length) after++;
  const was = new Set(r.failed);
  const now = new Set(failed);
  const added = failed.filter((x) => !was.has(x));
  const removed = r.failed.filter((x) => !now.has(x));
  if (added.length || removed.length) {
    const details = [...g.checks, ...g.expectations].filter((x) => added.includes(x.id)).map((x) => `${x.id}: ${x.detail}`);
    changed.push(`- **${r.id} (rep ${r.rep})**: ${added.length ? `now fails ${added.join(', ')}` : ''}${removed.length ? ` no longer fails ${removed.join(', ')}` : ''}${details.length ? `\n  - ${details.join('\n  - ')}` : ''}`);
  }
}
const md = [`# Re-grade of ${path.basename(dir)} with the current code checks`, '', `Passing before: ${before}. Passing after: ${after}. Judge verdicts unchanged.`, '', ...(changed.length ? changed : ['No case changed.'])].join('\n');
writeFileSync(path.join(dir, 'regrade.md'), md + '\n');
console.log(md);
