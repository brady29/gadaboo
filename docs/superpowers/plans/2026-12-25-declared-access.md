# Declared access Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every API route declares who may call it, the app enforces the common cases before the handler runs, and a test fails on a route that declares nothing.

**Architecture:** `access` is a field of the route config, beside `demoMessage` and `needsAccount`. The app's `preHandler` hook runs the declared guard and keeps the result on the request. An `onRoute` hook records every route, and one test sends each guarded route a refusal without knowing what it does.

**Tech Stack:** Fastify hooks and route config, vitest.

**Spec:** `docs/superpowers/specs/2026-12-25-deeper-modules-design.md`, part 3. Run after the Route edits plan.

## Global Constraints

- No route changes who may call it. Refusals come in this order: 401, then the demo and guest blocks, then 404 for a stranger, then 403 for too low a role, then whatever the handler checks.
- About 14 guarded handlers check something before their guard today. For a declared route the guard now answers first, so some answers change, each for someone refused either way. Where the handler validated the body or the query first, a stranger gets 404 and a Member with too low a role gets 403, where both got 400. That covers a bad body, an id too long for the schema, and a bad city code on `GET /cities/:code/areas`. A missing id is reported before any other bad field. Where a feature is off (`chat.ts`, `booking-checkout.ts`, `seed.ts`), someone below the route's role gets 403, not the feature's 404. Nothing else changes, and tests pin each kind.
- A stranger gets 404, never 403, so ids can't be probed.
- A second check inside a handler (the Idea is in the same Trip as the Stop) stays where it is.
- `ctx.guards` stays for those second checks and for services.
- `pnpm test:integration` passes on FalkorDB and Neo4j after every task, with no existing test edited.

## Review Focus

- The guarded id is in the query or the body, not `params.id` (`GET /cities/:code/areas?tripId=`, `POST /activities`). Test in Task 1.
- The id is missing or not a string where `from` points: `badRequest("Invalid request", { formErrors: [], fieldErrors: { <name>: ["Required"] } })`, the shape `ctx.parse` gives now. Never a 500 or a pass. Test in Task 1.
- A route guarded on two ids (`GET /compare?a=&b=`): declare the first with `from`, and the handler keeps the guard on the second. Test in Task 2.
- `HEAD` on a guarded `GET` route is refused the same way. Test in Task 1.
- A Member action's in-process request goes through the same hook. `test/members.test.ts` passes unchanged in every task.
- A route moved to `own` whose refusal no test covers. Tasks 2 to 4 write the missing test before listing it.

---

### Task 1: The declaration, the hook and the test

**Files:**
- Create: `apps/api/src/access.ts`, `apps/api/test/access.test.ts`
- Modify: `apps/api/src/app.ts`, `apps/api/src/routes/explorer.ts` and `apps/api/src/routes/activities.ts` (three routes, as the first users)

**Produces:**

```ts
// access.ts
export const RESOURCES = ["trip", "route", "stop", "activity", "leg", "area", "hotel"] as const;
export type Resource = (typeof RESOURCES)[number];
/** Where the guarded id is read. Default "params.id". */
export type From = `params.${string}` | `query.${string}` | `body.${string}`;
export type Access =
  | "public" // no sign-in: webhooks and token links prove themselves
  | "user" // signed in: the caller's own things, or public look-ups
  | ({ [R in Resource]: { [K in R]: Role } }[Resource] & { from?: From })
  | { own: string }; // the handler or its service checks by its own rule, named here
export interface Granted { tripId: string; routeId?: string; stopId?: string | null; role: Role }
export interface RouteEntry { method: string; url: string; access: Access | undefined }
/** Runs what `access` declares for this request. The guard's answer, or null for public, user and own. */
export function checkAccess(access: Access, req: FastifyRequest, guards: Guards, user: (req: FastifyRequest) => AuthUser): Promise<Granted | null>;
```

In `app.ts`: `FastifyContextConfig.access?: Access`, `FastifyRequest.granted?: Granted`, `FastifyInstance.routeTable: RouteEntry[]` (filled by an `onRoute` hook added before any route, one entry per method, `HEAD` and `OPTIONS` left out), and `AppContext.granted(req: FastifyRequest): Granted`, which throws `new Error("This route declares no guarded access")` when the route has none. `checkAccess` runs at the end of the existing auth `preHandler`, after the demo and guest blocks, for routes that declare `access`. A route with none behaves as it does today until Task 5.

- [ ] **Step 1: Write the failing tests** in `access.test.ts` (harness, with an owner, an editor, a viewer and a stranger as in `test/members.test.ts`).

```ts
/** Routes still to declare: what the first run reports once Step 4's three are declared (about 198). Each later task lowers it. Task 5 deletes it. */
const NOT_YET = 198;
/** Routes that check by their own rule, and the test file that proves each refuses. */
const OWN: Record<string, string> = {};

it("no more than NOT_YET routes are undeclared", () =>
  expect(h.app.routeTable.filter((r) => !r.access).length).toBeLessThanOrEqual(NOT_YET));
it("the routes that check by their own rule are the ones listed, each with its test", () => {
  const own = h.app.routeTable.filter((r) => typeof r.access === "object" && "own" in r.access).map((r) => `${r.method} ${r.url}`);
  expect(own.sort()).toEqual(Object.keys(OWN).sort());
  for (const file of Object.values(OWN)) expect(existsSync(resolve(import.meta.dirname, file))).toBe(true);
});
it("every guarded route refuses no token, a stranger, and too low a role", async () => {
  const wrong: string[] = [];
  for (const r of guardedRoutes()) {
    // send(r, who) puts ids[resource] where `from` says, "x" in every other path parameter, and {} as the body
    if ((await send(r, null)).status !== 401) wrong.push(`${r.method} ${r.url}: no token`);
    if ((await send(r, stranger)).status !== 404) wrong.push(`${r.method} ${r.url}: stranger`);
    const below = roleBelow(r); // viewer for editor routes, editor for owner routes, none for viewer routes
    if (below && (await send(r, below)).status !== 403) wrong.push(`${r.method} ${r.url}: ${below.name}`);
  }
  expect(wrong).toEqual([]);
});
it("every signed-in route refuses no token", async () => { /* access "user" or own: 401 */ });
it("reads the id from the query and from the body", async () => {
  expect((await stranger.api.get(`/cities/TYO/areas?tripId=${TRIP}`)).status).toBe(404);
  expect((await stranger.api.post("/activities", { tripId: TRIP, cityCode: "TYO", title: "Tea" })).status).toBe(404);
});
it("a missing id where `from` points is a bad request that names the field", async () => {
  const res = await owner.api.get("/cities/TYO/areas");
  expect([res.status, res.body.error.details.fieldErrors]).toEqual([400, { tripId: ["Required"] }]);
});
it("a stranger who sends a bad body is told not found", async () => {
  expect((await stranger.api.post("/activities", { tripId: TRIP })).status).toBe(404);
  expect((await owner.api.post("/activities", { tripId: TRIP })).status).toBe(400);
});
it("HEAD is refused like GET", async () => {
  expect((await h.app.inject({ method: "HEAD", url: `/trips/${TRIP}`, headers: { authorization: `Bearer ${stranger.token}` } })).statusCode).toBe(404);
});
```

`ids` holds one real id per resource from the seeded Trip `asia-2027`. Make an Area, a hotel or a Leg as the owner in `beforeAll` if the seed has none.

- [ ] **Step 2:** Run `pnpm --filter @gadaboo/api exec vitest run test/access.test.ts`. Expected: FAIL, `routeTable` is undefined.
- [ ] **Step 3:** Implement `access.ts`, the two hooks and `ctx.granted`.
- [ ] **Step 4:** Declare three routes, one for each place an id can be: `GET /trips/:id/graph` as `{ trip: "viewer" }`, `GET /cities/:code/areas` as `{ trip: "viewer", from: "query.tripId" }`, `POST /activities` as `{ trip: "editor", from: "body.tripId" }`. Each handler drops its guard call and reads `ctx.granted(req)`.
- [ ] **Step 5:** Run the file, then `pnpm lint && pnpm typecheck && pnpm test:integration` on both databases. Expected: PASS. Commit.

### Tasks 2 to 4: Declare every route

The same steps for each group of files in `apps/api/src/routes/`:

| Task | Files | Routes, about |
|---|---|---|
| 2: Trips, Routes and Ideas | `trips`, `routes`, `activities`, `explorer`, `stay`, `map`, `travel`, `meta` | 75 |
| 3: Ways in | `auth`, `inbox`, `instagram`, `telegram`, `chat`, `assistant`, `changesets`, `mcp`, `seed`, `camera`, `live`, `shares`, `files` | 60 |
| 4: The rest | `expenses`, `bookings`, `booking-checkout`, `flights`, `watches`, `reminders`, `notify`, `calendar`, `todos`, `guides`, `media`, `climate`, `search`, `recommend`, `nearby`, `taste`, `data`, `go` | 66 |

How each handler is declared:

- It never calls `ctx.user`: `"public"`.
- It calls `ctx.user` and touches only the caller's own things or look-ups anyone signed in may read: `"user"`.
- Its first check on the id is a `guards.<resource>(user, id, role)` call, whether or not a body parse or a feature switch comes before it: `{ <resource>: role }`, with `from` when the id isn't `params.id`. Delete the call and read `ctx.granted(req)`. The feature switch and the parse stay in the handler.
- It guards two ids (`GET /compare`): declare the first, keep the guard on the second.
- The check is in a helper or a service (`guardTodo`, `repos.todos.get`, the Inbox, a change set's undo, a chat message's author, an admin list): `{ own: "<the thing>" }`, and add the route to `OWN` with the test file that proves a stranger is refused. If no test does, write that test first, in the feature's own test file.
- The 14 Route write endpoints: `{ own: "route write" }`, with `route-edits.test.ts`.

- [ ] **Step 1:** Lower `NOT_YET` by the number of routes in the group's files (0 after Task 4) and add the group's `own` routes to `OWN`. Run `access.test.ts`. Expected: FAIL on both.
- [ ] **Step 2:** Declare each handler in the group as above. Merge with an existing `config` (`demoMessage`, `needsAccount`).
- [ ] **Step 3:** Run `access.test.ts`. Expected: PASS, with the generic refusals now covering the group's guarded routes.
- [ ] **Step 4:** Run `pnpm lint && pnpm typecheck && pnpm test:integration` on both databases. Expected: PASS with no other test edited, bar a test that expected one of the two answers Global Constraints says change. Name any such test in the pull request. A route that turns out to have had no check, or the wrong role, is a finding: fix it in its own commit with a test, and say so in the pull request.
- [ ] **Step 5:** Commit.

### Task 5: Fail closed

**Files:**
- Modify: `apps/api/src/app.ts`, `apps/api/test/access.test.ts`, `CLAUDE.md`, `.claude/agents/cypher-reviewer.md`, `README.md`

- [ ] **Step 1: Failing test:**

```ts
it("a route that declares nothing can't be registered", async () => {
  await expect(buildWith((app) => app.get("/undeclared", async () => "x"))).rejects.toThrow("GET /undeclared declares no access");
});
```

`buildWith` is `startInstance` with one more route added through a new `BuildOptions.extraRoutes?: (app: FastifyInstance) => void`, for tests only.

- [ ] **Step 2:** Run. Expected: FAIL, the app builds.
- [ ] **Step 3:** The `onRoute` hook throws `new Error(`${method} ${url} declares no access`)` for a route with none. Replace the `NOT_YET` test with `expect(h.app.routeTable.every((r) => r.access)).toBe(true)`.
- [ ] **Step 4:** Rewrite the access rule in `CLAUDE.md`: every route declares `access`, the app runs the guard, and `test/access.test.ts` lists the routes that check by their own rule. Update point 3 of `.claude/agents/cypher-reviewer.md` to trace a query to its route's `access`. Add the same two sentences to the API section of `README.md`.
- [ ] **Step 5:** Run every check on both databases. Commit.
