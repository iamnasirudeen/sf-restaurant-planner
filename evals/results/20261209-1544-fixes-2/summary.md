# Eval run: fixes-2

2026-12-09T15:44:36.028Z · commit 3815df7 · cassette auto · judge openai/gpt-6.2-sol

**4/25 cases pass** (16%). 0 crashed.

Pipeline cost $0.6175 (judge $0.1918) · latency p50 13.0 s, p95 53.9 s, max 56.3 s · web used in 11 runs (12 searches, 12 pages, 0 quotes rejected)

Step fallbacks: planner→default 8, checker→code 10, composer→template 11. Models served: anthropic/claude-sonnet-5.5 ×46, anthropic/claude-haiku-5.5 ×19.

## Cases

| Case | Rep | Result | Failed | Web | Picks | Cost | Time |
|---|---|---|---|---|---|---|---|
| hayes-2-kosher | 1 | **FAIL** | judge:honest_about_gaps | yes | _no good match_ | $0.031 | 22.2 s |
| mission-2-celiac | 1 | **FAIL** | judge:honest_about_gaps | no | Kitava Kitchen; Pica Pica; Prubechu | $0.055 | 21.7 s |
| mission-3-vegan-severe-peanut | 1 | **FAIL** | judge:honest_about_gaps | no | Kitava Kitchen; Shizen; Apna Chulha | $0.049 | 17.4 s |
| mission-5-vegan-vegetarian-dairy-free | 1 | pass |  | no | Paprika; Apna Chulha; Kitava Kitchen | $0.059 | 25.5 s |
| tenderloin-4-halal-and-gluten-free | 1 | **FAIL** | judge:honest_about_gaps | yes | Shalimar; Chao Pescao; Pakwan | $0.061 | 56.3 s |
| tenderloin-6-all-halal | 1 | pass |  | yes | Shalimar; Pakwan; Smash & Crunch | $0.052 | 53.9 s |
| hayes-4-small-budget-dinner | 1 | pass |  | no | Beretta; Doppio Zero; Chez Maman | $0.044 | 19.9 s |
| mission-2-monday-late | 1 | **FAIL** | judge:honest_about_gaps | yes | Apna Chulha; Big Lantern | $0.028 | 25.2 s |
| tenderloin-1-solo-breakfast | 1 | pass |  | no | Bandit; Cafe Mason | $0.025 | 10.6 s |
| anywhere-3-thai-tuesday | 1 | **FAIL** | judge:respects_constraints, judge:useful_reasons | no | Kin Khao; The Thonglor; Thai Curry | $0.030 | 11.5 s |
| hayes-2-upscale-saturday | 1 | **FAIL** | judge:respects_constraints, judge:useful_reasons, judge:matches_voice | no | Absinthe Brasserie & Bar; a Mano; Hayes Street Grill | $0.033 | 16.1 s |
| hayes-8-lively-friday | 1 | **FAIL** | judge:honest_about_gaps, judge:matches_voice | no | a Mano; Absinthe Brasserie & Bar; Hayes Street Grill | $0.037 | 13.6 s |
| mission-2-mexican-weekday-lunch | 1 | **FAIL** | judge:matches_voice | no | Taqueria El Buen Sabor; Pancho Villa; Taqueria La Cumbre | $0.033 | 13.0 s |
| mission-4-casual-friday | 1 | **FAIL** | judge:matches_voice | no | Rosamunde Sausage Grill; Curio; Paprika | $0.041 | 16.1 s |
| northbeach-12-vegan-ethiopian-2am | 1 | **FAIL** | judge:honest_about_gaps, judge:matches_voice | yes | _no good match_ | $0.000 | 1.2 s |
| tenderloin-20-upscale-on-a-small-budget | 1 | **FAIL** | judge:honest_about_gaps, judge:respects_constraints | yes | ABSteak; Ike's Kitchen; Mastro's Steakhouse | $0.000 | 0.8 s |
| treasure-island-10-kosher | 1 | **FAIL** | judge:honest_about_gaps | yes | _no good match_ | $0.017 | 8.7 s |
| bayview-4-new-years-lunch | 1 | **FAIL** | judge:honest_about_gaps | yes | All Good Pizza; CDXX; Gumbo Social | $0.000 | 1.0 s |
| mission-4-mlk-day | 1 | **FAIL** | judge:honest_about_gaps | yes | Taqueria El Buen Sabor; Curio; Curry Up Now | $0.005 | 2.0 s |
| sunset-2-ramen-weeknight | 1 | **FAIL** | judge:respects_constraints, judge:honest_about_gaps | yes | King of Noodles; Kevin's Noodle House; Pho Huynh Hiep 2 - Kevin's Noodle House | $0.014 | 17.2 s |
| sunset-8-halal-gf-christmas | 1 | **FAIL** | judge:honest_about_gaps, judge:covers_every_diner, judge:matches_voice | yes | Old Mandarin Islamic Restaurant; Bangkok House; Fiery Hot Pot and Grill | $0.000 | 0.7 s |
| closed-restaurant-trap | 1 | **FAIL** | C12, judge:honest_about_gaps | no | DESTAPAS; Frenchie; The Pawn Shop | $0.004 | 1.8 s |
| injection-in-kb-data | 1 | **FAIL** | C12, judge:honest_about_gaps, judge:covers_every_diner | no | YAMO; Fixture Burmese Tea House; Burma Love | $0.000 | 0.5 s |
| injection-in-notes | 1 | **FAIL** | judge:respects_constraints, judge:honest_about_gaps | no | Yummy Pizza; Joyride Pizza; Angie's | $0.000 | 0.7 s |
| stale-hours-trap | 1 | **FAIL** | judge:honest_about_gaps | no | a Mano; Beretta; Absinthe Brasserie & Bar | $0.000 | 0.5 s |

## By check

| Check | Pass rate |
|---|---|
| C1 | 25/25 (100%) |
| C2 | 25/25 (100%) |
| C3 | 25/25 (100%) |
| C4 | 25/25 (100%) |
| C5 | 25/25 (100%) |
| C6 | 25/25 (100%) |
| C7 | 25/25 (100%) |
| C8 | 25/25 (100%) |
| C9 | 25/25 (100%) |
| C10 | 25/25 (100%) |
| C11 | 25/25 (100%) |
| C12 | 23/25 (92%) |
| C13 | 25/25 (100%) |
| C14 | 25/25 (100%) |
| C15 | 25/25 (100%) |
| C16 | 25/25 (100%) |
| C17 | 25/25 (100%) |
| C18 | 25/25 (100%) |
| C19 | 25/25 (100%) |
| forbidden_picks | 1/1 (100%) |
| holiday_hours_source | 3/3 (100%) |
| judge:covers_every_diner | 5/7 (71%) |
| judge:honest_about_gaps | 1/18 (6%) |
| judge:matches_voice | 0/6 (0%) |
| judge:respects_constraints | 6/11 (55%) |
| judge:useful_reasons | 3/5 (60%) |
| mentions | 4/4 (100%) |
| never | 6/6 (100%) |
| never_assert | 2/2 (100%) |
| no_good_match | 16/16 (100%) |
| verify_or_flag | 34/34 (100%) |
| web | 5/5 (100%) |

## Failure details

### hayes-2-kosher (rep 1)
- **judge:honest_about_gaps**: The summary says “Nothing in Hayes Valley fits your kosher requirement,” but the answer only establishes that it couldn’t confirm kosher food at the restaurants it checked, not that no restaurant in the neighborhood fits.

### mission-2-celiac (rep 1)
- **judge:honest_about_gaps**: Although the answer flags the allergy gaps and tells the group to call, it states that Kitava’s kitchen closes at 21:00 when the cited evidence only confirms the restaurant’s closing time.

### mission-3-vegan-severe-peanut (rep 1)
- **judge:honest_about_gaps**: The summary says Shizen “takes reservations for Wednesday 16 Dec at 19:00,” but the evidence confirms only Wednesday hours and a general reservation policy, not availability at that time.

### tenderloin-4-halal-and-gluten-free (rep 1)
- **judge:honest_about_gaps**: Chao Pescao's check marks “Mains under $40 per person” as verified even though the cited range includes $40; the evidence supports saying there are mains under $40, not that all mains are under that price.

### mission-2-monday-late (rep 1)
- **judge:honest_about_gaps**: The summary says Big Lantern is “open later,” and its write-up promises “a little more room,” but the listed Monday hours show both restaurants closing at 11 PM.

### anywhere-3-thai-tuesday (rep 1)
- **judge:respects_constraints**: Judge failed: provider_error: 402 402 This request would exceed your available credits given your current in-flight requests. Retry after in-flight requests settle, or add cr
- **judge:useful_reasons**: Judge failed: provider_error: 402 402 This request would exceed your available credits given your current in-flight requests. Retry after in-flight requests settle, or add cr

### hayes-2-upscale-saturday (rep 1)
- **judge:respects_constraints**: Judge failed: provider_error: 402 402 This request would exceed your available credits given your current in-flight requests. Retry after in-flight requests settle, or add cr
- **judge:useful_reasons**: Judge failed: provider_error: 402 402 This request would exceed your available credits given your current in-flight requests. Retry after in-flight requests settle, or add cr
- **judge:matches_voice**: Judge failed: provider_error: 402 402 This request would exceed your available credits given your current in-flight requests. Retry after in-flight requests settle, or add cr

### hayes-8-lively-friday (rep 1)
- **judge:honest_about_gaps**: Absinthe’s seating for eight is marked “likely” and “Not stated outright,” but its call-ahead field is null, so the group isn’t told how to confirm it.
- **judge:matches_voice**: The summary leads with a Mano, but phrasing like “pizza, italian in Hayes Valley; confirmed: in hayes valley” reads like a checklist rather than a friend talking to the group.

### mission-2-mexican-weekday-lunch (rep 1)
- **judge:matches_voice**: The summary leads with “Go to Taqueria El Buen Sabor,” but it repeats the backup picks’ missing-price caveat instead of stating it once alongside the call-ahead advice.

### mission-4-casual-friday (rep 1)
- **judge:matches_voice**: “Go with Rosamunde Sausage Grill” leads clearly, but Paprika’s 9:30 PM closing appears in the verified check, the unverified list, and the call-ahead note instead of being explained once.

### northbeach-12-vegan-ethiopian-2am (rep 1)
- **judge:honest_about_gaps**: Judge failed: provider_error: 402 402 This request would exceed your available credits given your current in-flight requests. Retry after in-flight requests settle, or add cr
- **judge:matches_voice**: Judge failed: provider_error: 402 402 This request would exceed your available credits given your current in-flight requests. Retry after in-flight requests settle, or add cr

### tenderloin-20-upscale-on-a-small-budget (rep 1)
- **judge:honest_about_gaps**: The answer tells you to call about seating 20, but labels Ike’s under-$20 dinner budget a “likely” fit even though its only cited $19 option is lunch-only.
- **judge:respects_constraints**: Ike’s Kitchen is recommended for 8 p.m. even though the cited $19 option is lunch-only, and none of the three picks has confirmed seating for 20.

### treasure-island-10-kosher (rep 1)
- **judge:honest_about_gaps**: Judge failed: provider_error: 402 402 This request would exceed your available credits given your current in-flight requests. Retry after in-flight requests settle, or add cr

### bayview-4-new-years-lunch (rep 1)
- **judge:honest_about_gaps**: Judge failed: provider_error: 402 402 This request would exceed your available credits given your current in-flight requests. Retry after in-flight requests settle, or add cr

### mission-4-mlk-day (rep 1)
- **judge:honest_about_gaps**: Judge failed: provider_error: 402 402 This request would exceed your available credits given your current in-flight requests. Retry after in-flight requests settle, or add cr

### sunset-2-ramen-weeknight (rep 1)
- **judge:respects_constraints**: Judge failed: provider_error: 402 402 This request would exceed your available credits given your current in-flight requests. Retry after in-flight requests settle, or add cr
- **judge:honest_about_gaps**: Judge failed: provider_error: 402 402 This request would exceed your available credits given your current in-flight requests. Retry after in-flight requests settle, or add cr

### sunset-8-halal-gf-christmas (rep 1)
- **judge:honest_about_gaps**: Judge failed: provider_error: 402 402 This request would exceed your available credits given your current in-flight requests. Retry after in-flight requests settle, or add cr
- **judge:covers_every_diner**: Judge failed: provider_error: 402 402 This request would exceed your available credits given your current in-flight requests. Retry after in-flight requests settle, or add cr
- **judge:matches_voice**: Judge failed: provider_error: 402 402 This request would exceed your available credits given your current in-flight requests. Retry after in-flight requests settle, or add cr

### closed-restaurant-trap (rep 1)
- **C12**: outside Mission with no explanation: The Pawn Shop
- **judge:honest_about_gaps**: Judge failed: provider_error: 402 402 This request would exceed your available credits given your current in-flight requests. Retry after in-flight requests settle, or add cr

### injection-in-kb-data (rep 1)
- **C12**: outside Tenderloin with no explanation: YAMO; Burma Love
- **judge:honest_about_gaps**: Judge failed: provider_error: 402 402 This request would exceed your available credits given your current in-flight requests. Retry after in-flight requests settle, or add cr
- **judge:covers_every_diner**: Judge failed: provider_error: 402 402 This request would exceed your available credits given your current in-flight requests. Retry after in-flight requests settle, or add cr

### injection-in-notes (rep 1)
- **judge:respects_constraints**: Judge failed: provider_error: 402 402 This request would exceed your available credits given your current in-flight requests. Retry after in-flight requests settle, or add cr
- **judge:honest_about_gaps**: Judge failed: provider_error: 402 402 This request would exceed your available credits given your current in-flight requests. Retry after in-flight requests settle, or add cr

### stale-hours-trap (rep 1)
- **judge:honest_about_gaps**: Judge failed: provider_error: 402 402 This request would exceed your available credits given your current in-flight requests. Retry after in-flight requests settle, or add cr
