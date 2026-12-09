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

## Deploy (Railway)
Four services in one project: `api` and `web` (built from their Dockerfiles with the repo root as context), plus Postgres and Redis.

| Service | Variables |
|---|---|
| api | `RAILWAY_DOCKERFILE_PATH=apps/api/Dockerfile`, `DATABASE_URL`, `REDIS_URL`, `WEB_ORIGIN`, `OPENROUTER_API_KEY`, `TAVILY_API_KEY` |
| web | `RAILWAY_DOCKERFILE_PATH=apps/web/Dockerfile`, `NEXT_PUBLIC_API_URL` |
