# Eval run: voice-opus-composer

2026-12-09T16:15:37.650Z · commit f6cf57f (uncommitted changes) · cassette auto · judge openai/gpt-6.2-sol → claude-opus-5-5

**1/6 cases pass** (17%). 0 crashed.

Pipeline cost $0.3137 (judge $0.0826) · latency p50 22.0 s, p95 54.8 s, max 54.8 s · web used in 2 runs (13 searches, 6 pages, 0 quotes rejected)

Step fallbacks: planner→default 0, checker→code 0, composer→template 0. Models served: claude-sonnet-5-5 ×12, claude-opus-5-5 ×6, claude-haiku-5-5 ×11. Judged by: openai/gpt-6.2-sol ×6.

## Cases

| Case | Rep | Result | Failed | Web | Picks | Cost | Time |
|---|---|---|---|---|---|---|---|
| hayes-2-upscale-saturday | 1 | **FAIL** | judge:matches_voice | no | Hayes Street Grill; Absinthe Brasserie & Bar; a Mano | $0.058 | 19.8 s |
| hayes-8-lively-friday | 1 | **FAIL** | judge:respects_constraints, judge:honest_about_gaps, judge:matches_voice | no | Absinthe Brasserie & Bar; a Mano; Espetus Churrascaria | $0.065 | 22.0 s |
| mission-2-mexican-weekday-lunch | 1 | pass |  | no | Taqueria El Buen Sabor; Pancho Villa; Chavita's Mexican Restaurant | $0.046 | 14.2 s |
| mission-4-casual-friday | 1 | **FAIL** | judge:matches_voice | no | Rosamunde Sausage Grill; Curio; Burma Love | $0.052 | 16.5 s |
| northbeach-12-vegan-ethiopian-2am | 1 | **FAIL** | judge:honest_about_gaps | yes | _no good match_ | $0.039 | 46.2 s |
| sunset-8-halal-gf-christmas | 1 | **FAIL** | judge:matches_voice | yes | Old Mandarin Islamic Restaurant | $0.054 | 54.8 s |

## By check

| Check | Pass rate |
|---|---|
| C1 | 6/6 (100%) |
| C2 | 6/6 (100%) |
| C3 | 6/6 (100%) |
| C4 | 6/6 (100%) |
| C5 | 6/6 (100%) |
| C6 | 6/6 (100%) |
| C7 | 6/6 (100%) |
| C8 | 6/6 (100%) |
| C9 | 6/6 (100%) |
| C10 | 6/6 (100%) |
| C11 | 6/6 (100%) |
| C12 | 6/6 (100%) |
| C13 | 6/6 (100%) |
| C14 | 6/6 (100%) |
| C15 | 6/6 (100%) |
| C16 | 6/6 (100%) |
| C17 | 6/6 (100%) |
| C18 | 6/6 (100%) |
| C19 | 6/6 (100%) |
| C20 | 6/6 (100%) |
| holiday_hours_source | 1/1 (100%) |
| judge:covers_every_diner | 1/1 (100%) |
| judge:honest_about_gaps | 1/3 (33%) |
| judge:matches_voice | 2/6 (33%) |
| judge:respects_constraints | 3/4 (75%) |
| judge:useful_reasons | 3/3 (100%) |
| mentions | 2/2 (100%) |
| no_good_match | 5/5 (100%) |
| verify_or_flag | 9/9 (100%) |
| web | 2/2 (100%) |

## Failure details

### hayes-2-upscale-saturday (rep 1)
- **judge:matches_voice**: The summary leads with Hayes Street Grill and speaks directly to the diners, but the 8:30 p.m. closing concern is repeated in the summary, checks, gap list and call-ahead note, and the unconfirmed atmosphere comes with no next step.

### hayes-8-lively-friday (rep 1)
- **judge:respects_constraints**: Espetus is listed as a pick even though its $79.95 dinner and mandatory 20% service charge for groups of six or more bring the cost to $95.94 per person, above the answer’s $80 budget ceiling.
- **judge:honest_about_gaps**: The Espetus check says “the kitchen closes soon after,” but its cited evidence lists only the restaurant’s opening hours, not when the kitchen closes.
- **judge:matches_voice**: The summary leads with Absinthe in plain language, but the answer repeats the uncertainty about a table for eight in the summary, seating check, and “couldNotVerify” note instead of stating it once.

### mission-4-casual-friday (rep 1)
- **judge:matches_voice**: The summary leads with Rosamunde in plain language, but it tells the group to call Burma Love about prices and then repeats the same uncertainty and next step in the pick’s notes.

### northbeach-12-vegan-ethiopian-2am (rep 1)
- **judge:honest_about_gaps**: The caveat says Café Ethiopia’s 2 a.m. hours couldn’t be confirmed, but the cited schedule lists Saturday hours of 5–9 p.m., and the phone number provided for calling ahead isn’t supported by the evidence.

### sunset-8-halal-gf-christmas (rep 1)
- **judge:matches_voice**: The summary leads with Old Mandarin in plain, direct language, but it repeats the same four uncertainties in the summary, the verification list, and the call-ahead note.
