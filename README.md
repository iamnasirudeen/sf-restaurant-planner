# SF Restaurant Planner

A group answers a few preset questions (neighborhood, group size, cuisines, dietary needs and allergies, budget, style, date and time). A multi-agent system searches a self-built knowledge base of San Francisco restaurants first, checks the live web to fill gaps, and recommends where to eat. The screen shows the agent's trace next to its picks.

- Code: https://github.com/iamnasirudeen/sf-restaurant-planner
- Live: https://web-production-719da0ec.up.railway.app (API health: https://api-production-de1ba462.up.railway.app/api/health). Architecture and decisions for reviewers: [docs/architecture.html](docs/architecture.html). Each plan costs real model calls, so the API allows 20 plans per hour per visitor.
- Plan: [docs/PLAN.md](docs/PLAN.md)
- Decisions and reasons: [docs/DECISIONS.md](docs/DECISIONS.md)

## Layout
```
apps/web          Next.js: form, picks, trace viewer
apps/api          NestJS: orchestrator, agents, tools, tracer, Prisma
packages/shared   zod schemas shared by web, api and evals
data/             ingestion scripts and the KB sample
evals/            test cases, graders, results
docs/             plan, decisions, voice, failures, final note
```

## Run locally
Needs Node 22+ and Docker.

```bash
npm install
npm run db:up                         # Postgres on :5433, Redis on :6380
cp apps/api/.env.example apps/api/.env  # then fill in the API keys
npm run db:migrate
npm run dev:api                       # http://localhost:4000/api/health
npm run dev:web                       # http://localhost:3000
```

## Build the knowledge base
```bash
npm run kb:osm        # OpenStreetMap -> restaurants with phone + website, placed in DataSF neighborhoods
npm run kb:crawl      # deep tier only: polite crawl of restaurant sites (robots.txt, 1 req/s per site)
npm run kb:extract    # deep tier only: facts with verbatim quotes; code drops any quote that doesn't show its value
npm run kb:sample     # writes data/sample/ (48 restaurants with every fact, plus whole-KB coverage stats)
```
What is kept and why: [data/sample/README.md](data/sample/README.md).

## Run the evals
Definitions of pass, written before the first run: [evals/CHECKS.md](evals/CHECKS.md). Cases: `evals/cases/*.yaml`.

```bash
npm run eval:validate                    # cases parse, dates resolve
npm run eval:rule                        # the fallback rule on every case, no model calls
npm run eval -- --label=mychange         # full run: pipeline + code checks + LLM judge -> evals/results/<stamp>-mychange/
npm run eval -- --cases=a,b --repeat=2   # selected cases, twice (flags flaky ones)
npm run eval:label-sheet -- --results=evals/results/<run>   # human labels, judge verdicts hidden
npm run eval:agreement -- --results=evals/results/<run>     # judge vs human: agreement, kappa, disagreements
npm run eval:regrade -- --results=evals/results/<run>       # re-apply today's code checks to saved answers, no model calls
MODEL_ROUTE_JUDGE=openai/gpt-6.2-sol npm run eval:rejudge -- --results=evals/results/<run> [--only-judged-by=claude-opus-5-5]
                                                            # re-judge saved answers with one pinned judge, to compare runs fairly
```
Web results are recorded to `evals/cassettes/web` on the first run and replayed afterwards (`--cassette=auto|record|replay|off`), so reruns see the same web. Model calls are always live.

## Deploy (Railway)
Four services in one project: `api` and `web` (built from their Dockerfiles with the repo root as context), plus Postgres and Redis.

| Service | Variables |
|---|---|
| api | `RAILWAY_DOCKERFILE_PATH=apps/api/Dockerfile`, `DATABASE_URL`, `REDIS_URL`, `WEB_ORIGIN`, `ANTHROPIC_API_KEY`, `TAVILY_API_KEY`, optional `OPENROUTER_API_KEY` (GPT/Gemini fallbacks) |
| web | `RAILWAY_DOCKERFILE_PATH=apps/web/Dockerfile`, `NEXT_PUBLIC_API_URL` |

`DATABASE_URL` and `REDIS_URL` reference the Postgres and Redis services (`${{Postgres.DATABASE_URL}}`, `${{Redis.REDIS_URL}}`); `WEB_ORIGIN` and `NEXT_PUBLIC_API_URL` reference each other's public domain. `NEXT_PUBLIC_API_URL` is baked in at build time, so set it before the first web build. The API applies migrations on start.

How it was deployed, from the repo root (`.railwayignore` keeps `.env` files and raw crawl data out of the upload):
```bash
railway init --name sf-restaurant-planner
railway add --database postgres && railway add --database redis
railway add --service api   # then the variables above
railway add --service web
railway domain --service api --port 4000 && railway domain --service web --port 3000
railway up --service api --detach && railway up --service web --detach
```
The KB is copied from local Postgres as data only (`pg_dump --data-only -t '"Restaurant"' -t '"Fact"' -Fc`, then `pg_restore --data-only --disable-triggers`) through a temporary TCP proxy on the Postgres service, deleted afterwards. Local run history (`Run`, `Span`) is not copied.
