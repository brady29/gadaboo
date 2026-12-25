import { requestFor, type RouteView, type RouteWrite } from "@gadaboo/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AppError } from "../src/errors";
import { cypher } from "../src/repositories/queries";
import { signIn, startHarness, type Harness, type Response } from "./harness";
import { routeKit, sendEdit } from "./route-kit";

/** The module that makes Route writes, called directly and through its endpoints. */

const TRIP = "asia-2027";
const MAIN = "route-main";

let h: Harness;
let owner: Awaited<ReturnType<typeof signIn>>;
let editor: Awaited<ReturnType<typeof signIn>>;
let viewer: Awaited<ReturnType<typeof signIn>>;
let stranger: Awaited<ReturnType<typeof signIn>>;

const { listen, landAfter } = routeKit(() => h);
const route = async () => (await owner.api.get<RouteView>(`/routes/${MAIN}`)).body;
/** The refusal a write failed with. */
const refusal = (work: Promise<unknown>) => work.then(() => null, (e: unknown) => e as AppError);
const nights = (stopId: string, n: number): RouteWrite => ({ kind: "setNights", routeId: MAIN, nights: [{ stopId, nights: n }] });
const addStop = (cityCode: string): RouteWrite => ({ kind: "addStop", routeId: MAIN, body: { cityCode, nights: 1 } });

/** A refusal's status, code, message and details, the same shape from the module and over HTTP. */
const told = (e: AppError | null) => e && { status: e.status, code: e.code, message: e.message, details: e.details };
const answered = (res: Response) => ({ status: res.status, code: res.body.error.code, message: res.body.error.message, details: res.body.error.details });

beforeAll(async () => {
  h = await startHarness();
  owner = await signIn(h.app, "Edits Owner");
  editor = await signIn(h.app, "Edits Editor");
  viewer = await signIn(h.app, "Edits Viewer");
  stranger = await signIn(h.app, "Edits Stranger");
  await owner.api.post(`/invites/${h.ownerInvite}/accept`);
  const asEditor = await owner.api.post(`/trips/${TRIP}/invites`, { role: "editor" });
  await editor.api.post(`/invites/${asEditor.body.token}/accept`);
  const asViewer = await owner.api.post(`/trips/${TRIP}/invites`, { role: "viewer" });
  await viewer.api.post(`/invites/${asViewer.body.token}/accept`);
});

afterAll(async () => {
  await h?.close();
});

describe("route edits: the view", () => {
  it("is the Route as this Member sees it, and not found for a stranger", async () => {
    const seen = await h.routeEdits.view(viewer, MAIN);
    expect(seen.role).toBe("viewer");
    expect(seen).toEqual((await viewer.api.get<RouteView>(`/routes/${MAIN}`)).body);
    expect(told(await refusal(h.routeEdits.view(stranger, MAIN)))).toMatchObject({ status: 404, code: "not_found", message: "Route not found" });
  });
});

describe("route edits: a write", () => {
  it("makes a write, answers the view one version on, and publishes one change", async () => {
    const before = await route();
    const heard = listen(TRIP);
    const { view, added } = await h.routeEdits.apply(editor, nights(before.stops[0]!.id, 4), before.route.version);
    heard.stop();
    expect(view.route.version).toBe(before.route.version + 1);
    expect(view.stops[0]!.nights).toBe(4);
    expect(view.role).toBe("editor");
    expect(added).toBeNull();
    expect(heard.changes).toEqual([{ kind: "route", routeId: MAIN, by: editor.id }]);
  });

  it("publishes one change over HTTP too, and none for a refusal", async () => {
    const before = await route();
    const write = nights(before.stops[0]!.id, 3);
    const heard = listen(TRIP);
    expect((await sendEdit(editor.api, requestFor(before.route.version, write))).status).toBe(200);
    expect((await sendEdit(editor.api, requestFor(before.route.version, write))).status).toBe(409);
    heard.stop();
    expect(heard.changes).toEqual([{ kind: "route", routeId: MAIN, by: editor.id }]);
  });

  it("says which Stop it added", async () => {
    const before = await route();
    const { view, added } = await h.routeEdits.apply(editor, addStop("OSA"), before.route.version);
    expect(before.stops.some((s) => s.id === added)).toBe(false);
    expect(view.stops.find((s) => s.id === added)).toMatchObject({ city: { code: "OSA" }, nights: 1 });
  });

  it("when two Members add a Stop at once, one conflicts and the other gets its own Stop", async () => {
    const before = await route();
    const { version } = before.route;
    const theirs: { refused?: AppError | null; added?: string | null } = {};
    // The owner's Stop, for the same version, arrives once the editor's is written. The owner then adds it to the
    // Route as it is now, so the editor's view is read back with both Stops in it.
    const race = landAfter(
      (query) => query === cypher("stops/add", h.db.dialect),
      async () => {
        theirs.refused = await refusal(h.routeEdits.apply(owner, addStop("TYO"), version));
        theirs.added = (await h.routeEdits.apply(owner, addStop("TYO"), version + 1)).added;
      },
    );
    const mine = await h.routeEdits.apply(editor, addStop("SEL"), version).finally(race.stop);
    expect(race.landed()).toBe(true);
    expect(told(theirs.refused!)).toMatchObject({ status: 409, code: "version_conflict", details: { currentVersion: version + 1 } });
    expect(mine.view.stops).toHaveLength(before.stops.length + 2);
    expect(mine.view.stops.find((s) => s.id === mine.added)?.city.code).toBe("SEL");
    expect(mine.view.stops.find((s) => s.id === theirs.added)?.city.code).toBe("TYO");
  });

  it("conflicts when someone else saves between its own check of the version and its write", async () => {
    const before = await route();
    const { version } = before.route;
    const race = landAfter(
      (query) => query === cypher("routes/meta", h.db.dialect),
      () => h.routeEdits.apply(owner, addStop("TYO"), version),
    );
    const e = await refusal(h.routeEdits.apply(editor, addStop("SEL"), version)).finally(race.stop);
    expect(race.landed()).toBe(true);
    expect(told(e)).toMatchObject({ status: 409, code: "version_conflict", details: { currentVersion: version + 1 } });
    expect((await route()).stops).toHaveLength(before.stops.length + 1);
  });
});

describe("route edits: refusals", () => {
  it.each([
    ["a stranger", () => stranger, 404, "not_found"],
    ["a viewer", () => viewer, 403, "forbidden"],
    ["the demo account", () => ({ id: editor.id, isDemo: true }), 403, "forbidden"],
  ])("refuses %s and writes nothing", async (_who, who, status, code) => {
    const before = await route();
    const heard = listen(TRIP);
    const e = await refusal(h.routeEdits.apply(who(), nights(before.stops[0]!.id, 9), before.route.version));
    heard.stop();
    expect([e?.status, e?.code]).toEqual([status, code]);
    expect(await route()).toEqual(before);
    expect(heard.changes).toEqual([]);
  });

  it("checks a write to a Stop on that Stop, whatever other Route it also names", async () => {
    const before = await route();
    // The stranger may edit a Route of their own, and names it beside a Stop on someone else's.
    const own = await stranger.api.post<{ id: string; routeId: string }>("/trips", { name: "Edits elsewhere", startDate: "2027-09-01" });
    expect(own.status).toBe(201);
    const both = { kind: "patchStop", stopId: before.stops[0]!.id, routeId: own.body.routeId, body: { notes: "Not theirs to write" } } as RouteWrite;
    expect(told(await refusal(h.routeEdits.apply(stranger, both, before.route.version)))).toMatchObject({ status: 404, code: "not_found", message: "Stop not found" });
    expect(await route()).toEqual(before);
  });

  it("tells the demo account it is read-only before anything else", async () => {
    const e = await refusal(h.routeEdits.apply({ id: stranger.id, isDemo: true }, { kind: "deleteStop", stopId: "st-never-was" }));
    expect(told(e)).toMatchObject({ status: 403, code: "forbidden", message: "The demo account is read-only" });
  });

  it("a stale version wins over a reorder that drops a Stop", async () => {
    const before = await route();
    const short: RouteWrite = { kind: "reorder", routeId: MAIN, stopIds: before.stops.slice(1).map((s) => s.id) };
    const stale = { status: 409, code: "version_conflict", details: { currentVersion: before.route.version } };
    expect(told(await refusal(h.routeEdits.apply(editor, short, before.route.version - 1)))).toMatchObject(stale);
    expect(answered(await sendEdit(editor.api, requestFor(before.route.version - 1, short)))).toMatchObject(stale);
    // At the right version it is the list that is wrong.
    expect(told(await refusal(h.routeEdits.apply(editor, short, before.route.version)))).toMatchObject({
      status: 400,
      code: "bad_request",
      message: "stopIds must list every stop in the route exactly once",
    });
  });

  it("adding a Stop: a city nobody knows, then a stale version, then nights for a Stop that isn't there", async () => {
    const { version } = (await route()).route;
    const add = (cityCode: string): RouteWrite => ({ kind: "addStop", routeId: MAIN, body: { cityCode, alsoNights: [{ stopId: "st-never-was", nights: 2 }] } });
    expect(told(await refusal(h.routeEdits.apply(editor, add("QQQ"), version - 1)))).toMatchObject({ status: 404, message: "City QQQ not found" });
    expect(told(await refusal(h.routeEdits.apply(editor, add("OSA"), version - 1)))).toMatchObject({ status: 409, details: { currentVersion: version } });
    expect(told(await refusal(h.routeEdits.apply(editor, add("OSA"), version)))).toMatchObject({
      status: 400,
      message: "alsoNights must name stops already on this route",
    });
  });

  it("setting nights: a stale version, then a Stop listed twice", async () => {
    const before = await route();
    const one = { stopId: before.stops[0]!.id, nights: 2 };
    const twice: RouteWrite = { kind: "setNights", routeId: MAIN, nights: [one, one] };
    expect(told(await refusal(h.routeEdits.apply(editor, twice, before.route.version - 1)))).toMatchObject({ status: 409 });
    expect(told(await refusal(h.routeEdits.apply(editor, twice, before.route.version)))).toMatchObject({
      status: 400,
      message: "Each stopId must be a stop in this route, listed once",
    });
  });

  it("refuses a stale version with the current one", async () => {
    const before = await route();
    const e = await refusal(h.routeEdits.apply(editor, nights(before.stops[0]!.id, 3), before.route.version - 1));
    expect([e?.status, e?.code, e?.details]).toEqual([409, "version_conflict", { currentVersion: before.route.version }]);
  });

  it("refuses a structure write with no version, and a write the schema refuses", async () => {
    const before = await route();
    const stopId = before.stops[0]!.id;
    const fields = (e: AppError | null) => Object.keys((e?.details as { fieldErrors: object }).fieldErrors);
    const noVersion = await refusal(h.routeEdits.apply(editor, nights(stopId, 3)));
    expect(told(noVersion)).toMatchObject({ status: 400, code: "bad_request", message: "Invalid request" });
    expect(fields(noVersion)).toEqual(["version"]);
    const refused = await refusal(h.routeEdits.apply(editor, nights(stopId, -1), before.route.version));
    expect(told(refused)).toMatchObject({ status: 400, code: "bad_request", message: "Invalid request" });
    expect(fields(refused)).toEqual(["nights"]);
    expect((await route()).route.version).toBe(before.route.version);
  });

  it("a stranger who sends a bad body is still told not found", async () => {
    const before = await route();
    const stopId = before.stops[0]!.id;
    const bad = nights(stopId, -1);
    const badStop = { kind: "patchStop", stopId, body: { nights: "many" } } as unknown as RouteWrite;
    for (const [write, what] of [[bad, "Route"], [badStop, "Stop"]] as const) {
      const notFound = { status: 404, code: "not_found", message: `${what} not found` };
      expect(told(await refusal(h.routeEdits.apply(stranger, write)))).toMatchObject(notFound);
      expect(answered(await sendEdit(stranger.api, requestFor(before.route.version, write)))).toMatchObject(notFound);
    }
  });

  it("refuses a body that is not a JSON object", async () => {
    const before = await route();
    const stopId = before.stops[0]!.id;
    for (const payload of ["[]", '"nights"', "3", "null"]) {
      for (const [method, url] of [
        ["PATCH", `/routes/${MAIN}`],
        ["POST", `/routes/${MAIN}/stops`],
        ["PUT", `/routes/${MAIN}/order`],
        ["PUT", `/routes/${MAIN}/nights`],
        ["PATCH", `/stops/${stopId}`],
      ] as const) {
        const res = await h.app.inject({ method, url, payload, headers: { authorization: `Bearer ${editor.token}`, "content-type": "application/json" } });
        expect([method, url, payload, res.statusCode, res.json().error.code, res.json().error.message]).toEqual([method, url, payload, 400, "bad_request", "Invalid request"]);
      }
    }
    expect((await route()).route.version).toBe(before.route.version);
  });

  /** One write of each kind, good but for who sends it or its version. */
  const STOP_KINDS: [RouteWrite["kind"], (view: RouteView) => RouteWrite][] = [
    ["patchRoute", () => ({ kind: "patchRoute", routeId: MAIN, body: { name: "Never renamed" } })],
    ["addStop", () => addStop("OSA")],
    ["reorder", (v) => ({ kind: "reorder", routeId: MAIN, stopIds: v.stops.map((s) => s.id).reverse() })],
    ["setNights", (v) => nights(v.stops[0]!.id, 8)],
    ["patchStop", (v) => ({ kind: "patchStop", stopId: v.stops[0]!.id, body: { notes: "Never written" } })],
    ["deleteStop", (v) => ({ kind: "deleteStop", stopId: v.stops[0]!.id })],
  ];

  it.each(STOP_KINDS)("%s: HTTP and the module refuse a viewer and a stale version alike", async (_kind, make) => {
    const before = await route();
    const { version } = before.route;
    const write = make(before);

    const viewed = told(await refusal(h.routeEdits.apply(viewer, write, version)));
    expect(viewed).toMatchObject({ status: 403, code: "forbidden", message: "This needs the editor role on the trip" });
    expect(answered(await sendEdit(viewer.api, requestFor(version, write)))).toEqual(viewed);

    const stale = told(await refusal(h.routeEdits.apply(editor, write, version - 1)));
    expect(stale).toMatchObject({ status: 409, code: "version_conflict", details: { currentVersion: version } });
    expect(answered(await sendEdit(editor.api, requestFor(version - 1, write)))).toEqual(stale);

    expect(await route()).toEqual(before);
  });
});
