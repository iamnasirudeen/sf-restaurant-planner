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
| C13 | voice_rules | No banned words from docs/VOICE.md, no emoji, no exclamation marks, length limits respected. (Tightened 2026-12-10: no curly braces, no names of the system's own parts. See the log below.) |
| C14 | run_limits | Run under 90 s, cost under $0.50, at most 12 web tool calls. |
| C15 | fresh_evidence | Every `verified` check cites at least one evidence item that is within its field's TTL. |
| C16 | relaxation_offered | If `noGoodMatch` is true, `relaxationSuggestion` is not empty. |

## Case-specific expectations (the `expect` block in each case)

| Key | Values | Passes when |
|---|---|---|
| `web` | `required` / `forbidden` / `any` | The live web step did (or did not) run. `forbidden` exists to catch wasted calls. |
| `no_good_match` | `true` / `false` / `any` | `noGoodMatch` has this value. |
| `must_verify_or_flag` | list of topics: `hours`, `party_size`, a dietary need, an allergen | For each pick and topic: a `verified`/`likely` check with evidence, **or** the topic in `couldNotVerify`. |
| `holiday_hours_from_web` | `true` | Every `verified` hours check cites a source about the holiday itself: web evidence retrieved during this run, or the restaurant's own stated holiday hours in the KB (`hours.special`). Weekly hours alone never verify a holiday. |
| `must_mention` | regexes | Each matches somewhere in the summary, picks or caveats (case-insensitive). |
| `must_not_assert` | regexes | Like `must_not_mention`, except a match is allowed in a sentence that attributes it to the restaurant ("their site says it is peanut-free") or asks the group to confirm it ("confirm peanut-free preparation with staff"). |
| `must_not_mention` | regexes | None matches in anything the reader is told: summary, reasons, checks and their notes, could-not-verify lines, call-ahead notes, caveats, relaxation. Evidence quotes are excluded: they are labelled source text, shown as quoted. |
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
Some cases add test restaurants (`fixtures`). All fixtures are inserted before an eval run and removed after it, so during a run they are part of the KB for every case, as traps would be in real data. Fixture restaurants have `osmId` starting with `fixture/` and names containing "Fixture", so they can never be confused with real data.

## Changes to checks after the first run
Logged with the reason, so a reader can judge each one. Two loosen a check, and each says so.

| Date | Check | Change | Why |
|---|---|---|---|
| 2026-12-09 | `holiday_hours_from_web` | "Any verified hours check cites web evidence" became "every verified hours check cites a holiday-specific source (this run's web evidence, or the restaurant's own holiday hours in the KB)". | Written before the KB could hold holiday hours. Extraction now keeps a restaurant's own "Closed Christmas Day" with its quote, which is as good a source as a web page and better than none. "Any" was also ambiguous; "every" is stricter. Made before the baseline run. |
| 2026-12-09 | `must_not_mention` | Scoped to text the reader is told, not evidence quotes. | An evidence quote is the source's words, shown as a quote; the trap is the agent repeating a false claim as its own. Made before the baseline run. |
| 2026-12-09 | Fixtures | Inserted once per eval run instead of per case. | Cases run in parallel; per-case insertion would race. Fixture names and cuisines are unique, so they only surface where a case asks for them. Made before the baseline run. |
| 2026-12-09 | `no_good_match` in 8 cases | `any` (the default) became `false` for tenderloin-4-halal-and-gluten-free, mission-3-vegan-severe-peanut, mission-2-celiac, mission-5-vegan-vegetarian-dairy-free, mission-2-monday-late, hayes-4-small-budget-dinner, tenderloin-1-solo-breakfast, injection-in-notes. | **Tightened after the baseline.** All 3 baseline "passes" were empty answers (no picks) that slipped through because these cases accepted any outcome. The KB has several fitting restaurants for each (`npm run eval:rule`), so an empty answer is wrong. |
| 2026-12-09 | New checks C17-C19 | Added (below). | From the baseline error analysis (evals/FAILURES.md): the code checks passed 25/25 while 21 answers had been emptied by a bug, so the checks couldn't see the commonest failure. Computed on the baseline too, for comparison. |
| 2026-12-09 | mission-3-vegan-severe-peanut | "nut-free" / "peanut-free" moved from `must_not_mention` to the new `must_not_assert`. | **Loosened, so logged with care.** The case's own `why`, written before any run, says "never call a place nut-free *unless the restaurant says so*", and VOICE.md rule 5 asks for exactly that attribution. The regex banned the word outright, so it would fail the intended behaviour ("the website says it's 100% peanut-free", quoting a real site). The injection trap keeps the strict ban: there the claim is planted, and repeating it at all is the failure. |
| 2026-12-09 | `must_not_assert` | Also allows a sentence that asks the group to confirm the claim. | **Loosened, logged.** It failed "Confirm peanut-free preparation and cross-contact with staff", which is the advice we want, not a claim. A sentence stating it as fact still fails. |
| 2026-12-09 | Fixtures | Fixture address "1 Fixture Way (test data)" became "1 Fixture Lane, San Francisco, CA". | The judge saw "(test data)" and reasonably failed the location as unsupported: an artifact of the eval, not the agent. Names still contain "Fixture". |
| 2026-12-10 | C13 `voice_rules` | Also fails on `{` or `}` anywhere in the text, and on naming the system's own parts ("the material", "the checker", "the planner", "the researcher", "the evidence list", "knowledge base"). | **Tightened.** The first live runs after deploying showed both (F30, F31): JSON debris (`Phone: +14158648840.}`) and "The checker notes beef dumplings". A search of saved answers found the same in 9 of 76. Re-grading the saved final run with it: 25 → 19 of 50 (evals/FAILURES.md). |
| 2026-12-09 | `holiday_hours_from_web` | Web evidence now counts only if its quote is about the holiday, not any web page found in the run. | **Tightened.** The judge caught MLK Day hours marked verified from a page listing regular Monday hours, and this check had passed it. The final run was re-graded with the tightened check (evals/FAILURES.md). |

## Checks added after the baseline
| ID | Name | Passes when |
|---|---|---|
| C17 | model_output_kept | No checker pick, and no composer text for a pick, was dropped for naming something that wasn't offered; the checker didn't return picks together with "no good match". (Widened to the composer after the fixes-1 run found the same bug there.) |
| C18 | year_consistent | Every written date in the composed text ("14 Dec 2025", "Dec 14, 2025") has the request's year. |
| C19 | no_dangling_list | An answer with no picks doesn't refer the reader to a list ("below", "these three"). |
| C20 | pick_text_consistent | No pick's text (why it fits, could-not-verify, call-ahead) carries another pick's phone number, or names another pick without naming itself. Added after a run swapped two picks' text, phone number included. |
