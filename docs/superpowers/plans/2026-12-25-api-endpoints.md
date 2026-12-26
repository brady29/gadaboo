# API endpoint table Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Each endpoint the web or a Member action calls is named once, with its path and types, and no call site spells a path or asserts an answer's type.

**Architecture:** `packages/contracts/src/endpoints.ts` holds the table. The web's `call(endpoint, args)` builds the path and types the answer from it. An API test checks every entry is a registered route. A lint rule closes the old door once the last call site has moved.

**Tech Stack:** TypeScript template literal types, vitest (`expectTypeOf`), ESLint, Fastify `hasRoute`.

**Spec:** `docs/superpowers/specs/2026-12-25-deeper-modules-design.md`, part 4. Run last.

## Global Constraints

- No request changes: the same method, path, query and body reach the API as before, except that every path parameter and query value is now encoded.
- No `queryKey` changes. `apps/web/src/lib/query-keys.test.ts` passes unedited.
- An answer's type in the table is what the handler declares it returns. Where a call site asserted something else, the handler wins and the difference is reported.
- Three files keep sending a path they did not write and stay on `api()`: `lib/route-save.ts` (from `requestFor`), `lib/outbox.ts` (stored on the device) and `lib/event-stream.ts`.
- The table lists only endpoints something calls. Webhooks and the rest of the API are not in it.

## Review Focus

- A call site that already encodes (`encodeURIComponent(tripId)`) would encode twice. Test in Task 1, and each migrated call site drops its own encoding.
- A path with a file ending after a parameter (`/routes/:id/export.txt`, `/trips/:id/expenses.csv`). Test in Task 1.
- An empty query value: `undefined` and `null` are left out, `""` and `false` are sent. Test in Task 1.
- An endpoint that answers 204: `call` resolves to `undefined` and its answer type is `void`. Test in Task 1.
- An outbox item saved before this change still replays. `lib/outbox.ts` is not touched, and its test passes unedited.

---

### Task 1: The table, `pathOf` and `call`

**Files:**
- Create: `packages/contracts/src/endpoints.ts`, `packages/contracts/test/endpoints.test.ts`, `apps/api/test/endpoints.test.ts`, `apps/web/src/lib/api.test.ts`
- Modify: `packages/contracts/src/index.ts`, `apps/web/src/lib/api.ts`

**Produces:**

```ts
// contracts
export type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
export interface EndpointTypes { query?: object; body?: unknown; answer: unknown }
/** One endpoint. `types` is never set: it only carries the types. */
export interface Endpoint<Path extends string = string, Types extends EndpointTypes = EndpointTypes> { readonly method: Method; readonly path: Path; readonly types?: Types }
/** One object type with a string for each `:name` in the path, read like this and then flattened. */
export type PathParams<Path extends string> =
  Path extends `${string}:${infer Name}/${infer Rest}` ? { [K in Name]: string } & PathParams<`/${Rest}`>
  : Path extends `${string}:${infer Name}` ? { [K in Name]: string } : {};
export type AnswerOf<E extends Endpoint> = NonNullable<E["types"]>["answer"];
/** endpoint<{ answer: TripDetail }>()("GET", "/trips/:id") */
export const endpoint: <Types extends EndpointTypes>() => <Path extends string>(method: Method, path: Path) => Endpoint<Path, Types>;
/** The path with every parameter and query value encoded. undefined and null query values are left out. */
export function pathOf<Path extends string>(path: Path, params: PathParams<Path>, query?: object): string;
export const endpoints: { readonly [area: string]: { readonly [name: string]: Endpoint } }; // written `as const`, grouped as the route files are
export function allEndpoints(): Endpoint[];

// web, lib/api.ts
/** `params` when the path has parameters, `body` when the endpoint declares one, `query` when it declares one. */
export type CallArgs<E extends Endpoint> = /* built from PathParams and E["types"] */;
export function call<E extends Endpoint>(endpoint: E, ...args: /* none when CallArgs<E> has no required key */): Promise<AnswerOf<E>>;
```

`call` takes `{ signal, token }` in the same argument object as `params`, `query` and `body`.

- [ ] **Step 1: Write the failing tests.**

`packages/contracts/test/endpoints.test.ts`:

```ts
it("fills and encodes parameters and query values", () =>
  expect(pathOf("/cities/:code/areas", { code: "São Paulo" }, { tripId: "t 1" })).toBe("/cities/S%C3%A3o%20Paulo/areas?tripId=t%201"));
it("encodes a slash in a parameter once", () => expect(pathOf("/cities/:code/wikivoyage", { code: "A/B" })).toBe("/cities/A%2FB/wikivoyage"));
it("keeps a file ending after a parameter", () => expect(pathOf("/routes/:id/export.txt", { id: "r1" })).toBe("/routes/r1/export.txt"));
it("leaves out undefined and null, and sends an empty string and false", () =>
  expect(pathOf("/hubs", {}, { q: "", city: undefined, kind: null, railOnly: false })).toBe("/hubs?q=&railOnly=false"));
it("types parameters from the path", () => {
  expectTypeOf<PathParams<"/stops/:id/plans/:activityId">>().toEqualTypeOf<{ id: string; activityId: string }>();
  expectTypeOf<PathParams<"/routes/:id/export.txt">>().toEqualTypeOf<{ id: string }>();
  expectTypeOf<PathParams<"/trips">>().toEqualTypeOf<{}>();
});
it("no method and path is in the table twice", () => {
  const seen = allEndpoints().map((e) => `${e.method} ${e.path}`);
  expect(new Set(seen).size).toBe(seen.length);
});
```

`apps/api/test/endpoints.test.ts` (harness):

```ts
it("every endpoint in the table is a route", () =>
  expect(allEndpoints().filter((e) => !h.app.hasRoute({ method: e.method, url: e.path })).map((e) => `${e.method} ${e.path}`)).toEqual([]));
```

`apps/web/src/lib/api.test.ts` (fetch stubbed):

```ts
it("calls the endpoint's method and path with a JSON body, and answers the parsed body", async () => {
  const trip = await call(endpoints.trips.get, { params: { id: "t1" } });
  expectTypeOf(trip).toEqualTypeOf<TripDetail>();
  expect(fetch).toHaveBeenCalledWith(`${API_URL}/trips/t1`, expect.objectContaining({ method: "GET" }));
});
it("answers undefined for a 204", async () => expect(await call(endpoints.expenses.remove, { params: { id: "e1" } })).toBeUndefined());
it("won't compile without the parameters the path names", () => {
  // @ts-expect-error params is required
  void call(endpoints.trips.get);
});
```

- [ ] **Step 2:** Run `pnpm test`. Expected: FAIL, `pathOf` is not exported.
- [ ] **Step 3:** Implement `endpoints.ts` with the endpoints Step 1 names plus the ones `apps/web/src/lib/queries.ts` calls (about 25), and `call` in `lib/api.ts` on top of the existing `api()`.
- [ ] **Step 4:** Run `pnpm lint && pnpm typecheck && pnpm test`, and `pnpm --filter @gadaboo/api exec vitest run test/endpoints.test.ts`. Expected: PASS. Commit.

### Tasks 2 and 3: Move the call sites

The same steps for each group:

| Task | Where | Calls, about |
|---|---|---|
| 2: the data layer | `apps/web/src/lib/*.ts(x)` | 95 |
| 3: components and pages | `apps/web/src/components/**`, `apps/web/src/app/**` | 60 |

For each `api<T>(path, …)`, `upload<T>(path, …)` and `download(path, …)`:

- Add the endpoint to the table if it isn't there: its method, its path with `:names` as the API route writes them, `answer` as the handler declares it, `body` as the contracts schema's input type, `query` as the keys the call site sends.
- Replace the call with `call(endpoints.<area>.<name>, { params, query, body })`. `upload` and `download` take `pathOf(endpoint.path, params)`.
- Delete the call site's own `encodeURIComponent` and its `URLSearchParams`.
- Leave the `queryKey` exactly as it is.

- [ ] **Step 1:** List the group's calls: `grep -rnE "\b(api|upload|download)(<[^>]*>)?\(" <the group's folders> | grep -v "\.test\."`.
- [ ] **Step 2:** Move each as above. Where the answer type a call site asserted differs from the handler's, use the handler's and note the file for the pull request.
- [ ] **Step 3:** Run `pnpm lint && pnpm typecheck && pnpm test`, then the API's `test/endpoints.test.ts`. Expected: PASS, with `query-keys.test.ts` and `outbox` tests unedited.
- [ ] **Step 4:** After Task 3 only: `pnpm db:up && pnpm test:e2e`. Expected: PASS. A request that changed is a failure here, not in the unit tests.
- [ ] **Step 5:** Commit.

### Task 4: Close the old door, and Member actions

**Files:**
- Modify: `eslint.config.mjs`, `apps/api/src/services/members/index.ts`, `apps/web/src/lib/api.ts`, `README.md`

**Produces:** in `members/index.ts`, `send` takes an endpoint: `send<E extends Endpoint>(endpoint: E, args?: { params?: object; query?: object; body?: unknown }): Promise<AnswerOf<E>>`. `MemberSession.read<T>(path)` keeps its signature: the Assistant's tools and MCP pass it paths of their own.

- [ ] **Step 1: Failing check.** Add to `eslint.config.mjs`, for `apps/web/src/**/*.{ts,tsx}` except `lib/api.ts`, `lib/route-save.ts`, `lib/outbox.ts`, `lib/event-stream.ts` and `*.test.*`:

```js
"no-restricted-syntax": ["error", { selector: "CallExpression[callee.name='api']", message: "Name the endpoint in packages/contracts/src/endpoints.ts and use call()." }]
```

Run `pnpm lint`. Expected: no error if Tasks 2 and 3 are complete. Any error is a call site they missed: move it.

- [ ] **Step 2:** In `members/index.ts`, change each fixed `send(method, url, payload)` and internal `read(path)` to name its endpoint. Add the endpoints the table lacks. The `T` each call asserted goes.
- [ ] **Step 3:** Run `pnpm lint && pnpm typecheck && pnpm test && pnpm test:integration` on both databases. Expected: PASS with `members.test.ts` unedited.
- [ ] **Step 4:** Add a short "Calling the API" paragraph to `README.md` (the table, `call`, the three files that don't use it). Commit.
