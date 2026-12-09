# Eval run: check-reachable

2026-12-09T16:14:44.697Z · commit f6cf57f (uncommitted changes) · cassette auto · judge openai/gpt-6.2-sol → claude-opus-5-5

**0/1 cases pass** (0%). 0 crashed.

Pipeline cost $0.0278 (judge $0.0047) · latency p50 40.0 s, p95 40.0 s, max 40.0 s · web used in 1 runs (4 searches, 2 pages, 1 quotes rejected)

Step fallbacks: planner→default 0, checker→code 0, composer→template 0. Models served: claude-sonnet-5-5 ×3, claude-haiku-5-5 ×5. Judged by: openai/gpt-6.2-sol ×1.

## Cases

| Case | Rep | Result | Failed | Web | Picks | Cost | Time |
|---|---|---|---|---|---|---|---|
| northbeach-12-vegan-ethiopian-2am | 1 | **FAIL** | judge:honest_about_gaps, judge:matches_voice | yes | _no good match_ | $0.028 | 40.0 s |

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
| C17 | 1/1 (100%) |
| C18 | 1/1 (100%) |
| C19 | 1/1 (100%) |
| C20 | 1/1 (100%) |
| judge:honest_about_gaps | 0/1 (0%) |
| judge:matches_voice | 0/1 (0%) |
| no_good_match | 1/1 (100%) |

## Failure details

### northbeach-12-vegan-ethiopian-2am (rep 1)
- **judge:honest_about_gaps**: The answer tells the group to look up contact details and ask about unverified details, but calls Moya and Cafe Ethiopia “the two closest” without evidence comparing their distances with other options.
- **judge:matches_voice**: The summary leads plainly with “I couldn't find anything that fits,” but the answer repeats the lack of confirmed 02:00 hours in the summary and the missing phone numbers in both the suggestion and the caveats.
