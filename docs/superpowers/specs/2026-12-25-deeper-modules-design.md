# Deeper modules: settings, route edits, access, API paths

Approved 25 December 2026.

## Why

Four ideas are each spread over several places that are kept in step by hand.

- **Settings.** 141 in `apps/api/src/config.ts`, 148 names in `.env.example`, 51 passed by `deploy.yml`. Nothing compares them. Eight settings are missing from `.env.example`. Commit 046abf2 fixed five switches deploy never passed. `docs/operations.md` still names settings deploy doesn't pass (`ANTHROPIC_API_KEY`, `VAPID_SUBJECT`, `FCM_SERVICE_ACCOUNT`, `AI_DAILY_BUDGET_USD`, `OPENVERSE_CLIENT_ID`, `OTEL_EXPORTER_OTLP_ENDPOINT`), and `--set-env-vars` wipes anything set by hand on each deploy.
- **Route edits.** The browser has one way to make a Route edit (`useRouteEdit`), bar a rename from Trip Home. The server has 14 handlers with their own validation (`routes/routes.ts`, `routes/explorer.ts`), and Member actions that sign a token and call those handlers in-process (`services/members/index.ts`). The id of a new Stop or Leg comes back through `repos.routes.creating`, because the answer doesn't carry it. The Assistant's ops are translated twice, once to preview and once to run. A paid booking marks its Stay booked by writing to the repository itself (`services/booking/service.ts`).
- **Access.** About 200 routes. About 116 start with a `ctx.guards` call. The rest check in a helper or a service, are personal, or are public. No test proves a route has a check.
- **API paths.** The web spells about 130 paths as strings in some 50 files and asserts each answer's type itself (`api<T>("/…")`). Member actions do the same for the paths they still call.

## Goal

Each idea has one home, and a test fails when something new skips it.

Not goals: new features, new endpoints, Cypher or schema changes, changing what any endpoint accepts or answers, or changing who may do what.

Failure would be a Member action that can do something the same Member can't do by hand, a route that loses its check, or a setting that stops reaching production.

## 1. Settings check

One test compares the three lists (`apps/api/test/settings-unit.test.ts`, no database).

- Every setting in `config.ts` is in `.env.example`, set or commented out.
- Every setting is passed by the API deploy step, or is in a list in the test with a one-line reason the default is right in production.
- Every name in `.env.example` is a real setting, or is in a short list of names something else reads (the web, the tracing exporter, the jobs).

So a new setting can't be added without deciding how production gets it. The 90 settings deploy doesn't pass today are sorted once: passed through (unset until a repository variable or secret is set, as 046abf2 did), or listed with a reason.

Deploy passes an unset variable as an empty string. So a fourth rule: every passed setting, given `""`, loads as its default, unless its default is a local development address that production must replace (`WEB_ORIGIN`, `PUBLIC_WEB_URL`). Today some would not. `INBOX_UNVERIFIED_DAILY_LIMIT` and `DB_QUERY_TIMEOUT_MS` would become 0, and `GEOCODER` and `SEARCH_VECTOR_PATH` would stop the API starting. None of those is passed yet.

Approaches:
1. **A test over the three files (picked).** Small, and it fails in CI where the mistake is made.
2. Generate `.env.example` and the deploy list from one table. One source, but it rewrites a 531-line config and the deploy step for the same result.
3. A startup warning in production. It would only say so after the deploy.

## 2. Route edits on the server

A **Route write** is a Route edit as the server takes it: what to change and where, by id, without what a Preview needs to draw it. One module makes them.

- `RouteWrite` (14 kinds) lives in contracts with `parseWrite`, which checks one with its endpoint's own schema, so a refusal names the same fields as today. `toWrite(routeId, edit)` turns the browser's Route edit into one. `requestFor(version, write)` turns one into an HTTP request. It moves from the web to contracts, so the web and the API's tests share it.
- `routeEdits.apply(editor, write, version)` in the API does, in order: the demo account's read-only block, the role check, the schema, then the kind's own checks and the version check in the order its handler has them today, the write, one live update, and the Route view. That order differs by kind, and keeping it means no 409 turns into a 400. It answers `{ view, added }`, where `added` is the id of the Stop or Leg it made. `routeEdits.view(editor, routeId)` is the one place a Route view is built for a Member.
- The 14 endpoints keep their URLs, bodies, answers and status codes. Each becomes a few lines: read the request, build the write, call `apply`.
- Member actions call `apply` for Route writes. For those, the token and the in-process request go, and so does `repos.routes.creating`. A refusal still becomes the same `MemberActionError` kind, which the Inbox, Trip setup and the Assistant branch on. Multi-step actions (lay out, restore a Stop, set a Stay, add a Leg once) stay as they are, on top.
- The Assistant's ops map to a Route write once (`writeFor`). Preview and run both start from it.
- A paid booking is not a Member action: the money has moved, whatever the buyer's role is now. It goes through a second, narrow door, `routeEdits.record(write)`, which takes only a `setStay`, makes no role check, and keeps the dates rule the settler has today. A test then fails when anything outside the module calls a write on `repos.routes`.

Not in this part: Member actions still call the API in-process for Ideas, Areas, hotels, expenses and Trip settings. Those are not Route edits. The same treatment for them is a later project, and only then can `ctx.inject` go.

The guarantee today is that a Member action goes through the route a browser calls. After this the module carries the checks itself, and a test proves the HTTP path and the direct path refuse the same things with the same code.

Approaches:
1. **One module, the endpoints as adapters (picked).** No client changes, and each kind moves in its own step.
2. One new `POST /routes/:id/edits` that takes a Route write, and retire the 14. Fewer lines in the end, but the web, offline copies and the mobile shell all change at once.
3. Keep the in-process calls and only tidy Member actions. The logic stays in the handlers and nothing gets easier to test.

## 3. Declared access

Every route says who may call it, in its route config, next to `demoMessage` and `needsAccount`.

- `access: "public"`: no sign-in. Webhooks and token links prove themselves.
- `access: "user"`: any signed-in person. The handler touches only the caller's own things or public look-ups.
- `access: { trip: "editor" }`, and the same for `route`, `stop`, `activity`, `leg`, `area`, `hotel`: the app runs the guard before the handler, on `params.id` unless `from` names another place (`"query.tripId"`, `"body.tripId"`). The handler reads the result with `ctx.granted(req)`.
- `access: { own: "todo" }`: the handler or its service checks by its own rule (a to-do, an expense, a chat message, an Inbox item, a guide, a Route write).

One test reads the route table. It fails when a route declares nothing. It sends every guarded route a request with no token (401), as a stranger (404) and as a viewer where more is asked (403), without knowing what the route does. The `own` routes are listed in the test with the test file that covers each, so a new one is a line someone has to write.

Roles don't change. A second guard in a handler (the Idea must be in the same Trip as the Stop) stays in the handler.

About 14 guarded handlers do something before their guard today. For a declared route the guard answers first, so some answers change, each for someone who is refused either way. Where the handler validated the body or the query first, a stranger is told 404 and a Member with too low a role is told 403, where both were told 400. Where a feature is switched off (chat, bookings, seed), someone below the route's role is told 403, not the feature's 404. When `from` finds no id the answer is 400 with that field named, before any other bad field.

Approaches:
1. **Declare in route config, enforce in the app's hook (picked).** It follows `demoMessage` and `needsAccount`, and handlers barely change.
2. A wrapper, `tripRoute(app, …)`, that every route must be registered through. Stronger types, but it rewrites every registration.
3. A lint rule that looks for a guard call in each handler. It can't see checks made in helpers, which is where the risk is.

## 4. API endpoint table

`packages/contracts/src/endpoints.ts` lists each endpoint the web or a Member action calls: method, path, and the types of its query, body and answer.

- The web calls `call(endpoints.trips.get, { params: { id } })` and gets a `TripDetail`. Path parameters are typed from the path and always encoded. A lint rule stops `api("…")` outside `lib/api.ts` once the last call site has moved.
- An API test checks every endpoint in the table is a registered route.
- Member actions name endpoints from the table for the calls they still make.

The table says what each endpoint answers once, where 130 call sites each said it before. It does not yet make a handler's return type come from the table. That is approach 3.

Approaches:
1. A web-only file of path helpers. It removes the strings but the API never sees it.
2. **A table in contracts, a typed `call`, and an API test that each endpoint exists (picked).**
3. Register API routes from the table too, so a handler's parameters and answer are typed by it. The most thorough, and it touches every handler. Worth doing after part 3, in the same style.

## Order

Settings, then Route edits, then access, then endpoints. Each ships on its own. Access comes after Route edits because the 14 edit endpoints become `own: "route write"`. Endpoints come last because Member actions call fewer paths by then.

## Left to the builder

File layout inside `services/route-edits/`. Which of the 90 settings get a reason and which are passed through, following `docs/operations.md`, for the owner to confirm in review. The grouping of the endpoint table. Wording of error messages that don't exist today.
