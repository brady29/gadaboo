# Settings check Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A test fails when a setting is added without documenting it and deciding how production gets it.

**Architecture:** One unit test reads `apps/api/src/config.ts` (through an exported list of names), `.env.example` and `.github/workflows/deploy.yml` and compares them. The settings deploy doesn't pass are then sorted once: passed through, or listed in the test with a reason.

**Tech Stack:** zod, vitest, GitHub Actions, gcloud.

**Spec:** `docs/superpowers/specs/2026-12-25-deeper-modules-design.md`, part 1.

## Global Constraints

- No setting changes its default or its meaning.
- A setting passed by deploy is unset until its repository variable or secret is set: deploy sends `""`, and that must load as the setting's default. The exception is a setting whose default is a local development address (`WEB_ORIGIN`, `PUBLIC_WEB_URL`): production can't run without it, an empty value stays empty, and it is listed in `ALWAYS_SET`.
- Secrets reach the API through Secret Manager, the way `TURNSTILE_SECRET` does (a repository variable names the secret, and it is added to `SECRETS` only when that variable is set). Never through `--set-env-vars`.
- `README.md`, `.env.example` and `docs/operations.md` change in the same commit as the behaviour.

## Review Focus

- A repository variable that isn't set arrives as `""`. A bare `z.enum` or `z.string().url()` refuses it and the API won't start. A bare `z.coerce.number()` reads it as 0, which is worse: `INBOX_UNVERIFIED_DAILY_LIMIT` would drop every email and `DB_QUERY_TIMEOUT_MS` would time out every query. Test in Task 1.
- A reason left in the list for a setting that is now passed, or was deleted. Test in Task 1.
- A name that only appears in a comment in `deploy.yml` (the header lists many) must not count as passed. Test in Task 1.
- A setting passed to the API but read only by a job (`scripts/setup-ops-jobs.sh`). Task 2 says which.
- One half of a pair passed without the other (`VAPID_*`, `TURNSTILE_*`, `OPENVERSE_CLIENT_*`): `loadConfig` refuses some pairs. Task 2 passes pairs together.

---

### Task 1: The test

**Files:**
- Modify: `apps/api/src/config.ts`, `.env.example`
- Test: `apps/api/test/settings-unit.test.ts`

**Produces:** `export const SETTING_NAMES: readonly string[]` in `config.ts` (the keys of `envSchema`). In the test file: `DEFAULT_IN_PRODUCTION: Record<string, string>` (setting → why deploy needn't pass it) and `READ_ELSEWHERE: Record<string, string>` (a name in `.env.example` the API doesn't read → who does).

How the files are read, so two people write the same test:
- `.env.example` names: every line matching `^#? ?([A-Z][A-Z0-9_]+)=`.
- Passed by deploy: the name is followed by `=` on a line that is not a YAML comment (`^\s*#`), in the `api` job of `deploy.yml`.
- `ALWAYS_SET` in the test lists the names deploy gives a fixed value, a secret that always exists, or a variable production can't run without (`NODE_ENV`, `APP_JWT_SECRET`, `FALKORDB_URL`, `SENTRY_RELEASE`, `DB_AUTO_MIGRATE`, `DB_AUTO_SEED`, `WEB_ORIGIN`, `PUBLIC_WEB_URL`). The empty-value test skips them.

- [ ] **Step 1: Write the failing tests**

```ts
it("documents every setting in .env.example", () => expect(SETTING_NAMES.filter((n) => !envNames.has(n))).toEqual([]));
it(".env.example names only settings, or names something else reads", () =>
  expect([...envNames].filter((n) => !SETTING_NAMES.includes(n) && !(n in READ_ELSEWHERE))).toEqual([]));
it("passes every setting to production, or says why the default is right", () =>
  expect(SETTING_NAMES.filter((n) => !passed.has(n) && !(n in DEFAULT_IN_PRODUCTION))).toEqual([]));
it("gives no reason for a setting that is passed or gone", () =>
  expect(Object.keys(DEFAULT_IN_PRODUCTION).filter((n) => passed.has(n) || !SETTING_NAMES.includes(n))).toEqual([]));
const base = { APP_JWT_SECRET: "x".repeat(32) };
it.each([...passed].filter((n) => !ALWAYS_SET.includes(n)))("%s passed empty loads as its default", (name) =>
  expect(loadConfig({ ...base, [name]: "" })[name as keyof Config]).toEqual(loadConfig(base)[name as keyof Config]));
it("a name in a deploy.yml comment is not passed", () => expect(passedIn("# CHAT=on\n")).toEqual(new Set()));
```

- [ ] **Step 2: Run them and see them fail**

Run: `pnpm --filter @gadaboo/api exec vitest run test/settings-unit.test.ts`
Expected: FAIL. The first lists 8 names (`INSTAGRAM_WEBHOOK_WAIT_MS`, `INSTAGRAM_API_BASE`, `AGENT_DIRECT_CHANGES`, `HOTEL_PRICES_PROVIDER`, `NEARBY_WEATHER`, `PICKS`, `AFFILIATES_JSON`, `TURNSTILE_VERIFY_URL`). The third lists about 90.

- [ ] **Step 3: Export `SETTING_NAMES`, add the 8 to `.env.example`** (commented out, with the one-line comment `config.ts` gives each), and fill `READ_ELSEWHERE` with the 15 names the web, the OTLP exporter and the jobs read.

- [ ] **Step 4: Fix any passed setting that doesn't load `""` as its default** by wrapping its schema in the file's own `optional(...)` or `text(...)` helper, or the `z.preprocess((v) => (v === "" ? undefined : v), …)` the number settings use. The default stays the same.

- [ ] **Step 5: Run again.** Expected: only the third test fails, with the settings Task 2 sorts. Commit with that test marked `it.fails`, so CI stays green until Task 2.

### Task 2: Sort the settings deploy doesn't pass

**Files:**
- Modify: `.github/workflows/deploy.yml`, `docs/operations.md`, `apps/api/test/settings-unit.test.ts`

**Consumes:** `DEFAULT_IN_PRODUCTION` and the tests from Task 1.

The rule for each of the ~90:
- `docs/operations.md` tells the owner to set it on the API, or a feature can't be turned on or off in production without it: **pass it**. Known today: `AI_PROVIDER`, `ANTHROPIC_API_KEY` (secret), `CLAUDE_MODEL`, `AI_DAILY_BUDGET_USD`, `AGENT_DIRECT_CHANGES`, `VAPID_SUBJECT`, `FCM_SERVICE_ACCOUNT` (secret), `OPENVERSE_CLIENT_ID` with `OPENVERSE_CLIENT_SECRET` (secret), `OTEL_EXPORTER_OTLP_ENDPOINT`.
- Read only by a job, local development or tests, or a tuning number whose default is the production value: **give the reason** in `DEFAULT_IN_PRODUCTION` (`PORT: "Cloud Run sets it"`, `AUTH_DEV_LOGIN: "refused in production"`, `TELEGRAM_API_BASE: "tests only"`).
- Unsure: list it in the pull request for the owner, and give the reason "default until the owner decides" so the test passes.

- [ ] **Step 1:** Turn `it.fails` back into `it`. Run the test. Expected: FAIL with the ~90 names.
- [ ] **Step 2:** Add the passed settings to `--set-env-vars` as `NAME=${{ vars.NAME }}`, and the secrets to `SECRETS` behind a `NAME_SECRET_NAME` variable, pairs together. Add each to the header comment of `deploy.yml`.
- [ ] **Step 3:** Fill `DEFAULT_IN_PRODUCTION` for the rest.
- [ ] **Step 4:** Run the test. Expected: PASS, including "passed empty loads as its default" for every new name. Fix a new name's schema as in Task 1, Step 4.
- [ ] **Step 5:** Update `docs/operations.md`: each passed setting names its repository variable, and a line says a setting set by hand on Cloud Run is wiped by the next deploy. Add one line to `CLAUDE.md` under Rules: a new setting needs `.env.example` and either `deploy.yml` or a reason in `settings-unit.test.ts`.
- [ ] **Step 6:** Run `pnpm lint && pnpm typecheck`, then commit. The pull request lists what is now passed, and what is left on its default for the owner to confirm.
