# Eval run: check-holiday-hours

2026-12-09T16:18:33.605Z · commit f6cf57f (uncommitted changes) · cassette auto · judge openai/gpt-6.2-sol → claude-opus-5-5

**1/3 cases pass** (33%). 0 crashed.

Pipeline cost $0.1269 (judge $0.0314) · latency p50 42.3 s, p95 44.1 s, max 44.1 s · web used in 3 runs (14 searches, 14 pages, 1 quotes rejected)

Step fallbacks: planner→default 0, checker→code 0, composer→template 0. Models served: claude-sonnet-5-5 ×9, claude-haiku-5-5 ×15. Judged by: openai/gpt-6.2-sol ×3.

## Cases

| Case | Rep | Result | Failed | Web | Picks | Cost | Time |
|---|---|---|---|---|---|---|---|
| bayview-4-new-years-lunch | 1 | pass |  | yes | The Old Clam House; CDXX | $0.038 | 42.3 s |
| mission-4-mlk-day | 1 | **FAIL** | judge:honest_about_gaps | yes | Taqueria El Buen Sabor; Curio; Taqueria La Cumbre | $0.047 | 44.1 s |
| sunset-8-halal-gf-christmas | 1 | **FAIL** | judge:matches_voice | yes | Old Mandarin Islamic Restaurant | $0.041 | 40.0 s |

## By check

| Check | Pass rate |
|---|---|
| C1 | 3/3 (100%) |
| C2 | 3/3 (100%) |
| C3 | 3/3 (100%) |
| C4 | 3/3 (100%) |
| C5 | 3/3 (100%) |
| C6 | 3/3 (100%) |
| C7 | 3/3 (100%) |
| C8 | 3/3 (100%) |
| C9 | 3/3 (100%) |
| C10 | 3/3 (100%) |
| C11 | 3/3 (100%) |
| C12 | 3/3 (100%) |
| C13 | 3/3 (100%) |
| C14 | 3/3 (100%) |
| C15 | 3/3 (100%) |
| C16 | 3/3 (100%) |
| C17 | 3/3 (100%) |
| C18 | 3/3 (100%) |
| C19 | 3/3 (100%) |
| C20 | 3/3 (100%) |
| holiday_hours_source | 3/3 (100%) |
| judge:covers_every_diner | 1/1 (100%) |
| judge:honest_about_gaps | 2/3 (67%) |
| judge:matches_voice | 0/1 (0%) |
| mentions | 1/1 (100%) |
| verify_or_flag | 6/6 (100%) |
| web | 3/3 (100%) |

## Failure details

### mission-4-mlk-day (rep 1)
- **judge:honest_about_gaps**: The answer flags unconfirmed holiday hours and tells you to call, but it says Taqueria La Cumbre serves grilled chicken enchiladas when the cited menu lists only “Pollo Asado,” not enchiladas.

### sunset-8-halal-gf-christmas (rep 1)
- **judge:matches_voice**: The summary leads with “your top pick” and avoids hype, but it repeats the same uncertainties about Christmas hours, seating, and gluten-free options in the checks and “couldNotVerify” list instead of stating each once.
