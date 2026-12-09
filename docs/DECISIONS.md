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

## D13. Deploy a hello-world in hour 0
- **Why:** Docker builds, environment variables, database connections and SSE streaming through a proxy are much cheaper to fix while the app is tiny.

---

## Known risks
- **OpenRouter is a single point of failure.** If it is down, every model call fails. A direct provider key as a second path would fix this; out of scope for 24 hours.
- **Claude 5.x rejects `temperature`,** so runs aren't deterministic. Evals record web results for replay and run the final pass twice to flag flaky cases.
