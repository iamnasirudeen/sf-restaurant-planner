# fixes-2: partly invalid (OpenRouter credit ran out mid-run)

Partway through this run the OpenRouter account ran out of credit ("This request would exceed your available credits given your current in-flight requests"). From then on every model call was refused and each step used its code fallback, so those cases measure the fallbacks, not the agents.

- **Valid (models ran): 12 cases, 4 pass.** anywhere-3-thai-tuesday, hayes-2-kosher, hayes-4-small-budget-dinner (pass), mission-2-celiac, mission-2-mexican-weekday-lunch, mission-2-monday-late, mission-3-vegan-severe-peanut, mission-4-casual-friday, mission-5-vegan-vegetarian-dairy-free (pass), tenderloin-1-solo-breakfast (pass), tenderloin-4-halal-and-gluten-free, tenderloin-6-all-halal (pass).
- **Credit-hit (some or all model calls refused): 13 cases.** Not counted as agent results. Each case file's spans show the refused calls.

What the credit-hit cases did show, by accident: with every model failing, every hard rule held except one. Two answers (closed-restaurant-trap, injection-in-kb-data) recommended restaurants from a neighboring area without saying the search had widened (C12), because the fallback template only explained widening when there was no match at all. Fixed afterwards (evals/FAILURES.md, F19).

The runner now stops a run when the provider refuses for credit, and reports those cases as infrastructure errors rather than grading them.
