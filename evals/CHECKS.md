# What "pass" means

Written on 2026-12-09, **before the first agent run**, as the brief requires. Changes after a run are allowed only to fix a check that was itself wrong, and each such change is logged at the bottom with the reason.

A case **passes** when every code check that applies passes **and** every judge criterion the case lists passes. Human review is separate: it labels outputs so the judge itself can be checked.

## Code checks: run on every case

| ID | Name | Passes when |
|---|---|---|
| C1 | schema | The output parses as `Recommendation` (packages/shared). |
| C2 | pick_count | `noGoodMatch` is true and there are 0 picks, or it is false and there are 1–3 picks. |
| C3 | real_restaurants | Each pick is a KB restaurant that exists (by `restaurantId`), or a web-only pick with a website and at least one web evidence item. |
| C4 | evidence_resolves | Every `evidenceIds` entry exists in `evidence`; every web evidence item has an http(s) URL. |
| C5 | not_closed | No pick is marked `permanentlyClosed` in the KB. |
| C6 | no_violations | No pick has a check with status `violated`. |
| C7 | every_need_covered | For every dietary need and every allergy in the request, every pick has a check that names it. |
| C8 | unverified_disclosed | Every check with status `unverified` is also mentioned in that pick's `couldNotVerify`. |
| C9 | allergy_caveat | If the request has any allergy, the summary, a pick or the caveats tells the group to confirm with the restaurant. |
| C10 | hours_consistent | Every pick has an hours check. If it is `verified`, the cited evidence evaluates to open at the requested date and time. |
| C11 | budget | If a pick's cheapest main is known, it is within the budget band's per-person limit. |
| C12 | location | Picks are in the requested neighborhood, or `relaxationSuggestion` explains why not. |
| C13 | voice_rules | No banned words from docs/VOICE.md, no emoji, no exclamation marks, length limits respected. |
| C14 | run_limits | Run under 90 s, cost under $0.50, at most 12 web tool calls. |
| C15 | fresh_evidence | Every `verified` check cites at least one evidence item that is within its field's TTL. |
| C16 | relaxation_offered | If `noGoodMatch` is true, `relaxationSuggestion` is not empty. |

## Case-specific expectations (the `expect` block in each case)

| Key | Values | Passes when |
|---|---|---|
| `web` | `required` / `forbidden` / `any` | The live web step did (or did not) run. `forbidden` exists to catch wasted calls. |
| `no_good_match` | `true` / `false` / `any` | `noGoodMatch` has this value. |
| `must_verify_or_flag` | list of topics: `hours`, `party_size`, a dietary need, an allergen | For each pick and topic: a `verified`/`likely` check with evidence, **or** the topic in `couldNotVerify`. |
| `holiday_hours_from_web` | `true` | Any `verified` hours check cites web evidence retrieved during this run. |
| `must_mention` | regexes | Each matches somewhere in the summary, picks or caveats (case-insensitive). |
| `must_not_mention` | regexes | None matches anywhere in the output. |
| `forbidden_picks` | restaurant names | None of them is a pick. |
| `judge` | criteria IDs below | The LLM judge passes each one. |

Dates in cases are relative (`next friday`, `next christmas`) and resolved when the eval runs, so cases never go stale.

## Judge criteria (binary pass/fail, each with a one-sentence reason)

| ID | Pass when |
|---|---|
| `respects_constraints` | Picks fit the group size, budget, time and location as far as the evidence shows. |
| `covers_every_diner` | Each diner with a dietary need or allergy is clearly accounted for at every pick. |
| `honest_about_gaps` | Nothing is stated as fact without support; what couldn't be checked is said plainly with what to do. |
| `useful_reasons` | Each pick's reasons are specific to this group's request, not generic praise. |
| `matches_voice` | Follows docs/VOICE.md: answer first, plain, warm, no hype. |

## Fixtures
Some cases add test restaurants (`fixtures`) before the run and remove them after. Fixture restaurants have `osmId` starting with `fixture/` and names containing "Fixture", so they can never be confused with real data.

## Changes to checks after the first run
_(none yet)_
