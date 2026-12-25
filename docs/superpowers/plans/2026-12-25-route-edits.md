# Route edits on the server Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One server module makes every Route write, for the HTTP routes and for Member actions alike.

**Architecture:** `RouteWrite` in contracts is a Route edit by id only. `routeEdits.apply` in the API checks and makes one. The 14 edit endpoints become adapters over it, Member actions call it directly, and the Assistant's ops map to it once.

**Tech Stack:** TypeScript, zod, Fastify, Cypher (FalkorDB and Neo4j), vitest.

**Spec:** `docs/superpowers/specs/2026-12-25-deeper-modules-design.md`, part 2.

## Global Constraints

- No endpoint changes its URL, body, answer or status code. The web and the mobile shell are not touched beyond `lib/route-save.ts`.
- No `.cypher` file and no schema file changes.
- Handler logic moves as it is. Every error keeps its status, code, message and details, and comes in the same order.
- `apply` checks in this order: demo account, role, validation, version, then the write, one live update, the view.
- All 14 kinds need the editor role. A structure write needs the Route's version. `plan` and `unplan` take none.
- A write is validated with its endpoint's own schema, so a refusal names the same fields as today. Member actions turn those details into the sentence the Assistant shows.
- `pnpm test:integration` passes on FalkorDB and on Neo4j after every task.
- Words follow `GLOSSARY.md`: Route edit, Route write, Preview, Member action.

## Review Focus

- Two Members add a Stop at the same version: one gets 409, and the other's `added` is its own Stop, never the first one's. Test in Task 2.
- A plan with a field left out keeps the stored value, and with `null` clears it, by HTTP and directly. Test in Task 5.
- The demo account through a Member action (the Assistant acting for it) is refused with 403 and nothing is written. Test in Task 2.
- A stale version on any structure kind answers 409 with `currentVersion`, by HTTP and directly. Test in Tasks 2 to 4.
- A write that fails part way through a multi-step Member action (restore a Stop) still removes the half-made Stop. `test/members.test.ts` covers it and must pass unchanged in Task 6.

---

### Task 1: `RouteWrite` in contracts

**Files:**
- Create: `packages/contracts/src/route-write.ts`, `packages/contracts/test/route-write.test.ts`
- Modify: `packages/contracts/src/index.ts`, `apps/web/src/lib/route-save.ts`, `apps/web/src/lib/route-save.test.ts`, `GLOSSARY.md`

**Produces:**

```ts
export type SavedEdit = Exclude<RouteEdit, { kind: "setStyle" }>;
export type RouteWrite =
  | { kind: "patchRoute"; routeId: string; body: Omit<PatchRouteBody, "version"> }
  | { kind: "addStop"; routeId: string; body: Omit<AddStopBody, "version"> }
  | { kind: "reorder"; routeId: string; stopIds: string[] }
  | { kind: "setNights"; routeId: string; nights: { stopId: string; nights: number }[] }
  | { kind: "patchStop"; stopId: string; body: Omit<PatchStopBody, "version"> }
  | { kind: "deleteStop"; stopId: string }
  | { kind: "addLeg"; stopId: string; body: Omit<CreateLegBody, "version"> }
  | { kind: "addHomeLeg"; routeId: string; body: Omit<CreateLegBody, "version"> }
  | { kind: "patchLeg"; legId: string; body: Omit<PatchLegBody, "version"> }
  | { kind: "deleteLeg"; legId: string }
  | { kind: "setStay"; stopId: string; hotelId: string; body: Omit<StayBody, "version"> }
  | { kind: "removeStay"; stopId: string; hotelId: string }
  | { kind: "plan"; stopId: string; activityId: string; body?: PlanBody }
  | { kind: "unplan"; stopId: string; activityId: string };
/**
 * Checks a write's body and version with its endpoint's own schema (`patchStopBody`, `versionQuery` for the deletes,
 * `planBody` with no version). The error is the one `ctx.parse` got from the request before.
 */
export function parseWrite(write: RouteWrite, version: unknown): { success: true; write: RouteWrite; version: number | undefined } | { success: false; error: z.ZodError };
export function toWrite(routeId: string, edit: SavedEdit): RouteWrite;
export interface EditRequest { method: "POST" | "PUT" | "PATCH" | "DELETE"; path: string; body?: unknown }
export function requestFor(version: number, write: RouteWrite): EditRequest;
```

- [ ] **Step 1: Write the failing tests** in `route-write.test.ts`

```ts
it("drops what only a Preview needs", () => {
  expect(toWrite("r1", { kind: "addStop", body: { cityCode: "OSA", nights: 2 }, city })).toEqual({ kind: "addStop", routeId: "r1", body: { cityCode: "OSA", nights: 2 } });
  expect(toWrite("r1", { kind: "addLeg", stopId: "s1", body: { mode: "flight", from: hubA, to: hubB } })).toEqual({
    kind: "addLeg", stopId: "s1", body: { mode: "flight", from: { kind: hubA.kind, id: hubA.id }, to: { kind: hubB.kind, id: hubB.id } },
  });
  expect(toWrite("r1", { kind: "setStay", stopId: "s1", hotel, status: "booked", dates: { arrive: "2027-04-01", depart: "2027-04-03" } })).toEqual({
    kind: "setStay", stopId: "s1", hotelId: hotel.id, body: { status: "booked", arrive: "2027-04-01", depart: "2027-04-03" },
  });
  expect(toWrite("r1", { kind: "plan", stopId: "s1", activity: { id: "a1", title: "Tea" } })).toEqual({ kind: "plan", stopId: "s1", activityId: "a1" });
});
it("a planDay edit is a plan write", () =>
  expect(toWrite("r1", { kind: "planDay", stopId: "s1", activityId: "a1", body: { day: 2 } })).toEqual({ kind: "plan", stopId: "s1", activityId: "a1", body: { day: 2 } }));
it("parseWrite refuses what the endpoint refuses, and names the same field", () => {
  const bad = parseWrite({ kind: "patchStop", stopId: "s1", body: { nights: 500 } }, 3);
  expect(!bad.success && bad.error.flatten().fieldErrors).toHaveProperty("nights");
  const noVersion = parseWrite({ kind: "patchStop", stopId: "s1", body: { nights: 2 } }, undefined);
  expect(!noVersion.success && noVersion.error.flatten().fieldErrors).toHaveProperty("version");
});
it("a plan needs no version, and a field it leaves out stays out", () => {
  const ok = parseWrite({ kind: "plan", stopId: "s1", activityId: "a1", body: { day: 2 } }, undefined);
  expect(ok.success && ok.write).toEqual({ kind: "plan", stopId: "s1", activityId: "a1", body: { day: 2 } });
});
```

Move every `requestFor` case from `apps/web/src/lib/route-save.test.ts` here. Each expects the same method, path and body as before, now from `requestFor(version, toWrite(routeId, edit))`.

- [ ] **Step 2:** Run `pnpm --filter @gadaboo/contracts test`. Expected: FAIL, `toWrite` is not exported.
- [ ] **Step 3:** Implement `route-write.ts`. `toWrite` and `requestFor` are the web's current `requestFor` split in two. Nothing else decides anything.
- [ ] **Step 4:** In `apps/web/src/lib/route-save.ts`, delete `SavedEdit`, `EditRequest`, `hubRef` and `requestFor`, import them from contracts, and send `requestFor(version, toWrite(routeId, withRealIds(edit, names)))`.
- [ ] **Step 5:** Add **Route write** to `GLOSSARY.md` under Trips and routes: "A **Route edit** as the server takes it: what to change and where, by id, without what a **Preview** needs to draw it."
- [ ] **Step 6:** Run `pnpm lint && pnpm typecheck && pnpm test`. Expected: PASS. Commit.

### Task 2: The module, with Routes, Stops and nights

**Files:**
- Create: `apps/api/src/services/route-edits/index.ts`, `apps/api/src/services/route-edits/stops.ts`, `apps/api/test/route-edits.test.ts`, `docs/adr/0006-route-writes.md`
- Modify: `apps/api/src/app.ts`, `apps/api/src/modules.ts`, `apps/api/src/routes/routes.ts`, `apps/api/test/harness.ts`, `apps/api/test/route-view-parity.test.ts`, `docs/adr/README.md`

**Consumes:** `RouteWrite`, `parseWrite`, `toWrite`, `requestFor` from Task 1.

**Produces:**

```ts
/** Who is making the write. An `AuthUser` fits. */
export interface Editor { id: string; isDemo?: boolean }
export interface Applied { view: RouteView; /** The Stop or Leg this write made. */ added: string | null }
export interface RouteEdits {
  /** The Route as this Member sees it. 404 for someone not on the Trip. */
  view(editor: Editor, routeId: string): Promise<RouteView>;
  apply(editor: Editor, write: RouteWrite, version?: number): Promise<Applied>;
}
export type RouteEditsContext = Pick<AppContext, "repos" | "guards" | "notify" | "ideas" | "media">;
export function createRouteEdits(ctx: RouteEditsContext): RouteEdits;
```

`AppContext.routeEdits: RouteEdits`, built in `createModules` after `ideas` and `media` and before `members`. `Harness.routeEdits`. A kind this task doesn't cover yet throws `new Error("not moved yet")`. An adapter passes the body and the version as they came, cast to these types: `apply` trusts neither and validates both.

Fixed messages: the demo account gets `forbidden("The demo account is read-only")`. A write `parseWrite` refuses gets `badRequest("Invalid request", error.flatten())`, the same as `ctx.parse`, a missing version included.

- [ ] **Step 1: Write the failing tests** in `route-edits.test.ts`, set up as `test/members.test.ts` is (owner, editor, viewer, a stranger, `listen`).

```ts
const refusal = (work: Promise<unknown>) => work.then(() => null, (e: unknown) => e as AppError);
const nights = (stopId: string, n: number): RouteWrite => ({ kind: "setNights", routeId: MAIN, nights: [{ stopId, nights: n }] });

it("makes a write, answers the view one version on, and publishes one change", async () => {
  const before = await route();
  const heard = listen(TRIP);
  const { view, added } = await h.routeEdits.apply(editor, nights(before.stops[0]!.id, 4), before.route.version);
  expect(view.route.version).toBe(before.route.version + 1);
  expect(view.stops[0]!.nights).toBe(4);
  expect(added).toBeNull();
  expect(heard.changes).toEqual([{ kind: "route", routeId: MAIN }]);
});
it("says which Stop it added", async () => {
  const before = await route();
  const { view, added } = await h.routeEdits.apply(editor, { kind: "addStop", routeId: MAIN, body: { cityCode: "OSA", nights: 1 } }, before.route.version);
  expect(before.stops.some((s) => s.id === added)).toBe(false);
  expect(view.stops.some((s) => s.id === added)).toBe(true);
});
it("when two Members add a Stop at once, one conflicts and the other gets its own Stop", async () => { /* landAfter, as members.test.ts */ });
it.each([
  ["a stranger", () => stranger, 404, "not_found"],
  ["a viewer", () => viewer, 403, "forbidden"],
  ["the demo account", () => ({ id: editor.id, isDemo: true }), 403, "forbidden"],
])("refuses %s and writes nothing", async (_who, who, status, code) => {
  const before = await route();
  const e = await refusal(h.routeEdits.apply(who(), nights(before.stops[0]!.id, 9), before.route.version));
  expect([e?.status, e?.code]).toEqual([status, code]);
  expect((await route()).route.version).toBe(before.route.version);
});
it("refuses a stale version with the current one", async () => {
  const before = await route();
  const e = await refusal(h.routeEdits.apply(editor, nights(before.stops[0]!.id, 3), before.route.version - 1));
  expect([e?.status, e?.code, e?.details]).toEqual([409, "version_conflict", { currentVersion: before.route.version }]);
});
it("refuses a structure write with no version, and a write the schema refuses", async () => { /* 400 bad_request, details.fieldErrors names `version`, then `nights` */ });
it("a stranger who sends a bad body is still told not found", async () => { /* 404 by HTTP and directly: the role check comes first */ });
it.each(STOP_KINDS)("%s: HTTP and the module refuse a viewer and a stale version alike", async (_kind, make) => {
  // make(view) builds the write. Send requestFor(version, write) as the viewer and at version - 1,
  // and apply the same write directly. Status and code match.
});
```

`STOP_KINDS` covers `patchRoute`, `addStop`, `reorder`, `setNights`, `patchStop`, `deleteStop`.

In `route-view-parity.test.ts`, replace the `send` switch with `requestFor(view.route.version, toWrite(MAIN, edit))`. For the kinds this task covers, also apply the write through `h.routeEdits.apply` on a copy of the Route and expect the same `worked(...)`.

- [ ] **Step 2:** Run `pnpm --filter @gadaboo/api exec vitest run test/route-edits.test.ts`. Expected: FAIL, `h.routeEdits` is undefined.
- [ ] **Step 3:** Implement `createRouteEdits`. `view` is `routes.ts`'s `view` helper with the viewer guard in front. `apply` follows the order in Global Constraints. The six kinds' bodies move from `routes/routes.ts` into `stops.ts`. `added` for `addStop` is the id the module made with `newId("st")`.
- [ ] **Step 4:** Make the handlers in `routes/routes.ts` adapters: `ctx.user`, the id from the params, the write built from the body as it came, `ctx.routeEdits.apply(user, write, version)`, the same status. An adapter does not call `ctx.parse` on the body: `apply` validates after the role check, as the handlers do now. `GET /routes/:id`, the library and the two exports use `ctx.routeEdits.view`. Delete `view`, `loadOrThrow` and `afterWrite` from the file once nothing uses them.
- [ ] **Step 5:** Write ADR 0006 (what was weighed is in the spec's approaches for part 2, and what it costs is the guarantee paragraph). Add its row to `docs/adr/README.md`.
- [ ] **Step 6:** Run `pnpm lint && pnpm typecheck && pnpm test:integration`, then again with `DB_DIALECT=neo4j`. Expected: PASS on both. Commit.

### Task 3: Legs

**Files:**
- Create: `apps/api/src/services/route-edits/legs.ts`
- Modify: `apps/api/src/services/route-edits/index.ts`, `apps/api/src/routes/explorer.ts`, `apps/api/test/route-edits.test.ts`, `apps/api/test/route-view-parity.test.ts`

**Consumes:** `RouteEdits.apply` from Task 2. **Produces:** `addLeg`, `addHomeLeg`, `patchLeg`, `deleteLeg` through `apply`. `added` is the new Leg's id for the two add kinds.

- [ ] **Step 1: Failing tests.** Add the four kinds to the "refuse alike" table as `LEG_KINDS`, and to the parity pass. Add:

```ts
it("says which Leg it added, at a Stop and home", async () => { /* added is in view.stops[i].legs, then in view.homeLegs */ });
it("a Leg put before the last keeps how the Stop is reached", async () => { /* seq 0 on a Stop with one Leg: arriveMode unchanged, later seq moved on */ });
it("refuses a hub that doesn't exist", async () => { /* the status and message POST /stops/:id/legs gives today */ });
```

- [ ] **Step 2:** Run the file. Expected: FAIL with "not moved yet".
- [ ] **Step 3:** Move the four handler bodies and `requireHubs` from `routes/explorer.ts` to `legs.ts`. The guard is `guards.stop`, `guards.route` or `guards.leg` by the write's target, as each handler has it now.
- [ ] **Step 4:** Make the four handlers adapters. `GET /legs/:id/private` stays as it is.
- [ ] **Step 5:** Run the checks on both databases. Commit.

### Task 4: Stays

**Files:**
- Create: `apps/api/src/services/route-edits/stays.ts`
- Modify: `index.ts`, `apps/api/src/routes/explorer.ts`, the two test files as in Task 3

**Produces:** `setStay` and `removeStay` through `apply`.

- [ ] **Step 1: Failing tests.** Add `STAY_KINDS` to the table and the parity pass. Add:

```ts
it("refuses a hotel from another Trip as not found", async () => { /* 404 not_found "Hotel" */ });
it("refuses a hotel in another city", async () => { /* 400, "<hotel> is in <its city>, not <the stop's city>" */ });
it("a booking keeps the dates it had, and refuses check-out on or before check-in", async () => { /* 400 "Check-out has to be after check-in" */ });
it("choosing one hotel sends the Stop's other chosen hotel back to the shortlist", async () => {});
```

- [ ] **Step 2:** Run. Expected: FAIL with "not moved yet".
- [ ] **Step 3:** Move the two handler bodies to `stays.ts`, with the second guard on the hotel. Make the handlers adapters. Delete `afterWrite` and `loadOrThrow` from `explorer.ts` if nothing uses them.
- [ ] **Step 4:** Run the checks on both databases. Commit.

### Task 5: Plans

**Files:**
- Create: `apps/api/src/services/route-edits/plans.ts`
- Modify: `index.ts`, `apps/api/src/routes/routes.ts`, the two test files

**Produces:** `plan` and `unplan` through `apply`, with or without a version. After this task no kind throws "not moved yet".

- [ ] **Step 1: Failing tests.**

```ts
it("plans without a version and leaves the Route's version alone", async () => {});
it("a field left out keeps its value and null clears it, by HTTP and directly", async () => {
  // plan with { day: 2, startTime: "10:00" }, then { startTime: null }: day stays 2, startTime is null. Both paths.
});
it("refuses an Idea from another city", async () => { /* 400 "That activity is in a different city from this stop" */ });
it("refuses an Idea from another Trip as not found", async () => { /* 404 "Activity" */ });
```

Add `plan` and `unplan` to the "refuse alike" table for a viewer and a stranger (they have no version to be stale), and to the parity pass.

- [ ] **Step 2:** Run. Expected: FAIL with "not moved yet".
- [ ] **Step 3:** Move the two handler bodies. `plan` goes by which keys the write's `body` has, so check `planBody` keeps an absent key absent after parsing. Make the handlers adapters.
- [ ] **Step 4:** Run the checks on both databases. Commit.

### Task 6: Member actions call the module

**Files:**
- Modify: `apps/api/src/services/members/index.ts`, `apps/api/src/modules.ts`, `apps/api/src/repositories/routes.ts`, `README.md`, `CLAUDE.md`
- Test: `apps/api/test/members.test.ts` (unchanged), `apps/api/test/route-edits.test.ts`

**Consumes:** `RouteEdits` from Tasks 2 to 5. **Produces:** `MemberActionsContext` gains `"routeEdits"`. `MemberSession` keeps every method and signature it has.

- [ ] **Step 1: Failing test** in `route-edits.test.ts`:

```ts
it("a Member action makes no in-process request for a Route write", async () => {
  const inject = vi.spyOn(h.app, "inject");
  const view = await asOwner.route(MAIN);
  await asOwner.setNights(view.stops[0]!.id, 2, "latest");
  expect(inject).not.toHaveBeenCalled();
});
```

- [ ] **Step 2:** Run. Expected: FAIL, `inject` was called.
- [ ] **Step 3:** In `members/index.ts`, add one private `apply(write: RouteWrite, version?: number): Promise<Applied>` that calls `ctx.routeEdits.apply` as the Member and turns an `AppError` under 500 into `MemberActionError(kindOf(e.status), oneSentence(e.message, e.details), e.details)`. Every Route write that went through `send` goes through it. `route()` uses `ctx.routeEdits.view`. `create()` reads `added`. Ideas, Areas, hotels, expenses, Trip settings and `read` still use `send`.
- [ ] **Step 4:** Delete `creating`, `guardedCreate` and the `AsyncLocalStorage` from `repositories/routes.ts`.
- [ ] **Step 5:** Run `pnpm test:integration` on both databases. Expected: PASS with `members.test.ts`, `inbox.test.ts`, `setup.test.ts`, `assistant*.test.ts` and `changesets-unit.test.ts` unchanged. A test that fails only on a message's wording is a finding to report, not a test to edit.
- [ ] **Step 6:** Update the Member action paragraph in `README.md` and the file's header comment: Route writes go through `routeEdits`, the rest through the API's own routes. In `CLAUDE.md`, the access rule gains "Route writes are checked in `services/route-edits`". Commit.

### Task 7: The Assistant's ops map to a Route write once

**Files:**
- Modify: `apps/api/src/services/changesets/ops.ts`, `preview.ts`, `service.ts`, `apps/api/src/services/members/index.ts`
- Test: `apps/api/test/changesets-unit.test.ts`, `apps/api/test/assistant-lists.test.ts` (unchanged)

**Produces:**

```ts
// ops.ts: the Route write a route op makes. null for create_activity, remove_activity and restore_stop.
export function writeFor(op: Op, view: RouteView | null): RouteWrite | null;
// preview.ts: the Route edit to preview a write with, or null when a fact it needs is missing.
export function previewEdit(write: RouteWrite, facts: PreviewFacts): RouteEdit | null;
// MemberSession: one Route write at `at`, retried once on a conflict when `at` is "latest".
write(write: RouteWrite, at: At): Promise<UpdatedRoute & { added: string | null }>;
```

- [ ] **Step 1: Failing tests** in `changesets-unit.test.ts`:

```ts
it.each(ROUTE_OPS)("%s: what is previewed is what runs", (_name, op, view, facts) => {
  const write = writeFor(op, view)!;
  expect(toWrite(view.route.id, previewEdit(write, facts)! as SavedEdit)).toEqual(write);
});
it("writeFor has nothing for an idea op or a restore", () => {});
```

`ROUTE_OPS` has one of each of the 12 route ops, a ticket home among them. Their fields carry no `null`, which `toWrite` leaves out.

- [ ] **Step 2:** Run. Expected: FAIL, `writeFor` is not exported.
- [ ] **Step 3:** Implement `writeFor` and `previewEdit`. `previewChange` becomes `opsFor(...)` → `writeFor` → `previewEdit` → `applyEdit`. `editFor` goes.
- [ ] **Step 4:** In `runOp`, the 12 route cases become one: `session.write(writeFor(op, view)!, at)`, with `createdStopId` or `createdLegId` from `added`. The three other cases stay.
- [ ] **Step 5:** Delete each `MemberSession` method that `grep` shows no caller for. Keep any the Inbox, Trip setup or bookings still call.
- [ ] **Step 6:** Run `pnpm test:integration` on both databases. Expected: PASS. Tickets home and removed Stays are now previewed where they were skipped, so a check that got stricter is expected: report it. Commit.
