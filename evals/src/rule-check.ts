/**
 * Runs the deterministic part of the pipeline (intake -> KB retrieval -> fallback rule) on every
 * eval case, with no model calls, and compares the web decision to each case's `expect.web`.
 * Cheap enough to run on every change to the KB or the rule.
 *
 * Run: npm run rule-check -w @planner/evals
 */
import '../../apps/api/src/env';
import { PrismaClient } from '@prisma/client';
import { decideWeb } from '../../apps/api/src/agents/fallback-rule';
import { defaultPlan, intake } from '../../apps/api/src/agents/intake';
import { gatherCandidates } from '../../apps/api/src/agents/retriever';
import { loadCases } from './cases';

async function main() {
  const prisma = new PrismaClient();
  const rows = [];
  let mismatches = 0;
  for (const c of loadCases()) {
    const ctx = intake(c.request);
    const plan = defaultPlan(ctx);
    const r = await gatherCandidates(prisma, ctx, plan);
    const d = decideWeb(ctx, r.candidates);
    const ok = c.expect.web === 'any' || (c.expect.web === 'required') === d.needed;
    if (!ok) mismatches++;
    const supported = r.candidates.filter((x) =>
      x.constraints.every((e) => !ctx.hardConstraints.find((h) => h.key === e.key)?.webCheckable || (e.satisfied === true && e.freshness === 'fresh')),
    ).length;
    rows.push({
      case: c.id,
      tier: ctx.requestedTier,
      viable: r.candidates.length,
      supported,
      excluded: r.excluded.length,
      web: d.needed ? (d.discover ? 'yes+discover' : 'yes') : 'no',
      expected: c.expect.web,
      ok: ok ? '' : 'MISMATCH',
      why: d.reasons.join(' ').slice(0, 90),
    });
  }
  console.table(rows);
  console.log(mismatches ? `${mismatches} case(s) where the rule disagrees with the expectation` : 'Fallback rule matches every case expectation');
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
