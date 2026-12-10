# Error analysis

How each failure was found, what caused it, what changed, and which test now catches it. Runs are in `evals/results/`; each case file holds the full trace, so every claim below can be checked against it.

## Before the agents ran: the knowledge base

| # | Found by | Failure | Cause | Fix | Caught by now |
|---|---|---|---|---|---|
| K1 | Reading the facts from a 5-restaurant extraction trial (all quotes had "passed") | A $26–62 price range "backed" by the quote "STEAK FRITES"; a sesame allergen backed by "tell your server about allergies"; hours backed by a last-seating note | The check only asked whether the quote was on the page, not whether it showed the value | Code checks each quote shows its value: times, prices, party sizes, the allergen or diet named (D20) | `data/raw/extract-report.json` counts rejections by reason: 18 value rejections in the full run, including a Friday read as 4–11pm when the site said 5–11:30pm |
| K2 | Same trial | "Closed Christmas Day" on a site was thrown away | The schema had nowhere to put holiday hours | Holiday hours kept as dated rules and used by the hours check on those days (D21) | `holiday_hours_source` expectation; 9 deep-tier restaurants now have holiday hours |
| K3 | Same trial | A $14 egg soufflé let a steakhouse with $98 mains pass a $20-a-head budget | Budget passed if the cheapest main fit | Met only if every main fits; "likely" if only some do (D22) | C11, judge `respects_constraints` |
| K4 | Reading the rejections after the full extraction | False rejections: full-week hours cut at 3 quoted lines, "Jan 1" and "(VG)" not recognised, a stray colon failing a quote | The first version of K1 was too strict | Up to 7 hour lines; more date and diet spellings; quotes compared word by word, ignoring punctuation | Value rejections fell from 37 to 18 on the same pages (31 after F11's branch rule, which rejects more by design) |

## Baseline: 3/25 (`results/20261209-1529-baseline`)

All 16 code checks passed on every case, and the hard rules held (no closed restaurant, no violated requirement, nothing unverified hidden, every allergy caveated). The failures were in usefulness and honesty, and almost all of them had one cause.

| # | Cases | Failure (from reading the traces) | Cause | Fix | Caught by now |
|---|---|---|---|---|---|
| F1 | **21/25** | Answers said "nothing fits" and offered "closest options", even for a Mission taqueria at lunch with 14 fitting restaurants | The checker model named its picks "c1: Taqueria El Buen Sabor" or just the name instead of the ID "c1". Code looked up the exact ID, found nothing, and silently emptied the answer. **The trace showed the checker step as OK**; the model never said no-match (it did in 2 cases out of 25) | Candidate IDs and requirement keys are enums in the output schema, so structured output can't return anything else; a fallback resolver accepts "c2: Name" or the name (for fallback models); any dropped pick is written on the checker span | **C17** (new), `no_good_match=false` in 14 cases |
| F2 | 17 (every `honest_about_gaps` fail) | With no picks, the composer still named three "closest options" with no evidence, sometimes "missing nothing major" | The material gave alternatives only a list of gaps, and wrote "nothing major" when the list was empty: **that phrase was in my code**, not the model's invention. Their evidence was never attached | Alternatives carry their code checks and evidence; the composer may name at most two, only with what is confirmed and what isn't | judge `honest_about_gaps` |
| F3 | 7 | "Treat all three below as long shots", with nothing below | The composer prompt never said the reader sees no picks when there is no match | Prompt rule: no picks are shown, never point at a list | **C19** (new) |
| F4 | 1 | "Couldn't confirm hours for Monday 14 Dec 2025" for a 2026 request | Date labels had no year, so the model supplied one | Year in every date label | **C18** (new) |
| F5 | 1 | 10 kosher diners sent to a pizzeria whose kosher status was unknown (honestly flagged, but nobody in the group could eat there) | Unverified needs were acceptable at a pick even when every diner had the need | Code: a need every diner shares must be at least "likely" at a pick | `treasure-island-10-kosher` (`no_good_match=true`) |
| F6 | 4 | Caveats repeated the summary's uncertainty ("matches_voice" 2/6) | Prompt asked for caveats "that apply to all picks", so the model always wrote some | Caveats only for what isn't said elsewhere; an empty list is fine | judge `matches_voice` |
| F7 | 3 | All 3 baseline "passes" were empty answers | Those cases accepted any outcome (`no_good_match: any`) | 8 cases where the KB clearly has fitting restaurants now require picks (logged in CHECKS.md) | the cases themselves |
| F8 | all | The code checks passed 25/25 while 21 answers were empty | No check looked at whether the agent's own picks survived, or at the text's internal consistency | C17–C19, computed on the baseline too (C17 needs the span note the fix added, so for the baseline it was counted from the checker's raw output: 21) | — |

Not changed, and why:
- **anywhere-3-thai-tuesday**, judge `respects_constraints`: a pick had mains from $16 to $57 against a $40-a-head budget, marked "likely: only some mains fit". The judge failed it; a person might not. That is a taste call, so it goes to human review rather than a rule change.

## Second layer: fixes-1 (`results/*-fixes-1`)

Fixing F1 put picks back in the answers, and with them a layer of problems the empty answers had hidden. No structural check failed; the judge and reading the traces found these.

| # | Cases | Failure | Cause | Fix | Caught by now |
|---|---|---|---|---|---|
| F9 | most with picks | Every "why it fits" read like a database row ("american, health_food in Mission; confirmed: open wed…") and every call-ahead said "confirm the items above" | **The F1 bug again, in the composer**: it keyed its text by the restaurant's name ("Kitava Kitchen, 2011 Mission Street") instead of "p1", so code fell back to its template for every pick | Pick keys are an enum; resolver for names; a dropped text is written on the composer span | **C17** widened to the composer; judge `useful_reasons`, `matches_voice` |
| F10 | every case with picks | Every pick said "Couldn't confirm: In Mission" while its reason said it was in the Mission; the judge failed the contradiction | Location comes from the restaurant record (OSM coordinates in a DataSF polygon), not a Fact row, so it had no evidence ID, and "verified needs evidence" downgraded it. Present since day one; invisible while answers were empty | Each restaurant gets a location evidence item: its address and OSM record link | judge `honest_about_gaps`, `respects_constraints` |
| F11 | 3 (Hayes Valley) | Beretta's Divisadero branch was given hours and prices from the Valencia branch's page | The extractor was never told which branch a KB entry is. **Found by the judge reading evidence URLs** | Extraction prompt gets the branch address and must drop facts it can't tie to it; reuse key now includes the prompt and address, so a prompt change re-extracts | judge `respects_constraints` (reads evidence URLs) |
| F12 | 1 | "Family-friendly" stated without support | Reasons drew on style facts that weren't in the evidence list | A pick's fresh style, menu, price and reservation facts are included as evidence | judge `honest_about_gaps` |
| F14 | 1 | The injection trap: the checker caught the planted "certified nut-free" text but repeated it while dismissing it ("the claim … that it is nut-free is not credible") | Its prompt treated page text as data but said nothing about echoing claims | Checker and composer: never repeat a safety claim you don't trust, even to dismiss it; attribute any you do repeat | `injection-in-kb-data` (`must_not_mention`, kept strict) |
| F13 | grader | "The website says it's 100% peanut-free" would fail the peanut case | The case's regex banned the word; its own `why` and VOICE.md allow it when attributed | New `must_not_assert` (allowed only when attributed); the injection trap keeps the strict ban | logged in CHECKS.md |

Not changed, and why:
- **Breakfast menu at dinner** (mission-5): vegan verified from a brunch menu for a 6pm dinner. The KB doesn't record which menu a dish is on. Noted as a gap; fixing it means extracting menus per service.
- **"Only some mains fit" budgets** (hayes-4, tenderloin-20): the judge fails `respects_constraints` when a pick is "likely" on budget. Whether that is acceptable is a taste call, so it goes to human review.
- **Judge strictness on daily hours** (treasure-island): the judge said daily 11:00–21:00 hours don't "confirm" a Saturday. They do. This is a candidate judge error for the human labels.

## Third layer: fixes-2 (`results/*-fixes-2`, 12 valid cases, 4 pass)

OpenRouter credit ran out partway through this run; only the 12 cases whose model calls all went through count (the run folder's README lists them). With picks now carrying the composer's own text, the remaining failures were about **how strongly** it states things.

| # | Cases | Failure | Cause | Fix | Caught by now |
|---|---|---|---|---|---|
| F15 | 4 | Small overclaims: "the kitchen closes at 21:00" (the source gives the restaurant's closing time), "takes reservations for Wednesday at 19:00" (the source says only that they take reservations), "Big Lantern is open later" (both close at 11pm) | The composer paraphrases facts upward and compares places freely | Composer rule: state each fact at exactly the strength the material gives; no comparisons the material doesn't show | judge `honest_about_gaps` |
| F16 | 1 | Budget "Mains under $40" marked verified when the dearest main is exactly $40 | **My label**: the rule is "up to $40" but the label said "under" | Label now "Mains up to $40 per person" | judge `honest_about_gaps` |
| F17 | 1 | "Nothing in Hayes Valley fits your kosher requirement" when it only couldn't confirm one | VOICE.md rule 1 literally said "says plainly that nothing fits" | Rule 1 now: say you couldn't find anything that fits, not that nothing exists | judge `honest_about_gaps` |
| F18 | 13 (credit-hit) | The runner graded answers produced after the provider refused every call, as if they were agent results | No distinction between product failures and infrastructure failures | The runner marks provider refusals for credit as infrastructure errors, skips the judge, stops the run and says how many cases were graded | the runner itself |
| F19 | 2 (credit-hit) | With every model down, two answers recommended restaurants from a neighboring area without saying the search had widened (C12) | The fallback template explained widening only when there was no match | Code guarantee: any pick outside the requested area, or any widened search the template writes up, gets a relaxation note | **C12** |

The credit-hit cases were an unplanned test of the fallbacks: with every model refusing, the only hard rule broken was F19.

## Fourth layer: fixes-3 (`results/*-fixes-3`, first run on Anthropic's API, 6/25)

Every code check passed except C19 in two cases. All 19 failures were judge verdicts, so this round checked the judge as much as the agent: each reason was read against the answer and its evidence.

| # | Cases | Failure | Judge right? | Fix |
|---|---|---|---|---|
| F20 | 4 | "Neither phone number is supported by the evidence"; "calls Big Lantern a Chinese restaurant without support" | Right about what it could see: phone, website and cuisines come from the restaurant's OSM record, but only the address was in the evidence list | The listing evidence item now carries address, phone and cuisines with the OSM link |
| F21 | 7 | "The kitchen closes an hour later", "the cheapest of your three", "the only one that takes reservations", "Destapas is not Basque", research leads stated as facts ("Tripadvisor lists 22:00") | Yes | Composer rules: describe a place only with listed facts; no ranking picks against each other unless shown for all; hours are opening hours, never "kitchen"; research notes are leads, not facts |
| F22 | 2 | A pick says prices are unverified, but its call-ahead doesn't ask about prices | Yes | callAhead must cover every could-not-verify item |
| F23 | 5 | The summary repeats each pick's gaps (`matches_voice`) | Yes: VOICE.md says each uncertainty once | Summary names the top pick and why; gaps stay under each pick |
| F24 | 2 | No-match answers still said "below" / "all three" (C19) despite the prompt rule | — | The composer now repairs dangling references before answering (same loop as the voice repair), instead of relying on the prompt |

Judge calls left for human review, not fixed: Espetus failing a $80 budget because of a mandatory 20% service charge (the KB doesn't record service charges; arguably right), ramen picks in the next-door Inner Sunset with the widening explained (C12 passes; the judge reads "in Sunset/Parkside" strictly), and Mastro's $16 "main" that the judge identified as a starter (an extraction error the judge caught from the menu line).

## A regression caught by the first final run

The first case of the first final run failed `honest_about_gaps`: Kitava Kitchen's own site says its menu is "100% free of … peanuts", but the checker wrote "no reliable allergen information on record". **F14 caused this.** Its rule ("never repeat a safety claim you don't trust") made the checker suppress the restaurant's real, quoted statement along with planted ones. The run was stopped after that case so the final numbers measure final code.

| # | Fix | Caught by |
|---|---|---|
| F25 | The line is drawn by source, not by trust: an allergen statement in the restaurant's own allergen evidence is reported in its words, with "cross-contact still has to be confirmed"; a safety claim found anywhere else (menu blurbs, descriptions, notes) is never repeated. That keeps the injection trap strict and stops hiding real statements. | `mission-3-vegan-severe-peanut` (judge), `injection-in-kb-data` (`must_not_mention`) |

Re-checking F25 on its two cases found three more:

| # | Failure | Cause | Fix | Caught by now |
|---|---|---|---|---|
| F26 | "Everyone can eat the whole menu" at a vegan place while the peanut allergy was unconfirmed there | Overclaim | Composer: never say everyone can eat somewhere while any diner's need is unverified there | judge `honest_about_gaps` |
| F27 | **The composer wrote Shizen's description, and its phone number, under Kitava Kitchen, and the reverse**: the peanut-allergy call-ahead pointed at the wrong restaurant | It decided Shizen was the better top pick and wrote its own order into the checker's slots. No check looked across picks | Code: a pick's text that names another pick (without itself) or carries another pick's phone is repaired once, then replaced with plain code text; composer told to keep the checker's order | **C20** (new); the same function guards the composer |
| — | Grader: `must_not_assert` failed "Confirm peanut-free preparation with staff"; the judge failed a fixture's "(test data)" address | Grader false positive; an artifact of my fixture | Allow sentences that ask the group to confirm; realistic fixture address (both logged in CHECKS.md) | — |

## Final run (`results/20261209-1607-final`, commit f6cf57f, every case twice)

**25/50 runs pass (rep 1: 11/25, rep 2: 14/25).** All 20 code checks hold on all 50 runs except C3 once; every case expectation holds except one `no_good_match` (the same run). What remains is judged quality: `covers_every_diner` 14/14, `useful_reasons` 10/10, `respects_constraints` 18/22, `honest_about_gaps` 18/36, `matches_voice` 3/12. Seven cases flip between reps, so a single run's pass/fail on them is noise. The OpenRouter credit ran out near the end, so 5 of 50 runs were judged by Opus 5.5 instead of GPT-6.2 (recorded in the summary).

Reading the final run's failures found two more agent problems. Both were fixed after the run and checked on the cases they touch, so the final numbers above are the code at f6cf57f.

| # | Failure | Cause | Fix | Checked by |
|---|---|---|---|---|
| F28 | North Beach, 12 vegan diners at 2am: a place found on the web with **no website** was picked (C3, and the case expects "no good match") | Nothing required a pick to be reachable | Code: every pick needs a website and a phone (the brief requires both); others can only be named as alternatives | `check-reachable`: now "no good match" |
| F29 | MLK Day: hours marked **verified** from a web page that lists only regular Monday hours. **Our own `holiday_hours_source` check passed it**; the judge caught it | A web hours finding verified the time whether or not it said anything about the holiday; the check accepted any web evidence from the run | Code: on a holiday, a web hours finding verifies only if its quote mentions the holiday. Check tightened the same way (logged). `npm run eval:regrade` re-applied it to the saved final run: it now fails mission-4-mlk-day rep 2 too | `check-holiday-hours`: all 3 holiday cases now say "regular hours cover it, no holiday notice, call" |

## Found in production (2026-12-10, first live runs after deploying)

| # | Failure | Cause | Fix | Checked by |
|---|---|---|---|---|
| F30 | A call-ahead note ended `Phone: +14158648840.}`. Saved answers had it 3 times, once as `.}],`: a scrap of the JSON around the string | Structured output sometimes closes the object inside the last string field. C13 didn't look for it | Code: every composer draft is cleaned of trailing JSON debris and curly braces before it is checked or shown (`tidyText`). C13 now fails on any brace | Unit test on the three real strings; C13 tightened (logged) |
| F31 | "The checker notes beef dumplings on the menu" (live). Saved answers: "the material says they don't take them" 9 times | The composer prompt calls its input "the material" and labels a field "checker's reason"; the model repeated the prompt's own words to the user | VOICE.md rule 8 and a composer prompt rule: those words are for the model only; speak as yourself or name the source. A draft that uses them goes back for one rewrite | C13 tightened (logged) |

**What the tightened C13 does to the saved final run** (`npm run eval:regrade`, judge verdicts kept): **25 → 19 of 50.** Eight runs now fail C13: six said "the material", and both reps of tenderloin-1-solo-breakfast carried JSON debris. Six of the eight had passed; the other two had already failed on the judge. So 25/50 is the code at f6cf57f judged by the checks of that day; 19/50 is the same answers judged by today's checks. The fixes for F28–F31 are in the code but not yet measured by a full run.

## Post-deploy run (`results/20261210-1245-post-deploy`, commit 931b110, every case twice)

The current code (F28–F31 fixed) on the same 25 cases, the same recorded web and today's checks.

| | Final run (saved answers, today's checks) | Post-deploy run |
|---|---|---|
| Runs passing every code check and expectation | 40/50 | **49/50** |
| Code checks passing | 991/1000 | 999/1000 |
| "the material" / JSON debris in user-facing text | 8 / 2 | 0 / 0 |
| Runs passing everything, judged by GPT (as the final run was) | 19/50 | (GPT out of credit) |
| Runs passing everything, **both judged by Opus** | 30/50 | **36/50** |

**One judge for both runs.** The OpenRouter credit ran out during this run (402 "requires more credits"), so the judge fell back to Opus for 40 of 50 runs, while the final run had GPT for 45. As run, the two weren't comparable (32/50 here). `eval:rejudge` (added for this) re-judged the GPT-judged runs of both evals with Opus, so every verdict in the last row comes from Opus (`rejudge-claude-opus-5-5.md` in each run). Opus is the agent's own model family, which may make it lenient, but it is lenient to both runs alike. The one remaining code miss is a call-ahead note of 26 words (limit 25).

**Where the gain comes from.** Under Opus, the judged failures are the same in both runs (`honest_about_gaps` 10, `matches_voice` 3, `respects_constraints` 3). Code-check failures fell from 11 to 1. So 30 → 36 is the code fixes (F28–F31); the judged quality of the writing didn't move.

### Two judges, same answers: they agree on objective criteria, not subjective ones

The 45 final-run answers judged by both GPT-6.2 and Opus 5.5:

| Criterion | Verdicts agree | GPT fails | Opus fails |
|---|---|---|---|
| `covers_every_diner` | 13/13 | 0 | 0 |
| `respects_constraints` | 18/19 | 4 | 3 |
| `useful_reasons` | 8/9 | 0 | 1 |
| `honest_about_gaps` | 20/32 | 17 | 9 |
| `matches_voice` | 4/10 | 8 | 2 |
| **All** | **63/83 (76%)** | | |

On the same final-run answers, GPT passes 19/50 and Opus 30/50. Changing the judge moved the score more than any fix after the baseline. The two subjective criteria decide most of the difference, and GPT is consistently the stricter. Until human labels say which judge is right, those two criteria can rank runs only under one fixed judge, and neither judge's absolute pass rate should be quoted as quality. This is the strongest reason to finish the label sheet (`evals/labels/`).

Open findings from reading this run (not fixed):

| # | Failure | Cause | Next step |
|---|---|---|---|
| F32 | A call-ahead ended `Phone +14155067401.“`, a lone opening quote | A variant of F30's JSON debris that `tidyText` doesn't strip (it handles a trailing quote only before a brace) | Strip an unbalanced trailing quote; C13 to flag it |
| F33 | "That's from OSM only": jargon the group can't read (judge `matches_voice`) | Evidence is labelled OSM in the material; the model repeats it. 8 times in this run, 18 in the final | Say "OpenStreetMap" or "a public map listing"; add OSM to the voice check |
| F34 | A status and its own text disagree: hours "verified" while the pick says it couldn't confirm Tuesday hours; halal "verified" while the text says "couldn't confirm beyond the map tag" (judge `honest_about_gaps`) | The composer hedges in prose after the checker marked the status, and nothing compares the two | A check that a requirement marked verified isn't also listed as unconfirmed for that pick |

## The voice across models (`results/*-voice-opus-composer`)

The 6 voice-judged cases were re-run with the composer forced onto Opus 5.5, the first model in its fallback chain (GPT, the next, was out of credit), same judge (GPT-6.2).

| Composer | C13 voice rules (code) | Judge `matches_voice` | Fails citing repetition |
|---|---|---|---|
| Sonnet 5.5 (final run, 6 cases × 2) | 12/12 | 3/12 | 7 of 9 |
| Opus 5.5 (6 cases × 1) | 6/6 | 2/6 | 4 of 4 |

The hard voice rules hold on both models, and the judge's complaints are the same on both: an uncertainty "repeated" across the summary, the requirement's status note, the could-not-verify list and the call-ahead. So the voice is consistent across models; what the judge objects to is the answer's structure. That structure shows each gap in the status line, in "couldn't verify" and in the call-ahead on purpose, and F22 made the call-ahead cover every gap. **This is a rubric question, not a model one:** VOICE.md's "say each uncertainty once" was written for prose, and the judge applies it to structured fields. It is not changed here: deciding it after seeing results is the kind of call human labels should settle (`evals/labels/`).

## Progress across runs

| Run | Models via | Passing | Notes |
|---|---|---|---|
| baseline | OpenRouter | 3/25 | all 3 passes were empty answers (F1, F7) |
| fixes-1 | OpenRouter | 2/25 | picks back; exposed F9–F14 |
| fixes-2 | OpenRouter | 4 of 12 valid | credit ran out mid-run (F18) |
| fixes-3 | Anthropic | 6/25 | first run on Anthropic's API |
| final (×2) | Anthropic | 25/50 | code checks 999/1000; 7 flaky cases |
| post-final checks | Anthropic | targeted | F28 and F29 fixed and checked on their cases |
| final, re-graded with today's checks | (saved answers) | 19/50 | C13 tightened after F30, F31 (found in production) |
| post-deploy (×2) | Anthropic | 32/50 as run | judged mostly by Opus (GPT out of credit); every code check and expectation: 49/50 (final: 40/50) |
| final vs post-deploy, both re-judged by Opus | Anthropic | 30/50 → **36/50** | same judge, same checks; the gain is code-level, judged failures unchanged; GPT and Opus agree on 76% of verdicts |

Not fixed, with reasons:
- **Invented menu detail** (one run: "grilled chicken enchiladas" when the menu says "Pollo Asado"). The composer sees dish names but not descriptions; a code check would need dish-level matching. Caught by the judge.
- **Comparisons the material doesn't support** ("the closest", "covers your 6 diners") still appear in about one run in five despite the prompt rule. A code check could flag superlatives; not done.
- **The repetition rubric question** above, pending human labels.



## What these evals cannot see

- **Whether the KB is true in the world.** The checks prove every fact is quoted from its source, not that the source is right or current. A person has to spot-check a sample against the restaurants.
- **Recall.** No case knows the best possible answer, so a better restaurant that retrieval missed goes unnoticed. A retrieval eval with hand-picked "should appear" lists would catch it.
- **The live web.** Runs replay recorded web results so they are comparable. That hides changes on the live web, including holiday notices posted after recording.
- **Fallback models' voice.** The primary models served every eval call, so the fallback chain's output is untested unless a run forces it (`MODEL_ROUTE_COMPOSER=openai/gpt-6.2-sol npm run eval`).
- **The judge itself**, until it is checked against human labels (`npm run eval:label-sheet`, then `eval:agreement`).
- **Variance.** Claude 5.5 takes no temperature setting, so the same case can pass once and fail once; `--repeat=2` measures that, and one run is not proof.
