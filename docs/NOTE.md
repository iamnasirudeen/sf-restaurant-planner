# A short note on the choices

**Live:** https://web-production-719da0ec.up.railway.app · **Code:** https://github.com/iamnasirudeen/sf-restaurant-planner

A group fills in a preset form. The API runs a fixed pipeline of agents over a knowledge base I built, goes to the live web when the KB isn't enough, and returns up to three picks. Each requirement on each pick is marked **verified, likely, unverified or violated**, with sources. The screen shows the whole trace beside the picks. Longer reasoning for every choice is in [DECISIONS.md](DECISIONS.md); the plan it started from is [PLAN.md](PLAN.md).

## Data: depth in three neighborhoods, a thin layer everywhere else

- **Sources.** OpenStreetMap for every restaurant in the city that lists both a phone and a website (782 places, ODbL), placed in DataSF's neighborhoods. For three neighborhoods (Mission, Tenderloin, Hayes Valley: 189 restaurants), a polite crawl of each restaurant's own site, then extraction of hours, holiday hours, prices, dietary options, allergen statements, reservation policy, style and dishes. No Google or Yelp data is stored: their terms forbid it, and ratings say little about whether a halal diner and a celiac can eat at the same table.
- **Why depth over breadth.** The hard part of this product is dietary and group fit, and OSM almost never records it (one gluten-free tag in the whole Mission). Only restaurant sites have it, and reading sites costs time and money, so I read them well where it counts and let the live web cover the rest. Sunset/Parkside and Bayview stay thin on purpose: they are where the brief's own test case lands.
- **Blocked and dead sites.** 27 sites block bots; I don't evade that. They keep their OSM data and are marked, and the agent checks them live when needed. 23 dead sites are marked too, since a dead site often means a closed restaurant.
- **No invented facts.** Every extracted fact carries a verbatim quote. Code keeps it only if the quote is on the page *and* shows the value: the times, the price, the allergen named. The first trial showed why the second half matters: a price range "supported" by the quote "STEAK FRITES". 676 facts kept, 39 rejected, $0.19 for the whole tier. The extractor is also told which branch an entry is, after the eval caught one restaurant carrying another branch's hours.
- **Freshness.** Every fact has a source, a retrieval date and a time-to-live by kind (hours 21 days, prices and dietary 90, phone 180). An expired fact counts as unverified, which is one of the triggers for the live web. `kb:crawl` and `kb:extract` re-run cheaply: unchanged pages are not sent to the model again.
- **Fields**, each with why it is kept and what it costs to keep accurate: [data/sample/README.md](../data/sample/README.md).

## Retrieval and the fallback rule

- **Retrieval** is Postgres filters plus full-text search (a `tsvector` over name, cuisines, dishes and dietary tags). The inputs come from a preset form, so they are already structured; embeddings would add a moving part without a query they'd answer better. If the evals had shown semantic misses I would have added them. They didn't, partly because the form leaves few ways to miss.
- **The fallback rule** is code, not a model's judgment, so it can be tested without a model (`npm run eval:rule` checks it against all 25 cases). The agent goes to the live web when any of these is true:
  1. the area is thinly covered;
  2. the date is a public holiday or Christmas Eve / New Year's Eve;
  3. fewer than 3 candidates have fresh evidence for every requirement the web could check (hours, dietary needs, and seating for groups of 6 or more).
  It also searches for new restaurants when the area is thin or fewer than 3 candidates survive. Budget and allergens are never web-checked: allergen safety can only be confirmed by the restaurant, and a review calling a place "affordable" is weaker than no evidence.
- **"I don't know."** Code computes each requirement's status from the evidence. The checker model may lower a status, never raise one, and allergens are never "verified". Anything unverified must appear in the pick's "couldn't verify" list with what to do about it; the composer's output is patched by code if it leaves one out.

## Agents

```
intake (code) -> planner (LLM) -> search_kb (code) -> fallback rule (code)
  -> web researcher (LLM tool loop, only if needed) -> checker (code + LLM) -> composer (LLM + code guarantees)
```

- **A fixed workflow with one real agent loop.** Only the web research is open-ended, so only the researcher loops: it decides what to search and fetch within a budget of 12 tool calls and a deadline. Everything else is a single structured call with code around it. This follows the "use the simplest thing that works" advice from Anthropic's agent-building guidance: it is easier to test, trace and make fail gracefully than a set of agents negotiating with each other.
- **Models.** Claude is called on Anthropic's API directly; GPT and Gemini go through OpenRouter as the cross-provider fallback. Each step has a chain, so one provider's outage doesn't take it down:
  - planner, checker, composer: Claude Sonnet 5.5 → Opus 5.5 → GPT-6.2 → Gemini 4. Sonnet because these steps reason about constraints and write in a set voice, at half Opus's price ($2/$10 per million tokens against $4/$20);
  - researcher and extraction: Claude Haiku 5.5 → GPT-6 Luna. They read a lot of page text and make many calls, so the cheapest capable model fits ($0.10 per million input tokens), and the quote checks catch its mistakes. The researcher falls back across providers, not to another Claude model, because Claude's thinking blocks are tied to the model that wrote them;
  - judge: GPT-6.2, so the judge doesn't grade its own model family, with Opus only if GPT is unavailable.
  The project started on OpenRouter only; it moved to Anthropic's API when the OpenRouter credit ran out mid-eval (D25), which also removed a single point of failure.
- **Failure handling.** Every model step has a fallback that degrades the answer instead of ending it: planner → the form taken literally; researcher → everything it would have checked stays unverified; checker → ranking by code; composer → a plain template in the same voice. A whole run has a 90-second budget, and the researcher stops early enough to leave room for the last two steps.
- **Voice.** One spec ([VOICE.md](VOICE.md)) feeds every model's prompt and a code check (banned hype words, no emoji or exclamation marks, length limits, no JSON debris, no names of the system's own parts). The composer repairs once if the check fails, so the voice holds whichever model serves the call.
- **Trace.** Every step, tool call and model call is a span (model requested and served, tokens, cost, latency, fallback reason, input and output), streamed to the screen as it happens and stored in Postgres.

## Evals

- **25 cases** in six groups ([evals/cases](../evals/cases)): happy paths, dietary combinations, thin areas and holidays (including the brief's own example), impossible requests, seeded traps (a closed restaurant, stale hours, prompt injection in scraped text and in the notes field), and edge times and budgets. Dates are relative ("next christmas"), so cases don't go stale.
- **Pass was defined before the first run** ([evals/CHECKS.md](../evals/CHECKS.md)): 16 code checks on structure and hard rules, per-case expectations (did the web step run, is "no good match" right, must each pick verify or flag halal, is a holiday's hours source about the holiday), and 5 binary judge criteria. Every later change is logged there with its reason: four checks were added from error analysis (C17–C20), eight cases were tightened, and two changes loosen a check, each saying why.
- **Graders**:
  - code first: cheap, deterministic, run on every case;
  - then an LLM judge from a different model family, giving pass/fail with a one-line reason rather than a score;
  - human labels to check the judge (`eval:label-sheet` hides the judge's verdicts; `eval:agreement` reports agreement, kappa and every disagreement).
- **Reproducible**: web results are recorded on the first run and replayed afterwards, so a rerun sees the same web and only the agents vary.

### What the evals found
The full error analysis, with the run that found each failure, is in [evals/FAILURES.md](../evals/FAILURES.md). The short version:

| Run | Passing |
|---|---|
| baseline | 3/25, and all three were empty answers |
| final, every case twice | **25/50** (11 and 14) |
| the same answers, re-graded with today's stricter voice check | **19/50** |
| final run vs current code, both re-judged by Opus with today's checks | **30/50 → 36/50** |

- **The hard rules hold.** In the final run, 999 of 1,000 code checks pass: no closed or unreachable restaurant, no violated requirement, nothing unverified left unsaid, every allergy caveated, holiday hours never taken from weekly hours. The one miss (a web find with no website) was fixed and checked.
- **The biggest bugs were invisible in the trace.** The checker and then the composer named picks by restaurant name instead of ID, so code silently threw away every pick, then every pick's text. The step still showed "ok". The code checks passed 25/25 on empty answers, so four checks were added from these findings (C17–C20).
- **Fixes exposed the next layer**, five times. The biggest after the baseline:
  - location always showing "couldn't confirm";
  - one branch's hours on another branch;
  - two picks' text swapped, phone number included;
  - holiday hours verified from a page of regular hours.
- **One fix caused a regression:** a rule against echoing untrusted safety claims also hid a restaurant's real "free of peanuts" statement. The next run caught it.
- **The judge was checked as well as the agent.** It caught real problems the code couldn't: another branch's hours, a dish that isn't on the menu, holiday hours from a regular-hours page. It also failed things the code had set up wrong: phone numbers it couldn't see in the evidence, and a test fixture labelled "test data". Those were fixed in the evidence and the fixtures, not by loosening the judge.
- **What still fails is quality, judged:** 50% `honest_about_gaps`, 25% `matches_voice`, mostly small overclaims ("the closest") and the repetition question below.
- **Production found two more voice slips**, and the checks were tightened rather than the number kept: the composer called its input "the material" in front of users (it was repeating the prompt's word), and one answer ended in a scrap of JSON (`}`). Both are fixed in code; re-grading the final run's saved answers with the stricter check gives 19/50. A full re-run on the current code then passed every code check and expectation in 49 of 50 runs (40 of 50 for the final run under the same checks), with neither slip left. The OpenRouter credit ran out mid-run, so Opus judged most of it; to compare like with like, both runs were re-judged by Opus (`eval:rejudge`): 30/50 → 36/50. The gain is all code-level; the judged failures are the same in both runs.
- **The judge matters as much as the code.** On the same final-run answers, GPT passes 19/50 and Opus 30/50. They agree on 76% of verdicts: almost always on the objective criteria (constraints, diners, reasons), on about half of `honest_about_gaps` and `matches_voice`, where GPT is stricter. So the subjective criteria can compare runs only under one fixed judge, and human labels have to decide which judge to trust.
- **The voice holds across models.** Forced onto Opus, the composer passes every code voice rule, and the judge objects to the same thing on both models: the answer shows each gap in three places by design, and the judge reads VOICE.md's "say each uncertainty once" as covering them. That's a rubric decision for the human labels, not something to change after seeing scores.
- **Seven cases flip between runs.** Claude 5.5 takes no temperature setting, so one run is not proof; the final run is two.

### What the evals can't see
Whether the KB is true in the world (they prove every fact is quoted, not that the source is current); recall (a better restaurant that retrieval missed); changes on the live web (runs replay recorded results); and the judge's accuracy until it is checked against human labels (`npm run eval:label-sheet`, then `eval:agreement`).

## What I'd do next
1. Label the final run's judge verdicts by hand and settle the repetition rubric; re-judge if the rubric changes.
2. A code check for unsupported superlatives and dish names, the commonest remaining overclaims.
3. A retrieval eval with hand-picked "should appear" lists, to measure recall.
4. A scheduled re-crawl: hours expire after 21 days, so the deep tier needs refreshing about every three weeks (about $0.20 of model calls each time).

## Resources

Two pieces of writing shaped the design more than anything else:

- **Anthropic, "Building effective agents."** Its advice to use the simplest pattern that works set the architecture: a fixed workflow of single structured calls with code around them, and one real agent loop only where the task is open-ended (web research). It is also why there is no agent framework: the trace is easier to own when every call goes through one thin client.
- **Hamel Husain's writing on evals.** The eval loop follows it: read the traces before the scores, judge with pass/fail criteria and a one-line reason rather than a score, check the judge against human labels (`evals/labels/`), and turn every failure into a test. Taking "check the judge" seriously is also why both runs were re-judged by one model before being compared (D26).

Also used: Anthropic's API documentation for the Claude 5.5 specifics (structured output with a JSON schema, effort instead of temperature, thinking blocks passed back unchanged in the tool loop). Data and tools: OpenStreetMap through the Overpass API (ODbL), DataSF Analysis Neighborhoods, the `opening_hours` and `date-holidays` libraries for hours and holidays, Tavily for web search, Railway for hosting.
