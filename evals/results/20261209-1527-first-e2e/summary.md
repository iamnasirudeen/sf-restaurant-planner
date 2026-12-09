# Eval run: first-e2e

2026-12-09T15:27:32.682Z · commit ff397db (uncommitted changes) · cassette auto · judge openai/gpt-6.2-sol

**0/1 cases pass** (0%). 0 crashed.

Pipeline cost $0.0546 (judge $0.0046) · latency p50 71.6 s, p95 71.6 s, max 71.6 s · web used in 1 runs (5 searches, 6 pages, 1 quotes rejected)

Step fallbacks: planner→default 0, checker→code 0, composer→template 0. Models served: anthropic/claude-sonnet-5.5 ×3, anthropic/claude-haiku-5.5 ×7.

## Cases

| Case | Rep | Result | Failed | Web | Picks | Cost | Time |
|---|---|---|---|---|---|---|---|
| sunset-8-halal-gf-christmas | 1 | **FAIL** | judge:honest_about_gaps, judge:matches_voice | yes | _no good match_ | $0.055 | 71.6 s |

## By check

| Check | Pass rate |
|---|---|
| C1 | 1/1 (100%) |
| C2 | 1/1 (100%) |
| C3 | 1/1 (100%) |
| C4 | 1/1 (100%) |
| C5 | 1/1 (100%) |
| C6 | 1/1 (100%) |
| C7 | 1/1 (100%) |
| C8 | 1/1 (100%) |
| C9 | 1/1 (100%) |
| C10 | 1/1 (100%) |
| C11 | 1/1 (100%) |
| C12 | 1/1 (100%) |
| C13 | 1/1 (100%) |
| C14 | 1/1 (100%) |
| C15 | 1/1 (100%) |
| C16 | 1/1 (100%) |
| holiday_hours_source | 1/1 (100%) |
| judge:covers_every_diner | 1/1 (100%) |
| judge:honest_about_gaps | 0/1 (0%) |
| judge:matches_voice | 0/1 (0%) |
| mentions | 1/1 (100%) |
| verify_or_flag | 4/4 (100%) |
| web | 1/1 (100%) |

## Failure details

### sunset-8-halal-gf-christmas (rep 1)
- **judge:honest_about_gaps**: The answer says to confirm Christmas hours and gluten-free handling, but its claim that Old Mandarin Islamic Restaurant is the only option tied to halal has no evidence or checks to support it.
- **judge:matches_voice**: The summary opens plainly with “Nothing I found fits your group,” but “Treat all three below as long shots” is confusing because the picks list is empty.
