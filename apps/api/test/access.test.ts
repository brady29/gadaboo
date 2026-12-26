import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { requestFor, type Role, type RouteView } from "@gadaboo/contracts";
import type { FastifyInstance, FastifyRequest, InjectOptions } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { RESOURCES, type Access, type Resource, type RouteEntry } from "../src/access";
import { buildApp, type AppContext } from "../src/app";
import { createRepositories } from "../src/repositories";
import { createGuards } from "../src/services/guards";
import { client, signIn, startHarness, startInstance, type Harness } from "./harness";
import { sendEdit } from "./route-kit";

/** Who may call each route, as the route declares it: read from the table of routes, so a new route is covered by declaring it. */

const TRIP = "asia-2027";
const MAIN = "route-main";

/** Routes that check by their own rule, and the test file that proves each refuses. */
const OWN: Record<string, string> = {
  "POST /invites/:token/accept": "api.test.ts",
  "DELETE /activities/:id/save": "map.test.ts",
  "PUT /activities/:id/save": "map.test.ts",
  "DELETE /messages/:id": "chat.test.ts",
  "GET /files/:id": "uploads.test.ts",
  "PATCH /messages/:id": "chat.test.ts",
  "POST /changesets/:id/undo": "assistant-changes.test.ts",
  "POST /inbox/:id/accept": "inbox.test.ts",
  "POST /inbox/:id/dismiss": "inbox.test.ts",
  "POST /inbox/:id/lookup": "inbox.test.ts",
  "POST /inbox/:id/undo": "inbox.test.ts",
  "POST /me/inbox/:id/dismiss": "personal-inbox.test.ts",
  "POST /messages/:id/proposals/:proposalId/apply": "chat.test.ts",
  "POST /messages/:id/proposals/:proposalId/dismiss": "chat.test.ts",
  "POST /shares/:slug/copy": "shares.test.ts",
  "DELETE /expenses/:id": "expenses.test.ts",
  "DELETE /guides/:id": "guides.test.ts",
  "DELETE /todos/:id": "todos.test.ts",
  "GET /admin/guides": "guides.test.ts",
  "PATCH /expenses/:id": "expenses.test.ts",
  "PATCH /guides/:id": "guides.test.ts",
  "PATCH /todos/:id": "todos.test.ts",
  "POST /admin/guides/:id/review": "guides.test.ts",
  "POST /bookings/checkout": "booking-checkout.test.ts",
  "POST /guides/:id/report": "guides.test.ts",
  "POST /todos/:id/check": "todos.test.ts",
  "DELETE /documents/:id": "documents.test.ts",
  "PATCH /documents/:id": "documents.test.ts",
  "GET /admin/funnel": "good-to-know.test.ts",
  "PUT /handy/:id": "packing-handy.test.ts",
  "DELETE /handy/:id": "packing-handy.test.ts",
  "POST /trips/:id/packing": "packing-handy.test.ts",
  "PATCH /packing/:id": "packing-handy.test.ts",
  "POST /packing/:id/check": "packing-handy.test.ts",
  "DELETE /packing/:id": "packing-handy.test.ts",
  "PUT /poll-options/:id/answer": "votes.test.ts",
  "DELETE /poll-options/:id": "votes.test.ts",
  "POST /poll-options/:id/choose": "votes.test.ts",
  // The Route edits module checks the role on these.
  "GET /routes/:id": "route-edits.test.ts",
  "GET /routes/:id/export.ics": "route-edits.test.ts",
  "GET /routes/:id/export.txt": "route-edits.test.ts",
  "DELETE /legs/:id": "route-edits.test.ts",
  "DELETE /stops/:id": "route-edits.test.ts",
  "DELETE /stops/:id/plans/:activityId": "route-edits.test.ts",
  "DELETE /stops/:id/stays/:hotelId": "route-edits.test.ts",
  "PATCH /legs/:id": "route-edits.test.ts",
  "PATCH /routes/:id": "route-edits.test.ts",
  "PATCH /stops/:id": "route-edits.test.ts",
  "POST /routes/:id/home-legs": "route-edits.test.ts",
  "POST /routes/:id/stops": "route-edits.test.ts",
  "POST /stops/:id/legs": "route-edits.test.ts",
  "PUT /routes/:id/nights": "route-edits.test.ts",
  "PUT /routes/:id/order": "route-edits.test.ts",
  "PUT /stops/:id/plans/:activityId": "route-edits.test.ts",
  "PUT /stops/:id/stays/:hotelId": "route-edits.test.ts",
};

type Person = Awaited<ReturnType<typeof signIn>>;

let h: Harness;
let owner: Person;
let editor: Person;
let viewer: Person;
let stranger: Person;
/** One real id for each kind of thing a guard looks up, all on the Trip the Members share. */
let ids: Record<Resource, string>;

beforeAll(async () => {
  h = await startHarness();
  owner = await signIn(h.app, "Access Owner");
  editor = await signIn(h.app, "Access Editor");
  viewer = await signIn(h.app, "Access Viewer");
  stranger = await signIn(h.app, "Access Stranger");
  await owner.api.post(`/invites/${h.ownerInvite}/accept`);
  const asEditor = await owner.api.post(`/trips/${TRIP}/invites`, { role: "editor" });
  await editor.api.post(`/invites/${asEditor.body.token}/accept`);
  const asViewer = await owner.api.post(`/trips/${TRIP}/invites`, { role: "viewer" });
  await viewer.api.post(`/invites/${asViewer.body.token}/accept`);

  const { stops, route } = (await owner.api.get<RouteView>(`/routes/${MAIN}`)).body;
  const stop = stops[0]!;
  const made = async (path: string, body: object) => {
    const res = await owner.api.post<{ id: string }>(path, body);
    expect(res.status).toBe(201);
    return res.body.id;
  };
  const activity = await made("/activities", { tripId: TRIP, cityCode: stop.city.code, title: "Access tea" });
  const area = await made("/areas", { tripId: TRIP, cityCode: stop.city.code, name: "Access area" });
  const hotel = await made("/hotels", { tripId: TRIP, areaId: area, name: "Access Inn" });
  const flight = { mode: "flight", from: { kind: "airport", id: "WUH" }, to: { kind: "airport", id: "PEK" } } as const;
  const withLeg = await sendEdit(owner.api, requestFor(route.version, { kind: "addLeg", stopId: stop.id, body: flight }));
  expect(withLeg.status).toBe(201);
  const leg = withLeg.body.stops[0]!.legs[0]!.id;
  ids = { trip: TRIP, route: MAIN, stop: stop.id, activity, leg, area, hotel };
});

afterAll(async () => {
  await h?.close();
});

type Guarded = RouteEntry & { resource: Resource; minimum: Role; from: string };

/** Every route that declares a guard, with the guard it names. */
function guardedRoutes(): Guarded[] {
  return h.app.routeTable.flatMap((r) => {
    if (typeof r.access !== "object" || "own" in r.access) return [];
    const access = r.access as Partial<Record<Resource, Role>> & { from?: string };
    const resource = RESOURCES.find((name) => access[name])!;
    return [{ ...r, resource, minimum: access[resource]!, from: access.from ?? "params.id" }];
  });
}

/** A request to a route: `values` go where they are named ("params.id"), "x" in every other path parameter, and {} is the body. */
async function request(r: RouteEntry, who: Person | null, values: Record<string, string> = {}) {
  const url = r.url.replace(/:(\w+)/g, (_match, name: string) => encodeURIComponent(values[`params.${name}`] ?? "x"));
  const under = (place: string) =>
    Object.fromEntries(Object.entries(values).flatMap(([at, value]) => (at.startsWith(`${place}.`) ? [[at.slice(place.length + 1), value]] : [])));
  const res = await h.app.inject({
    method: r.method as InjectOptions["method"],
    url,
    query: under("query"),
    ...(r.method === "GET" ? {} : { payload: under("body") }),
    headers: who ? { authorization: `Bearer ${who.token}` } : {},
  });
  return { status: res.statusCode, message: (res.json() as { error?: { message: string } }).error?.message };
}

/** A request to a guarded route, with a real id where the guard reads it. */
const send = (r: Guarded, who: Person | null) => request(r, who, { [r.from]: ids[r.resource] });

/** A Member whose role is one too low for the route, or null when every Member may call it. */
const roleBelow = (r: Guarded) => ({ viewer: null, editor: { name: "viewer", ...viewer }, owner: { name: "editor", ...editor } })[r.minimum];

describe("the table of routes", () => {
  it("every route declares its access", () => {
    expect(h.app.routeTable.filter((r) => !r.access).map((r) => `${r.method} ${r.url}`)).toEqual([]);
  });

  it("the routes only a setting turns on declare their access too", async () => {
    const names = (table: RouteEntry[]) => table.map((r) => `${r.method} ${r.url}`);
    const usual = new Set(names(h.app.routeTable));
    // The one setting that adds routes: the demo booking provider's checkout pages.
    const demo = await startInstance(h, { config: { BOOKING_PROVIDER: "demo" } });
    try {
      const added = demo.app.routeTable.filter((r) => !usual.has(`${r.method} ${r.url}`));
      expect(names(added).sort()).toEqual(["GET /booking-demo/checkout/:sessionId", "POST /booking-demo/checkout/:sessionId/:action"]);
      expect(names(demo.app.routeTable.filter((r) => !r.access))).toEqual([]);
    } finally {
      await demo.close();
    }
  });

  it("has each route once, and leaves out HEAD and OPTIONS", () => {
    const names = h.app.routeTable.map((r) => `${r.method} ${r.url}`);
    expect(names).toContain("GET /trips/:id/graph");
    // One from a scope of its own.
    expect(names).toContain("POST /webhooks/booking/:provider");
    expect(new Set(names).size).toBe(names.length);
    expect(h.app.routeTable.filter((r) => ["HEAD", "OPTIONS"].includes(r.method))).toEqual([]);
  });

  it("the routes that check by their own rule are the ones listed, each with its test", () => {
    const own = h.app.routeTable.filter((r) => typeof r.access === "object" && "own" in r.access).map((r) => `${r.method} ${r.url}`);
    expect(own.sort()).toEqual(Object.keys(OWN).sort());
    for (const file of Object.values(OWN)) expect(existsSync(resolve(import.meta.dirname, file))).toBe(true);
  });

  it("every declaration names one thing to check", () => {
    // The app also refuses to register one that names two.
    const unclear = h.app.routeTable.filter((r) => typeof r.access === "object" && Object.keys(r.access).filter((key) => key !== "from").length !== 1);
    expect(unclear).toEqual([]);
  });
});

describe("refusals", () => {
  it("the ids the next test sends are real ones, so a refusal is about the caller", async () => {
    const guards = createGuards(createRepositories(h.db));
    for (const resource of RESOURCES) expect(await guards[resource](owner, ids[resource], "owner")).toMatchObject({ tripId: TRIP, role: "owner" });
  });

  it("every guarded route refuses no token, a stranger, and too low a role", async () => {
    const routes = guardedRoutes();
    expect(routes.length).toBeGreaterThanOrEqual(3);
    const wrong: string[] = [];
    for (const r of routes) {
      const name = `${r.method} ${r.url}`;
      if ((await send(r, null)).status !== 401) wrong.push(`${name}: no token`);
      // The guard's own words, so a path that matched no route doesn't count.
      const hidden = `${r.resource[0]!.toUpperCase()}${r.resource.slice(1)} not found`;
      const told = await send(r, stranger);
      if (told.status !== 404 || told.message !== hidden) wrong.push(`${name}: stranger`);
      const below = roleBelow(r);
      if (below && (await send(r, below)).status !== 403) wrong.push(`${name}: ${below.name}`);
    }
    expect(wrong).toEqual([]);
  });

  it("every signed-in route refuses no token", async () => {
    const wrong: string[] = [];
    for (const r of h.app.routeTable) {
      if (!r.access || r.access === "public") continue;
      if ((await request(r, null)).status !== 401) wrong.push(`${r.method} ${r.url}`);
    }
    expect(wrong).toEqual([]);
  });

  it("reads the id from the query and from the body", async () => {
    expect((await stranger.api.get(`/cities/TYO/areas?tripId=${TRIP}`)).status).toBe(404);
    expect((await stranger.api.post("/activities", { tripId: TRIP, cityCode: "TYO", title: "Tea" })).status).toBe(404);
    expect((await viewer.api.get(`/cities/TYO/areas?tripId=${TRIP}`)).status).toBe(200);
    expect((await editor.api.post("/activities", { tripId: TRIP, cityCode: "TYO", title: "Access matcha" })).status).toBe(201);
  });

  it("a missing id where `from` points is a bad request that names the field", async () => {
    for (const res of [
      await owner.api.get("/cities/TYO/areas"),
      await owner.api.get(`/cities/TYO/areas?tripId=${TRIP}&tripId=${TRIP}`),
      await owner.api.post("/activities", { cityCode: "TYO", title: "Tea" }),
      await owner.api.post("/activities", { tripId: 7, cityCode: "TYO", title: "Tea" }),
    ]) {
      expect([res.status, res.body.error.message, res.body.error.details]).toEqual([
        400,
        "Invalid request",
        { formErrors: [], fieldErrors: { tripId: ["Required"] } },
      ]);
    }
  });

  it("a stranger who sends a bad body is told not found", async () => {
    expect((await stranger.api.post("/activities", { tripId: TRIP })).status).toBe(404);
    expect((await owner.api.post("/activities", { tripId: TRIP })).status).toBe(400);
  });

  it("a stranger who sends a guarded id longer than any real one is told not found", async () => {
    const long = "x".repeat(500);
    for (const res of [await stranger.api.get(`/cities/TYO/areas?tripId=${long}`), await stranger.api.post("/activities", { tripId: long, cityCode: "TYO", title: "Tea" })]) {
      expect([res.status, res.body.error.message]).toEqual([404, "Trip not found"]);
    }
  });

  it("a request with no guarded id and another bad field hears about the id only", async () => {
    for (const res of [await owner.api.get("/cities/not-a-city-code/areas"), await owner.api.post("/activities", { cityCode: "TYO", title: 7 })]) {
      expect([res.status, res.body.error.details]).toEqual([400, { formErrors: [], fieldErrors: { tripId: ["Required"] } }]);
    }
  });

  it("a route guarded on two ids refuses someone who may see only the first", async () => {
    const theirs = await stranger.api.post<{ id: string; routeId: string }>("/trips", { name: "Access elsewhere", startDate: "2027-09-01" });
    expect(theirs.status).toBe(201);
    const compare = async (a: string, b: string) => {
      const res = await stranger.api.get(`/compare?a=${a}&b=${b}`);
      return [res.status, res.body.error?.message];
    };
    expect(await compare(theirs.body.routeId, theirs.body.routeId)).toEqual([200, undefined]);
    expect(await compare(theirs.body.routeId, MAIN)).toEqual([404, "Route not found"]);
    expect(await compare(MAIN, theirs.body.routeId)).toEqual([404, "Route not found"]);
  });

  it("HEAD is refused like GET", async () => {
    const head = async (who: Person | null) =>
      (await h.app.inject({ method: "HEAD", url: `/trips/${TRIP}/graph`, headers: who ? { authorization: `Bearer ${who.token}` } : {} })).statusCode;
    expect(await head(null)).toBe(401);
    expect(await head(stranger)).toBe(404);
    expect(await head(viewer)).toBe(200);
  });

  it("the demo account is told it is read-only before it is told not found", async () => {
    const demo = client(h.app, (await client(h.app).post<{ token: string }>("/auth/demo")).body.token);
    const res = await demo.post("/activities", { tripId: TRIP });
    expect([res.status, res.body.error.message]).toEqual([403, "The demo account is read-only"]);
  });

  it("a path with no route is still not found, with or without a token", async () => {
    for (const api of [client(h.app), stranger.api]) expect((await api.get("/no-such-path")).body.error.message).toBe("No route for GET /no-such-path");
  });
});

describe("the hook, on routes made for this test", () => {
  let app: FastifyInstance;
  let ctx: AppContext;
  /** The routes whose handler ran. */
  let ran: string[] = [];

  beforeAll(async () => {
    app = await buildApp({ config: h.config, db: h.db, logger: false, modelAdapter: null, expose: (built) => (ctx = built) });
    // In a scope inside a scope, as the upload routes are.
    await app.register(async (outer) => {
      await outer.register(async (scope) => {
        const add = (url: string, access: Access, needsAccount = false) =>
          scope.get(url, { config: { access, needsAccount } }, async (req) => {
            ran.push(url);
            return { granted: req.granted ?? null };
          });
        add("/made/public", "public");
        add("/made/user", "user");
        add("/made/own", { own: "a test" });
        add("/made/trips/:id", { trip: "editor" });
        add("/made/account/:id", { trip: "editor" }, true);
        scope.get("/made/granted", { config: { access: "user" } }, async (req) => ctx.granted(req));
      });
    });
  });

  afterAll(async () => {
    await app?.close();
  });

  const get = async (url: string, token?: string) => {
    ran = [];
    const res = await client(app, token).get(url);
    return { status: res.status, body: res.body, ran };
  };

  it("lets anyone call a public route, signed in or not", async () => {
    const url = "/made/public";
    expect(await get(url)).toEqual({ status: 200, body: { granted: null }, ran: [url] });
    expect(await get(url, stranger.token)).toEqual({ status: 200, body: { granted: null }, ran: [url] });
  });

  it("lets anyone signed in call a `user` or `own` route, and stops the rest before the handler", async () => {
    for (const url of ["/made/user", "/made/own"]) {
      expect(await get(url)).toMatchObject({ status: 401, ran: [] });
      expect(await get(url, stranger.token)).toEqual({ status: 200, body: { granted: null }, ran: [url] });
    }
  });

  it("gives a guarded handler what the guard found, and never runs it for someone refused", async () => {
    const url = `/made/trips/${TRIP}`;
    expect(await get(url)).toMatchObject({ status: 401, ran: [] });
    expect(await get(url, stranger.token)).toMatchObject({ status: 404, ran: [] });
    expect(await get(url, viewer.token)).toMatchObject({ status: 403, ran: [] });
    expect(await get(url, editor.token)).toMatchObject({ status: 200, body: { granted: { tripId: TRIP, role: "editor" } }, ran: ["/made/trips/:id"] });
  });

  it("asks a guest to sign up before it looks at the id", async () => {
    const guest = (await client(app).post<{ token: string }>("/auth/guest")).body.token;
    expect(await get(`/made/account/${TRIP}`, guest)).toMatchObject({ status: 403, body: { error: { code: "sign_up_needed" } }, ran: [] });
    expect(await get(`/made/trips/${TRIP}`, guest)).toMatchObject({ status: 404, ran: [] });
  });

  it("ctx.granted throws on a route that declares no guard", async () => {
    expect(() => ctx.granted({} as FastifyRequest)).toThrow("This route declares no guarded access");
    expect((await get("/made/granted", stranger.token)).status).toBe(500);
  });
});

describe("a route whose declaration is malformed", () => {
  const BAD: [string, unknown][] = [
    ["a guard and own at once", { trip: "editor", own: "x" }],
    ["two guards at once", { trip: "editor", route: "viewer" }],
    ["no such role", { trip: "admin" }],
    ["an empty own", { own: "" }],
    ["null", null],
  ];

  it.each(BAD)("does not register: %s", async (_what, access) => {
    const app = await buildApp({ config: h.config, db: h.db, logger: false, modelAdapter: null });
    // In a scope inside a scope, as the upload routes are. A plugin's error comes out when the app starts.
    app.register(async (outer) => {
      await outer.register(async (scope) => {
        scope.post("/made/bad/:id", { config: { access: access as Access } }, async () => "ran");
      });
    });
    await expect(app.ready().then(() => "registered")).rejects.toThrow("POST /made/bad/:id");
    await app.close().catch(() => {});
  });
});

describe("a route that declares nothing", () => {
  /** The app with more routes, started, since a plugin's error comes out when the app starts. */
  const buildWith = async (extraRoutes: (app: FastifyInstance) => void) => {
    const made = await startInstance(h, { extraRoutes });
    try {
      await made.app.ready();
      return made;
    } catch (error) {
      await made.close().catch(() => {});
      throw error;
    }
  };
  /** Why the app didn't build, or "registered". */
  const outcome = (extraRoutes: (app: FastifyInstance) => void) =>
    buildWith(extraRoutes).then(
      async (made) => {
        await made.close();
        return "registered";
      },
      (error: Error) => error.message,
    );

  it.each<[string, (app: FastifyInstance) => void, string]>([
    ["a short form", (app) => app.get("/undeclared", async () => "x"), "GET /undeclared"],
    ["a config that says something else", (app) => app.get("/undeclared", { config: { needsAccount: false } }, async () => "x"), "GET /undeclared"],
    ["app.route with two methods", (app) => app.route({ method: ["PUT", "PATCH"], url: "/undeclared", handler: async () => "x" }), "PUT,PATCH /undeclared"],
    [
      "a scope inside a scope",
      (app) =>
        void app.register(async (outer) => {
          await outer.register(async (scope) => void scope.post("/undeclared", async () => "x"));
        }),
      "POST /undeclared",
    ],
    // Only the CORS plugin's own catch-all may declare nothing.
    ["another OPTIONS route", (app) => app.options("/something", async () => "x"), "OPTIONS /something"],
    ["a catch-all for another method", (app) => app.get("*", async () => "x"), "GET *"],
    ["a catch-all for OPTIONS and another method", (app) => app.route({ method: ["OPTIONS", "GET"], url: "*", handler: async () => "x" }), "OPTIONS,GET *"],
  ])("can't be registered: %s", async (_what, extraRoutes, route) => {
    expect(await outcome(extraRoutes)).toBe(`${route} declares no access`);
  });

  it("registers once it declares its access", async () => {
    const made = await buildWith((app) => app.get("/declared", { config: { access: "public" } }, async () => "x"));
    try {
      expect(made.app.routeTable).toContainEqual({ method: "GET", url: "/declared", access: "public" });
      expect((await client(made.app).get("/declared")).text).toBe("x");
    } finally {
      await made.close();
    }
  });

  it("the CORS plugin's catch-all still answers a preflight", async () => {
    const made = await startInstance(h, { config: { WEB_ORIGIN: "https://gadaboo.test" } });
    try {
      const res = await made.app.inject({
        method: "OPTIONS",
        url: `/trips/${TRIP}/graph`,
        headers: { origin: "https://gadaboo.test", "access-control-request-method": "GET" },
      });
      expect([res.statusCode, res.headers["access-control-allow-origin"]]).toEqual([204, "https://gadaboo.test"]);
    } finally {
      await made.close();
    }
  });
});
