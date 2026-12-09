# A short note on the choices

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
  - planner, checker, composer: Claude Sonnet 5.5 → Opus 5.5 → GPT-6.2 → Gemini 4. Sonnet because these steps reason about constraints and write in a set voice, at a fifth of Opus's price;
  - researcher and extraction: Claude Haiku 5.5 → GPT-6 Luna. They read a lot of page text and make many calls, so the cheapest capable model fits ($0.10 per million input tokens), and the quote checks catch its mistakes. The researcher falls back across providers, not to another Claude model, because Claude's thinking blocks are tied to the model that wrote them;
  - judge: GPT-6.2, so the judge doesn't grade its own model family, with Opus only if GPT is unavailable.
  The project started on OpenRouter only; it moved to Anthropic's API when the OpenRouter credit ran out mid-eval (D25), which also removed a single point of failure.
- **Failure handling.** Every model step has a fallback that degrades the answer instead of ending it: planner → the form taken literally; researcher → everything it would have checked stays unverified; checker → ranking by code; composer → a plain template in the same voice. A whole run has a 90-second budget, and the researcher stops early enough to leave room for the last two steps.
- **Voice.** One spec ([VOICE.md](VOICE.md)) feeds every model's prompt and a code check (banned hype words, no emoji or exclamation marks, length limits). The composer repairs once if the check fails, so the voice holds whichever model serves the call.
- **Trace.** Every step, tool call and model call is a span (model requested and served, tokens, cost, latency, fallback reason, input and output), streamed to the screen as it happens and stored in Postgres.

## Evals

- **25 cases** in six groups ([evals/cases](../evals/cases)): happy paths, dietary combinations, thin areas and holidays (including the brief's own example), impossible requests, seeded traps (a closed restaurant, stale hours, prompt injection in scraped text and in the notes field), and edge times and budgets. Dates are relative ("next christmas"), so cases don't go stale.
- **Pass was defined before the first run** ([evals/CHECKS.md](../evals/CHECKS.md)): 16 code checks on structure and hard rules, per-case expectations (did the web step run, is "no good match" right, must each pick verify or flag halal, is a holiday's hours source about the holiday), and 5 binary judge criteria. Every later change to a check is logged there with its reason; one loosens a check, and it says why.
- **Graders**:
  - code first: cheap, deterministic, run on every case;
  - then an LLM judge from a different model family, giving pass/fail with a one-line reason rather than a score;
  - human labels to check the judge (`eval:label-sheet` hides the judge's verdicts; `eval:agreement` reports agreement, kappa and every disagreement).
- **Reproducible**: web results are recorded on the first run and replayed afterwards, so a rerun sees the same web and only the agents vary.

<!-- RESULTS -->

## Resources

<!-- The brief asks which of its optional resources were used and which helped. That is the candidate's own answer; the design reflects ideas from "Building effective agents" (a fixed workflow, one agent loop) and Hamel Husain's work on evals (read traces, binary judge criteria, check the judge against human labels). -->
