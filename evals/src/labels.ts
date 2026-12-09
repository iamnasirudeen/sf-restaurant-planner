/**
 * Checking the judge against a human.
 *
 *   npm run eval:label-sheet -- --results=evals/results/<run>
 *     writes evals/labels/<run>.yaml: one entry per judged (case, criterion), with the request,
 *     the answer as the user would read it, and the criterion. The judge's verdict is NOT in the
 *     sheet, so the labeller isn't anchored by it. Fill each `human:` with pass or fail.
 *
 *   npm run eval:agreement -- --results=evals/results/<run>
 *     compares the filled sheet with the judge: agreement, Cohen's kappa, and every disagreement
 *     with both sides' reasons. Writes <run>/judge-agreement.md.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { parse, stringify } from 'yaml';
import type { Recommendation } from '@planner/shared';
import { CRITERIA } from './judge';
import type { CaseResult } from './run';

const ROOT = path.resolve(__dirname, '..');
const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, '').split('='))) as Record<string, string>;

function loadRun(dir: string): CaseResult[] {
  const casesDir = path.join(dir, 'cases');
  return readdirSync(casesDir)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => JSON.parse(readFileSync(path.join(casesDir, f), 'utf8')) as CaseResult);
}

/** The answer as a reader sees it in the UI. */
function render(rec: Recommendation): string {
  const lines = [rec.summary, ''];
  if (rec.noGoodMatch) lines.push('(No picks: the planner says nothing fits.)', '');
  rec.picks.forEach((p, i) => {
    lines.push(`${i + 1}. ${p.name} (${p.neighborhood ?? '?'}) ${p.phone ?? ''}`.trim(), `   Why: ${p.whyItFits}`);
    for (const c of p.checks) lines.push(`   [${c.status}] ${c.constraint}${c.note ? `: ${c.note}` : ''}`);
    if (p.couldNotVerify.length) lines.push(`   Couldn't verify: ${p.couldNotVerify.join(' | ')}`);
    if (p.callAhead) lines.push(`   Call ahead: ${p.callAhead}`);
  });
  if (rec.relaxationSuggestion) lines.push('', `Relaxation: ${rec.relaxationSuggestion}`);
  if (rec.caveats.length) lines.push('', ...rec.caveats.map((c) => `Caveat: ${c}`));
  if (rec.evidence.length) {
    lines.push('', 'Evidence:');
    for (const e of rec.evidence) lines.push(`  - ${e.restaurantName} / ${e.field} (${e.sourceType}): "${(e.quote ?? e.claim).slice(0, 160)}" ${e.sourceUrl}`);
  }
  return lines.join('\n');
}

const sheetPath = (dir: string) => path.join(ROOT, 'labels', `${path.basename(dir)}.yaml`);

function makeSheet(dir: string) {
  const results = loadRun(dir);
  const items = results.flatMap((r) => {
    const rec = r.recommendation;
    return rec
      ? r.judge.verdicts.map((v) => ({
          case: r.id,
          rep: r.rep,
          criterion: v.criterion,
          definition: CRITERIA[v.criterion],
          request: JSON.stringify(r.request),
          answer: render(rec),
          human: null as 'pass' | 'fail' | null,
          note: '',
        }))
      : [];
  });
  mkdirSync(path.join(ROOT, 'labels'), { recursive: true });
  const out = sheetPath(dir);
  if (existsSync(out) && args.force !== 'true') throw new Error(`${out} exists; pass --force to overwrite (it may hold labels)`);
  const header = `# Human labels for ${path.basename(dir)}. For each item, read the request and answer, then set\n# human: pass  or  human: fail  for the criterion. Optional note: why.\n# The judge's verdicts are deliberately not shown here.\n`;
  writeFileSync(out, header + stringify({ items }, { lineWidth: 0 }));
  console.log(`${items.length} items -> ${path.relative(process.cwd(), out)}`);
}

function agreement(dir: string) {
  const results = loadRun(dir);
  const sheet = parse(readFileSync(sheetPath(dir), 'utf8')) as { items: { case: string; rep: number; criterion: string; human: string | null; note: string }[] };
  const rows = sheet.items
    .filter((i) => i.human === 'pass' || i.human === 'fail')
    .map((i) => {
      const r = results.find((x) => x.id === i.case && x.rep === i.rep);
      const v = r?.judge.verdicts.find((x) => x.criterion === i.criterion);
      return { ...i, humanPass: i.human === 'pass', judgePass: v?.pass ?? null, judgeReason: v?.reason ?? '' };
    })
    .filter((r) => r.judgePass !== null);
  if (!rows.length) throw new Error('no labelled items yet: fill `human:` in the sheet');
  const n = rows.length;
  const agree = rows.filter((r) => r.humanPass === r.judgePass).length;
  const pH = rows.filter((r) => r.humanPass).length / n;
  const pJ = rows.filter((r) => r.judgePass).length / n;
  const pe = pH * pJ + (1 - pH) * (1 - pJ);
  const kappa = pe === 1 ? 1 : (agree / n - pe) / (1 - pe);
  const tally = (f: (r: (typeof rows)[number]) => boolean) => rows.filter(f).length;
  const byCriterion = [...new Set(rows.map((r) => r.criterion))].map((c) => {
    const rs = rows.filter((r) => r.criterion === c);
    return `| ${c} | ${rs.filter((r) => r.humanPass === r.judgePass).length}/${rs.length} |`;
  });
  const md = [
    `# Judge vs human: ${path.basename(dir)}`,
    '',
    `${n} labelled verdicts. Agreement ${agree}/${n} (${Math.round((100 * agree) / n)}%), Cohen's kappa ${kappa.toFixed(2)}.`,
    '',
    `| | judge pass | judge fail |`,
    `|---|---|---|`,
    `| **human pass** | ${tally((r) => r.humanPass && !!r.judgePass)} | ${tally((r) => r.humanPass && !r.judgePass)} |`,
    `| **human fail** | ${tally((r) => !r.humanPass && !!r.judgePass)} | ${tally((r) => !r.humanPass && !r.judgePass)} |`,
    '',
    '| Criterion | Agreement |',
    '|---|---|',
    ...byCriterion,
    '',
    '## Disagreements',
    '',
    ...rows
      .filter((r) => r.humanPass !== r.judgePass)
      .flatMap((r) => [`- **${r.case} / ${r.criterion}**: human ${r.human}${r.note ? ` ("${r.note}")` : ''}; judge ${r.judgePass ? 'pass' : 'fail'} ("${r.judgeReason}")`]),
  ].join('\n');
  writeFileSync(path.join(dir, 'judge-agreement.md'), md + '\n');
  console.log(md);
}

// npm runs workspace scripts from evals/; INIT_CWD is where the user typed the command.
const dir = path.resolve(process.env.INIT_CWD ?? process.cwd(), args.results ?? '');
if (!args.results || !existsSync(path.join(dir, 'cases'))) throw new Error('pass --results=evals/results/<run>');
if (process.argv[1].endsWith('labels.ts') && args.mode === 'agreement') agreement(dir);
else makeSheet(dir);
