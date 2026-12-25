# Gadaboo

A group trip planner on a graph database. `README.md` has the full tour; `GLOSSARY.md` has the words to use in code and UI; `docs/adr/` says why things are the way they are; `docs/operations.md` covers running it.

## Layout

- `apps/web`: Next.js. Read `apps/web/AGENTS.md` before writing code there.
- `apps/api`: Fastify API. Queries are `.cypher` files in `src/repositories/cypher/`.
- `apps/mobile`: Capacitor shell, outside the pnpm workspace; install it on its own.
- `packages/rules`, `packages/contracts`: shared trip rules, and the zod schemas both apps use.
- `pipelines`: Python data pipeline (uv, ruff, pytest).

## Checks

Run what covers your change; CI runs all of it.

| Changed | Run |
|---|---|
| Any TypeScript | `pnpm lint && pnpm typecheck && pnpm test` |
| `apps/api`, `db/`, `seed/` | `pnpm test:integration` (needs `pnpm db:up`) |
| Any `.cypher` or `db/schema` file | `pnpm test:integration` on FalkorDB, then again on Neo4j |
| Screens or user flows | `pnpm test:e2e` (needs `pnpm db:up`) |
| `pipelines/` | in `pipelines/`: `uv run ruff check . && uv run ruff format --check . && uv run pytest` |

For Neo4j: `docker compose --profile neo4j up -d neo4j`, then set `DB_DIALECT=neo4j` and the `NEO4J_*` variables (see `.env.example`).

`pnpm db:reset` wipes the graph the `.env` points at. Check that it is a local one first.

## Rules

- **Two databases.** Every query runs on FalkorDB and Neo4j. Change `db/schema/falkordb.cypher` and `db/schema/neo4j.cypher` together. Where the syntax has to differ, use `name.falkordb.cypher` and `name.neo4j.cypher`.
- **Lock before you check.** Neo4j reads without locks, so a query that checks a value and then writes must write to that node first. Copy the pattern in `cypher/expenses/update.cypher`.
- **Declare who may call a route.** Every route declares `access` in its route config, the app runs the declared guard before the handler, and a route that declares nothing can't be registered. A route that checks by its own rule declares `own` and is listed in `apps/api/test/access.test.ts` with the test that proves it. Most write queries match by id alone, so a missing or wrong declaration leaves the write unchecked. Route writes are still checked in `services/route-edits`.
- **AI features ask the Model** (`apps/api/src/ai`), never a provider's SDK directly (ADR 0001).
- **Pipeline goldens** in `pipelines/tests/fixtures/expected/` are generated, and the API, web and contracts tests read them. Use the `update-goldens` skill; don't edit them by hand.
- **`apps/web/next-env.d.ts`** is rewritten by the dev server. Restore it before committing.
- **A new setting** goes in `.env.example`, and in `.github/workflows/deploy.yml` or, with a reason, in `apps/api/test/settings-unit.test.ts`.
- **Keep the docs current.** When behaviour, commands or settings change, update `README.md`, `.env.example` or `docs/operations.md` in the same change.
