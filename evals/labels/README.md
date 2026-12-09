# Human labels: checking the judge

The LLM judge grades answer quality, but a judge can be wrong. These sheets let a person grade the same answers so the judge can be checked against them.

1. Generate a sheet for a run: `npm run eval:label-sheet -- --results=evals/results/<run>`. It writes `evals/labels/<run>.yaml`, one item per judged (case, criterion).
2. For each item, read `request` and `answer` (the answer as the user sees it, with its evidence) and the criterion's `definition`, then set `human: pass` or `human: fail`. Add a `note` when the call is close. The judge's verdicts are deliberately left out of the sheet so they can't anchor you.
3. Compare: `npm run eval:agreement -- --results=evals/results/<run>`. It writes `judge-agreement.md` in the run's folder: agreement, Cohen's kappa, and every disagreement with both sides' reasons.

How to read the result:
- Disagreements are the useful part. Each one is either a judge error (tighten the criterion's wording in `evals/src/judge.ts`, re-run the judge) or a rubric gap (the definition doesn't say what we actually want; fix CHECKS.md and log it).
- Kappa below about 0.6 means the judge's pass rate for that criterion shouldn't be trusted on its own.
- Known close calls to look at first: budgets where "only some mains fit", and hours given as a daily range for a specific date.
