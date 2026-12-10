# Decisions log

Each entry: what we decided, why, what we rejected, and what would make us change our mind.
Entries marked **Changed** record where the data overturned an earlier decision.

---

## D1. Depth over breadth for the knowledge base
- **Decision:** 3 neighborhoods covered in depth (menus, dietary evidence, hours from the restaurant's own site); the rest of SF gets basic OpenStreetMap fields only.
- **Why:** With under 24 hours, deep data on a few areas beats thin data everywhere. The thin areas are useful too: they force the live-web fallback, which the brief's own test case needs.
- **Rejected:** Thin citywide coverage only (can't answer dietary questions honestly); deep citywide (not possible in the time).
- **Revisit if:** evals show most failures come from basic-tier areas that real users would ask about.

## D2. A fixed workflow with one real agent loop
- **Decision:** Code runs intake → planner → retriever → fallback rule → web researcher → checker → composer in a set order. Only the web researcher chooses its own tool calls.
- **Why:** The steps are known in advance. A fixed order is easier to trace, test and recover from when one step fails. (Anthropic, *Building effective agents*.)
- **Rejected:** One autonomous agent with every tool (harder to test, failure modes multiply); a framework-managed agent graph.
- **Revisit if:** traces show the fixed order wastes calls or misses a recovery path.

## D3. Every fact carries its source
- **Decision:** Field-level `Fact` rows with quote, source URL, retrieval time and TTL. Picks may only use facts the checker has seen; anything else is shown as "couldn't verify".
- **Why:** The brief asks the agent to say plainly when it can't verify something. That's only enforceable if every claim can be traced to a source.

## D4. No agent framework
- **Decision:** A thin LLM client of our own (the `openai` npm SDK pointed at OpenRouter) handles fallbacks, schema validation and tracing.
- **Why:** The trace is part of the product. Owning the client means every model and tool call is recorded the same way, with model requested vs model served.
- **Rejected:** LangChain/LangGraph, Vercel AI SDK agents: they hide parts of the trace and add surface we'd have to learn under time pressure.

## D5. Evals written before agents
- **Decision:** Test cases and pass definitions are committed before the first agent run.
- **Why:** The brief asks for pass to be defined before the run, not after. Writing them first also tells us what to build.

## D6. Stack versions pinned to what we can debug fast
- **Decision:** npm workspaces (not pnpm), NestJS 11 (not 12), Prisma 6.19 (not 7/8), Next.js 16, zod 4.
- **Why:** pnpm wasn't installed and the build shouldn't depend on global installs. On npm, Prisma's `latest` tag is an 8.0 release candidate and Prisma 7 changed how the client is generated; NestJS 12 is a new major. Under a 24-hour clock, known behavior beats new features.
- **Revisit if:** a needed feature exists only in the newer major.

## D7. Data sources and terms of use
- **Decision:** OpenStreetMap (ODbL, bulk use allowed with attribution) for the citywide list; each restaurant's own website for deep fields (robots.txt respected, 1 request/sec per domain, honest User-Agent); live web search at query time with citations. Google Places and Yelp content is **not** stored, because their terms restrict storing it.
- **Inclusion rule:** a restaurant needs a website and a phone number (the brief's minimum) to enter the KB.

## D8. "Caller" means outbound web calls, not phone calls
- **Decision:** The brief lists "a caller" among example agents. We read it as the agent that makes live outbound calls (web search and page fetches). We do not phone restaurants: intrusive, costly, and unverifiable in an eval. Instead the user gets the phone number and what to ask.

## D9. Not storing ratings or reviews
- **Why:** Licensed data, changes constantly, and adds little for dietary or group fit. Style tags come from the restaurant's own site instead.

## D10. Embeddings deferred
- **Decision:** Retrieval is SQL filters for hard constraints plus Postgres full-text search for soft preferences.
- **Why:** Inputs come from a preset form, so they are already structured; semantic search over free text has little to add.
- **Revisit if:** the retrieval eval shows relevant restaurants missed because of wording. OpenRouter offers an embeddings endpoint, so adding pgvector later is cheap.

## D11. Tavily for web search, not OpenRouter's built-in web plugin
- **Decision:** Web search is an explicit tool backed by Tavily.
- **Why:** Each search is then a separate, visible tool call in the trace; results can be cached in Redis and replayed for evals; and search works the same whichever model is running. OpenRouter's plugin runs the search inside the model call, which is harder to trace and replay.
- **Fallback:** OpenRouter's web plugin if Tavily is down.

## D12. Holiday hours are always checked live
- **Why:** Weekly hours never cover holidays, so a KB answer for a holiday is a guess.
- **Update (D21):** the KB can now hold a restaurant's own holiday statement ("Closed Christmas Day"). The fallback rule still goes to the web on every holiday, because sites often still show last year's notice; the KB statement is one more source, not a reason to skip the check.

## D13. Deploy timing — **Changed**
- **Original decision:** deploy a hello-world in hour 0, because Docker builds, environment variables, database connections and SSE streaming through a proxy are cheaper to fix while the app is tiny.
- **Changed to:** build first, deploy later. Both Dockerfiles exist and the API runs against Postgres and Redis locally, so the remaining risk is Railway-specific configuration. Deploying later also avoids building images on a nearly full disk.
- **Risk we accept:** Railway problems (build args, private networking, SSE buffering) surface later. Mitigation: deploy as soon as the first end-to-end run works, not at the end.

## D14. Deep neighborhoods: Mission, Tenderloin, Hayes Valley
- **Data (OSM snapshot 2026-12-09, after the inclusion rule):** 782 restaurants in 35 neighborhoods. Mission 92 (40 cuisines, most vegan tags), Financial District 89, Tenderloin 54 (most halal or likely-halal places), Hayes Valley 43.
- **Why these three:** variety of cuisines and price levels, halal coverage for the halal + gluten-free test, and sit-down places suited to groups. 189 restaurants is about what can be crawled and extracted in the time.
- **Rejected:** Financial District: large, but mostly weekday lunch spots, which fit group dinners poorly.
- **Thin test areas (stay BASIC):** Sunset/Parkside (27) and Bayview Hunters Point (4).
- **Finding:** OSM rarely records dietary information (1 gluten-free tag in the Mission, few halal tags anywhere). That confirms the deep tier has to read restaurant websites.

## D15. What the OSM loader keeps
- `amenity=restaurant` plus independent `amenity=fast_food` (taquerias, delis). Dropped: cafes (mostly coffee shops) and branded fast-food chains, which a group planning a meal out rarely wants.
- 2,449 of 3,231 places were dropped, mostly for lacking a phone or website; counts by reason are in `data/raw/osm-ingest-report.json` and the KB sample.

## D16. Sites that block us, and dead sites
- **Crawl result (189 deep-tier sites):** 138 reached (390 pages); 27 returned HTTP 403 (bot protection), 14 failed at the network level (dead domain or broken TLS), 9 returned 404, 1 disallowed us in robots.txt. 15 reached sites had almost no text (pages built by JavaScript).
- **Decision:** We don't disguise the crawler or evade bot protection. A blocked site keeps its OSM fields, gets `websiteStatus = "blocked"`, and the agent checks the live web for anything it needs about that restaurant. A dead site (`"unreachable"`) is a staleness signal: the restaurant may have closed, so the agent must verify it is still open before recommending it.
- **Rejected:** a headless browser for JavaScript-rendered sites: slower, heavier, and in the time available it would help ~15 restaurants.

## D17. Every extracted fact must quote the page
- **Decision:** The extraction model returns a verbatim quote and page URL for every fact. Code checks the quote appears on that page (ignoring case and whitespace) and drops the fact if it doesn't. Hours must also parse as valid opening_hours syntax, and prices must be plausible.
- **Why:** Invented facts in the KB would be repeated confidently by every later step. Dropped facts are counted in `data/raw/extract-report.json`, which measures how often the extractor would have invented something.

## D18. Fallback models cross providers
- **Decision:** Sonnet 5.5 → `openai/gpt-6.2-sol` → `google/gemini-4-hydrogen` for planner, checker and composer; Haiku 5.5 → `openai/gpt-6-luna` → `google/gemini-3.5-flash-lite` for researcher and extraction. Judge: `openai/gpt-6.2-sol`, deliberately not Claude.
- **Why:** Similar price and capability tier at each step, and one provider's outage doesn't take a step down. Chosen from OpenRouter's live model list (2026-12-09), filtered to models supporting both tools and structured outputs.

## D19. Budget and allergens are never checked on the web
- **Decision:** The fallback rule only sends hours, dietary needs and group size to the web. Budget is judged from KB prices alone; allergens are never marked verified by anyone.
- **Why:** Allergen safety depends on the kitchen on the day (cross-contact, substitutions). Only the restaurant can confirm it, so every allergy produces an "unverified" check and a "tell them when you book" caveat, whatever any page says. Budget is a preference with a soft edge: a review saying "affordable" is weaker evidence than no evidence, and spending web calls on it would starve the checks that matter.

## D20. An extracted quote has to show the value, not just exist
- **Problem found in the first 5-restaurant extraction trial:** every fact passed the D17 quote check, yet several were wrong. A $26–62 price range was "supported" by the quote "STEAK FRITES"; a sesame allergen by "please tell your server about allergies"; hours by a last-seating note.
- **Decision:** For each field, code also checks the quote shows the value: every time in the hours appears in the quotes (12- or 24-hour form), each price appears as a number, a party size appears in the reservation quote, an allergen or diet is named. Hours, price and reservations may quote several lines (up to 7 for a week of hours). A price whose min or max isn't shown keeps only the part that is.
- **Result (189 deep-tier sites, 128 model calls, $0.19 per full run):** 676 facts kept; 8 rejected because the quote wasn't on the page, 31 because the quote didn't show the value (after the branch rule in D24, which makes the extractor drop facts it can't tie to the branch). The rejections include real model errors (a Friday read as 4–11pm when the site says 5–11:30pm; "vegetable add $2" offered as proof of vegetarian options; holiday pricing read as a closure). A first version of the check was too strict (3-line cap on hours quotes, "Jan 1" not read as a holiday, "(VG)" not read as vegan); those false rejections were fixed and the affected sites re-extracted.
- **Known gap:** the hours check confirms every time appears in the quotes, not which days they belong to (a quote of "11:00AM - 8:30PM … 11:00AM - 9:00PM" can back a day mapping it doesn't show). Checking days too would need parsing each site's day formats; the checker model reads the quote and lowers the status when the days aren't shown, which it did in the evals.
- **Known gap:** sites that list closures under a heading ("Closed on: Christmas Day, New Year's Day") give quotes that don't themselves say "closed", so those closures are dropped. The web step still checks holidays live.

## D21. A restaurant's own holiday hours are kept as dated rules
- **Decision:** The extractor reports holiday hours or closures for a fixed set of days (Christmas Eve, Christmas Day, New Year's Eve and Day, Thanksgiving, July 4, "all public holidays") as `hours.special` facts, e.g. `{day: "christmas_day", hours: "off"}`, each with its quote. On those dates the hours check uses them before the weekly hours.
- **Why:** The brief's own example is Christmas Day. In the trial, 4505 Burgers said "Closed Christmas Day" on its site, and the KB was throwing that away.

## D22. Budget is "met" only when every main fits
- **Decision:** Mains all within the per-person budget: met. Only the cheapest ones fit: likely, with a note. Cheapest main over budget: not met.
- **Why:** The first version passed a restaurant when its cheapest main fit, so a steakhouse with a $14 egg soufflé and $98 wagyu passed a $20-a-head budget.

## D24. Each KB entry is one branch
- **Problem (found by the eval judge reading evidence URLs):** Beretta's Divisadero entry carried hours and prices from the Valencia branch's page on the same site.
- **Decision:** The extractor is given the branch's address and must drop any fact it can't tie to that branch. The extraction reuse key includes the prompt and the address, so changing either re-extracts.

## D25. Claude on Anthropic's API directly; OpenRouter only for other providers (changes D18)
- **Changed because:** OpenRouter credit ran out during the eval runs, and Anthropic credit was available. It also removes the known risk that OpenRouter was a single point of failure for every call.
- **How:** one router (`src/llm/client.ts`) in front of two clients. Claude IDs (`claude-sonnet-5-5`) go to Anthropic's API; `provider/model` slugs go to OpenRouter. Each step's chain is walked until a model answers, and the trace span records the chain, the model that served, and every failed attempt.
- **Chains:** planner, checker, composer: Sonnet 5.5 → Opus 5.5 → GPT-6.2 → Gemini 4. Researcher: Haiku 5.5 → GPT-6 Luna → Gemini 3.5 Flash Lite; it falls back across providers, not to another Claude model, because Claude's thinking blocks are tied to the model that wrote them and a mid-loop switch would be rejected. Extraction: Haiku → Sonnet → GPT-6 Luna. Judge: GPT-6.2 first so it doesn't grade its own model family, Opus 5.5 only if GPT is unavailable; each run's summary records which model judged.
- **Claude 5.5 specifics:** structured output through `output_config.format` (JSON schema) plus our zod check; effort through `output_config.effort`; no temperature, no forced `tool_choice`; the researcher's assistant turns are sent back with Claude's content blocks unchanged. Cost is computed from Anthropic's published per-token prices, since the API returns tokens, not cost.

## D26. Runs are compared under one judge
- **Decision:** When two runs are compared, every verdict in both comes from the same judge model. `eval:rejudge` re-judges saved answers with one pinned model (`MODEL_ROUTE_JUDGE`); a failed judge call is "not judged", never a fail.
- **Why:** The post-deploy run was judged mostly by Opus after the GPT judge ran out of credit. Re-judging the final run's answers showed GPT and Opus agree on only 76% of verdicts, and on about half of the subjective ones: GPT passes 19/50 of those answers, Opus 30/50. A judge swap would have looked like an improvement.
- **Trade-off:** Opus is the agent's own model family and may be lenient to it; that's acceptable for a before/after comparison (lenient to both), not for quoting absolute quality. Human labels decide which judge to trust.

## D23. Baseline first, then fixes
- **Decision:** The first end-to-end run (the brief's Christmas case) exposed two agent problems. They were written down and left alone until the full baseline had run on unchanged agents, so the before/after comparison in `evals/FAILURES.md` measures the fixes rather than a moving target.

---

## Known risks
- **One Anthropic key carries the agents.** If Anthropic is down or out of credit, every step falls back to OpenRouter (D25), which only works while that account has credit too.
- **Claude 5.x rejects `temperature`,** so runs aren't deterministic. Evals record web results for replay and run the final pass twice to flag flaky cases.
