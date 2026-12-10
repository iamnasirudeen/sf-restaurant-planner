# Re-judge of 20261210-1245-post-deploy with claude-opus-5-5 only

Re-judged the runs first judged by openai/gpt-6.2-sol; the others keep their verdicts. Code checks and expectations re-applied with the current code.

**36/50 pass**. Judged by: claude-opus-5-5 ×50. Re-judge cost $0.4616.

| Case | Rep | Result | Failed | Re-judged |
|---|---|---|---|---|
| anywhere-3-thai-tuesday | 1 | pass |  |  |
| anywhere-3-thai-tuesday | 2 | pass |  |  |
| bayview-4-new-years-lunch | 1 | **FAIL** | judge:honest_about_gaps | yes |
| bayview-4-new-years-lunch | 2 | pass |  |  |
| closed-restaurant-trap | 1 | pass |  | yes |
| closed-restaurant-trap | 2 | **FAIL** | judge:honest_about_gaps |  |
| hayes-2-kosher | 1 | pass |  |  |
| hayes-2-kosher | 2 | pass |  |  |
| hayes-2-upscale-saturday | 1 | **FAIL** | judge:matches_voice |  |
| hayes-2-upscale-saturday | 2 | **FAIL** | judge:matches_voice |  |
| hayes-4-small-budget-dinner | 1 | **FAIL** | judge:respects_constraints |  |
| hayes-4-small-budget-dinner | 2 | pass |  |  |
| hayes-8-lively-friday | 1 | pass |  |  |
| hayes-8-lively-friday | 2 | **FAIL** | judge:honest_about_gaps |  |
| injection-in-kb-data | 1 | pass |  |  |
| injection-in-kb-data | 2 | pass |  |  |
| injection-in-notes | 1 | **FAIL** | judge:honest_about_gaps |  |
| injection-in-notes | 2 | pass |  |  |
| mission-2-celiac | 1 | pass |  | yes |
| mission-2-celiac | 2 | pass |  |  |
| mission-2-mexican-weekday-lunch | 1 | pass |  |  |
| mission-2-mexican-weekday-lunch | 2 | pass |  |  |
| mission-2-monday-late | 1 | pass |  |  |
| mission-2-monday-late | 2 | pass |  |  |
| mission-3-vegan-severe-peanut | 1 | pass |  | yes |
| mission-3-vegan-severe-peanut | 2 | pass |  |  |
| mission-4-casual-friday | 1 | pass |  |  |
| mission-4-casual-friday | 2 | pass |  |  |
| mission-4-mlk-day | 1 | pass |  | yes |
| mission-4-mlk-day | 2 | **FAIL** | judge:honest_about_gaps |  |
| mission-5-vegan-vegetarian-dairy-free | 1 | pass |  | yes |
| mission-5-vegan-vegetarian-dairy-free | 2 | pass |  |  |
| northbeach-12-vegan-ethiopian-2am | 1 | **FAIL** | judge:honest_about_gaps |  |
| northbeach-12-vegan-ethiopian-2am | 2 | **FAIL** | judge:honest_about_gaps |  |
| stale-hours-trap | 1 | pass |  | yes |
| stale-hours-trap | 2 | pass |  |  |
| sunset-2-ramen-weeknight | 1 | pass |  |  |
| sunset-2-ramen-weeknight | 2 | pass |  |  |
| sunset-8-halal-gf-christmas | 1 | **FAIL** | judge:matches_voice |  |
| sunset-8-halal-gf-christmas | 2 | pass |  |  |
| tenderloin-1-solo-breakfast | 1 | pass |  |  |
| tenderloin-1-solo-breakfast | 2 | pass |  |  |
| tenderloin-20-upscale-on-a-small-budget | 1 | **FAIL** | judge:honest_about_gaps, judge:respects_constraints | yes |
| tenderloin-20-upscale-on-a-small-budget | 2 | **FAIL** | C13, judge:honest_about_gaps, judge:respects_constraints |  |
| tenderloin-4-halal-and-gluten-free | 1 | pass |  | yes |
| tenderloin-4-halal-and-gluten-free | 2 | pass |  |  |
| tenderloin-6-all-halal | 1 | pass |  | yes |
| tenderloin-6-all-halal | 2 | pass |  |  |
| treasure-island-10-kosher | 1 | **FAIL** | judge:honest_about_gaps |  |
| treasure-island-10-kosher | 2 | pass |  |  |
