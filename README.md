# SF Restaurant Planner

A group answers a few preset questions (neighborhood, group size, cuisines, dietary needs and allergies, budget, style, date and time). A multi-agent system searches a self-built knowledge base of San Francisco restaurants first, checks the live web to fill gaps, and recommends where to eat. The screen shows the agent's trace next to its picks.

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
```
Web results are recorded to `evals/cassettes/web` on the first run and replayed afterwards (`--cassette=auto|record|replay|off`), so reruns see the same web. Model calls are always live.

## Deploy (Railway)
Four services in one project: `api` and `web` (built from their Dockerfiles with the repo root as context), plus Postgres and Redis.

| Service | Variables |
|---|---|
| api | `RAILWAY_DOCKERFILE_PATH=apps/api/Dockerfile`, `DATABASE_URL`, `REDIS_URL`, `WEB_ORIGIN`, `ANTHROPIC_API_KEY`, `TAVILY_API_KEY`, optional `OPENROUTER_API_KEY` (GPT/Gemini fallbacks) |
| web | `RAILWAY_DOCKERFILE_PATH=apps/web/Dockerfile`, `NEXT_PUBLIC_API_URL` |
