import { requestFor, type HubRef, type PlanBody, type RouteView, type RouteWrite, type StayBody, type TripSetupStatus } from "@gadaboo/contracts";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { DEMO_USER_ID } from "../src/demo";
import { AppError } from "../src/errors";
import { cypher } from "../src/repositories/queries";
import type { BookingProvider } from "../src/services/booking/provider";
import { createBookingSettler } from "../src/services/booking/service";
import type { Member, MemberActionError, MemberSession } from "../src/services/members";
import { client, signIn, startHarness, type Harness, type Response } from "./harness";
import { routeKit, sendEdit } from "./route-kit";

/** The module that makes Route writes, called directly and through its endpoints. */

const TRIP = "asia-2027";
const MAIN = "route-main";

let h: Harness;
/** Hears unexpected errors, as Sentry does in production. */
const onError = vi.fn();
let owner: Awaited<ReturnType<typeof signIn>>;
let editor: Awaited<ReturnType<typeof signIn>>;
let viewer: Awaited<ReturnType<typeof signIn>>;
let stranger: Awaited<ReturnType<typeof signIn>>;
/** Two hotels in the first Stop's city, and one in the second Stop's. The first Stop has `inn` on its shortlist. */
let inn: string;
let lodge: string;
let elsewhere: string;
/** Two Ideas in the first Stop's city, `tea` planned there and `walk` not, and one in the second Stop's. */
let tea: string;
let walk: string;
let farIdea: string;

const { listen, landAfter } = routeKit(() => h);
const route = async () => (await owner.api.get<RouteView>(`/routes/${MAIN}`)).body;
/** The refusal a write failed with. */
const refusal = (work: Promise<unknown>) => work.then(() => null, (e: unknown) => e as AppError);
const nights = (stopId: string, n: number): RouteWrite => ({ kind: "setNights", routeId: MAIN, nights: [{ stopId, nights: n }] });
const airport = (id: string): HubRef => ({ kind: "airport", id });
const flight = { mode: "flight", from: airport("WUH"), to: airport("PEK") } as const;
const addStop = (cityCode: string): RouteWrite => ({ kind: "addStop", routeId: MAIN, body: { cityCode, nights: 1 } });

const setStay = (stopId: string, hotelId: string, body: Omit<StayBody, "version">) => ({ kind: "setStay" as const, stopId, hotelId, body });
const stayAt = (view: RouteView, stopId: string, hotelId: string) => view.stops.find((s) => s.id === stopId)!.stays.find((s) => s.hotel.id === hotelId);

/** Adds a hotel to a Trip, in an Area of its own. */
async function addHotel(by: Awaited<ReturnType<typeof signIn>>, tripId: string, cityCode: string, name: string) {
  const area = await by.api.post<{ id: string }>("/areas", { tripId, cityCode, name: `${name} area` });
  expect(area.status).toBe(201);
  const hotel = await by.api.post<{ id: string }>("/hotels", { tripId, areaId: area.body.id, name });
  expect(hotel.status).toBe(201);
  return hotel.body.id;
}

const plan = (stopId: string, activityId: string, body?: PlanBody) => ({ kind: "plan" as const, stopId, activityId, ...(body ? { body } : {}) });
const plannedAt = (view: RouteView, stopId: string, activityId: string) => view.stops.find((s) => s.id === stopId)!.planned.find((p) => p.id === activityId);
/** The day, start time and length a planned Idea has. */
const whenOf = (view: RouteView, stopId: string, activityId: string) => {
  const idea = plannedAt(view, stopId, activityId);
  return idea && [idea.day ?? null, idea.startTime ?? null, idea.durationMin ?? null];
};

async function addIdea(by: Awaited<ReturnType<typeof signIn>>, tripId: string, cityCode: string, title: string) {
  const idea = await by.api.post<{ id: string }>("/activities", { tripId, cityCode, title });
  expect(idea.status).toBe(201);
  return idea.body.id;
}

/** A refusal's status, code, message and details, the same shape from the module and over HTTP. */
const told = (e: AppError | null) => e && { status: e.status, code: e.code, message: e.message, details: e.details };
const answered = (res: Response) => ({ status: res.status, code: res.body.error.code, message: res.body.error.message, details: res.body.error.details });

beforeAll(async () => {
  h = await startHarness({ onError });
  owner = await signIn(h.app, "Edits Owner");
  editor = await signIn(h.app, "Edits Editor");
  viewer = await signIn(h.app, "Edits Viewer");
  stranger = await signIn(h.app, "Edits Stranger");
  await owner.api.post(`/invites/${h.ownerInvite}/accept`);
  const asEditor = await owner.api.post(`/trips/${TRIP}/invites`, { role: "editor" });
  await editor.api.post(`/invites/${asEditor.body.token}/accept`);
  const asViewer = await owner.api.post(`/trips/${TRIP}/invites`, { role: "viewer" });
  await viewer.api.post(`/invites/${asViewer.body.token}/accept`);
  // One Leg at the first Stop and one home, for the writes that change a Leg.
  const { stops, route: at } = await route();
  const there = await sendEdit(owner.api, requestFor(at.version, { kind: "addLeg", stopId: stops[0]!.id, body: flight }));
  expect(there.status).toBe(201);
  const home = await sendEdit(owner.api, requestFor(at.version + 1, { kind: "addHomeLeg", routeId: MAIN, body: flight }));
  expect(home.status).toBe(201);
  // Hotels for the writes that change a Stay, one of them on the first Stop's shortlist.
  inn = await addHotel(owner, TRIP, stops[0]!.city.code, "Edits Inn");
  lodge = await addHotel(owner, TRIP, stops[0]!.city.code, "Edits Lodge");
  elsewhere = await addHotel(owner, TRIP, stops[1]!.city.code, "Edits Elsewhere");
  const listed = await sendEdit(owner.api, requestFor(at.version + 2, setStay(stops[0]!.id, inn, { status: "shortlist" })));
  expect(listed.status).toBe(200);
  // Ideas for the writes that plan one.
  tea = await addIdea(owner, TRIP, stops[0]!.city.code, "Edits tea");
  walk = await addIdea(owner, TRIP, stops[0]!.city.code, "Edits walk");
  farIdea = await addIdea(owner, TRIP, stops[1]!.city.code, "Edits far away");
  const planned = await sendEdit(owner.api, requestFor(at.version + 3, plan(stops[0]!.id, tea)));
  expect(planned.status).toBe(200);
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

  it("over HTTP, and as a file to download, is not found for a stranger", async () => {
    for (const path of [`/routes/${MAIN}`, `/routes/${MAIN}/export.txt`, `/routes/${MAIN}/export.ics`]) {
      expect((await viewer.api.get(path)).status).toBe(200);
      expect(answered(await stranger.api.get(path))).toMatchObject({ status: 404, code: "not_found", message: "Route not found" });
    }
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

describe("route edits: Legs", () => {
  it("says which Leg it added, at a Stop and home", async () => {
    const before = await route();
    const { id: stopId } = before.stops[0]!;
    const there = await h.routeEdits.apply(editor, { kind: "addLeg", stopId, body: { ...flight, number: "THERE 1" } }, before.route.version);
    expect(before.stops[0]!.legs.some((l) => l.id === there.added)).toBe(false);
    expect(there.view.stops[0]!.legs.find((l) => l.id === there.added)).toMatchObject({ number: "THERE 1", status: "idea", from: { id: "WUH" }, to: { id: "PEK" } });
    const home = await h.routeEdits.apply(editor, { kind: "addHomeLeg", routeId: MAIN, body: { ...flight, number: "HOME 1" } }, there.view.route.version);
    expect(before.homeLegs.some((l) => l.id === home.added)).toBe(false);
    expect(home.view.homeLegs.find((l) => l.id === home.added)).toMatchObject({ number: "HOME 1", seq: before.homeLegs.at(-1)!.seq + 1 });
  });

  it("a Leg put before the last keeps how the Stop is reached", async () => {
    const before = await route();
    const stop = await h.routeEdits.apply(editor, addStop("OSA"), before.route.version);
    const stopId = stop.added!;
    const at = (view: RouteView) => view.stops.find((s) => s.id === stopId)!;
    const boat = await h.routeEdits.apply(editor, { kind: "addLeg", stopId, body: { ...flight, mode: "boat" } }, stop.view.route.version);
    expect(at(boat.view)).toMatchObject({ arriveMode: "boat", legs: [{ id: boat.added, seq: 0 }] });
    const { view, added } = await h.routeEdits.apply(editor, { kind: "addLeg", stopId, body: { ...flight, seq: 0 } }, boat.view.route.version);
    expect(at(view).arriveMode).toBe("boat");
    expect(at(view).legs.map((l) => [l.id, l.seq])).toEqual([[added, 0], [boat.added, 1]]);
  });

  it("leaves the other Legs where they are when someone else saves before a Leg goes in", async () => {
    const before = await route();
    const { version } = before.route;
    const stop = before.stops[1]!;
    expect(stop.legs.length).toBeGreaterThan(0);
    const race = landAfter(
      (query) => query === cypher("routes/meta", h.db.dialect),
      () => h.routeEdits.apply(owner, { kind: "patchStop", stopId: stop.id, body: { notes: "Saved first" } }, version),
    );
    const e = await refusal(h.routeEdits.apply(editor, { kind: "addLeg", stopId: stop.id, body: { ...flight, seq: 0 } }, version)).finally(race.stop);
    expect(race.landed()).toBe(true);
    expect(told(e)).toMatchObject({ status: 409, code: "version_conflict", details: { currentVersion: version + 1 } });
    expect((await route()).stops[1]!.legs).toEqual(stop.legs);
  });

  it("publishes one change for each write, directly and over HTTP", async () => {
    const make = {
      direct: async (write: RouteWrite, version: number) => ({ status: null, view: (await h.routeEdits.apply(editor, write, version)).view }),
      http: async (write: RouteWrite, version: number) => {
        const res = await sendEdit(editor.api, requestFor(version, write));
        return { status: res.status, view: res.body };
      },
    };
    for (const how of ["direct", "http"] as const) {
      const statuses: (number | null)[] = [];
      const step = async (view: RouteView, write: RouteWrite) => {
        const heard = listen(TRIP);
        const made = await make[how](write, view.route.version);
        heard.stop();
        expect([write.kind, heard.changes]).toEqual([write.kind, [{ kind: "route", routeId: MAIN, by: editor.id }]]);
        expect(made.view.route.version).toBe(view.route.version + 1);
        statuses.push(made.status);
        return made.view;
      };
      const start = await route();
      const stopId = start.stops[1]!.id;
      let view = await step(start, { kind: "addLeg", stopId, body: { ...flight, seq: 0 } });
      view = await step(view, { kind: "patchLeg", legId: view.stops[1]!.legs[0]!.id, body: { from: airport("YYZ"), to: airport("BKK") } });
      expect(view.stops[1]!.legs[0]).toMatchObject({ from: { id: "YYZ" }, to: { id: "BKK" } });
      view = await step(view, { kind: "deleteLeg", legId: view.stops[1]!.legs[0]!.id });
      view = await step(view, { kind: "addHomeLeg", routeId: MAIN, body: flight });
      view = await step(view, { kind: "patchLeg", legId: view.homeLegs.at(-1)!.id, body: { number: "HOME 2" } });
      expect(view.homeLegs.at(-1)!.number).toBe("HOME 2");
      view = await step(view, { kind: "deleteLeg", legId: view.homeLegs.at(-1)!.id });
      expect(view.homeLegs).toEqual(start.homeLegs);
      expect(statuses).toEqual(how === "http" ? [201, 200, 200, 201, 200, 200] : Array(6).fill(null));
    }
  });

  it("refuses a hub that doesn't exist", async () => {
    const before = await route();
    const { version } = before.route;
    const nowhere = airport("QQQ");
    const station: HubRef = { kind: "station", id: "PEK" };
    const legId = before.stops[0]!.legs[0]!.id;
    const writes: [RouteWrite, string][] = [
      [{ kind: "addLeg", stopId: before.stops[0]!.id, body: { ...flight, from: nowhere } }, 'Unknown airport "QQQ"'],
      [{ kind: "addHomeLeg", routeId: MAIN, body: { ...flight, to: nowhere } }, 'Unknown airport "QQQ"'],
      [{ kind: "patchLeg", legId, body: { to: nowhere } }, 'Unknown airport "QQQ"'],
      // An airport's id under the wrong kind is no Hub either.
      [{ kind: "patchLeg", legId, body: { from: station } }, 'Unknown station "PEK"'],
    ];
    for (const [write, message] of writes) {
      const e = told(await refusal(h.routeEdits.apply(editor, write, version)));
      expect(e).toMatchObject({ status: 400, code: "bad_request", message });
      expect(answered(await sendEdit(editor.api, requestFor(version, write)))).toEqual(e);
    }
    expect(await route()).toEqual(before);
  });

  it("a stale version wins over an unknown Hub when adding a Leg, and loses to it when changing one", async () => {
    const before = await route();
    const { version } = before.route;
    const body = { ...flight, from: airport("QQQ") };
    const stale = { status: 409, code: "version_conflict", details: { currentVersion: version } };
    const writes: [RouteWrite, object][] = [
      [{ kind: "addLeg", stopId: before.stops[0]!.id, body }, stale],
      [{ kind: "addHomeLeg", routeId: MAIN, body }, stale],
      [{ kind: "patchLeg", legId: before.stops[0]!.legs[0]!.id, body: { from: body.from } }, { status: 400, code: "bad_request", message: 'Unknown airport "QQQ"' }],
    ];
    for (const [write, expected] of writes) {
      expect(told(await refusal(h.routeEdits.apply(editor, write, version - 1)))).toMatchObject(expected);
      expect(answered(await sendEdit(editor.api, requestFor(version - 1, write)))).toMatchObject(expected);
    }
  });
});

describe("route edits: Stays", () => {
  it("refuses a hotel from another Trip as not found", async () => {
    const before = await route();
    const { version } = before.route;
    const { id: stopId, city } = before.stops[0]!;
    const missing = { status: 404, code: "not_found", message: "Hotel not found" };
    // One on another Trip of the editor's own, and one on a Trip they aren't on.
    for (const by of [editor, stranger]) {
      const trip = await by.api.post<{ id: string }>("/trips", { name: "Edits other hotels", startDate: "2027-09-01" });
      const hotelId = await addHotel(by, trip.body.id, city.code, "Edits Foreign");
      const good = setStay(stopId, hotelId, { status: "chosen" });
      // It is told before a bad body, and before a stale version.
      const bad = setStay(stopId, hotelId, { status: "bought" } as unknown as StayBody);
      for (const [write, at] of [[good, version], [bad, version], [good, version - 1]] as const) {
        expect(told(await refusal(h.routeEdits.apply(editor, write, at)))).toMatchObject(missing);
        expect(answered(await sendEdit(editor.api, requestFor(at, write)))).toMatchObject(missing);
      }
    }
    expect(await route()).toEqual(before);
  });

  it("refuses a hotel in another city", async () => {
    const before = await route();
    const { version } = before.route;
    const [first, second] = before.stops;
    const write = setStay(first!.id, elsewhere, { status: "chosen" });
    const e = told(await refusal(h.routeEdits.apply(editor, write, version)));
    expect(e).toMatchObject({ status: 400, code: "bad_request", message: `Edits Elsewhere is in ${second!.city.name}, not ${first!.city.name}` });
    expect(answered(await sendEdit(editor.api, requestFor(version, write)))).toEqual(e);
    // A stale version is told first.
    expect(told(await refusal(h.routeEdits.apply(editor, write, version - 1)))).toMatchObject({ status: 409, details: { currentVersion: version } });
    expect(await route()).toEqual(before);
  });

  it("a booking keeps the dates it had, and refuses check-out on or before check-in", async () => {
    const start = await route();
    const stop = start.stops[0]!;
    expect(stop.nights).toBeGreaterThan(0);
    // A new booking takes the Stop's dates.
    let { view } = await h.routeEdits.apply(editor, setStay(stop.id, inn, { status: "booked" }), start.route.version);
    expect(stayAt(view, stop.id, inn)).toMatchObject({ status: "booked", arrive: stop.arrive, depart: stop.depart });
    const own = { arrive: "2027-01-10", depart: "2027-01-12" };
    ({ view } = await h.routeEdits.apply(editor, setStay(stop.id, inn, { status: "booked", ...own, freeCancelUntil: "2027-01-05" }), view.route.version));
    ({ view } = await h.routeEdits.apply(editor, setStay(stop.id, inn, { status: "booked", rooms: 3 }), view.route.version));
    expect(stayAt(view, stop.id, inn)).toMatchObject({ status: "booked", rooms: 3, ...own, freeCancelUntil: "2027-01-05" });

    // Only one date is given, so it is held against the one the booking has.
    for (const body of [{ arrive: own.depart }, { arrive: "2027-01-13" }, { depart: own.arrive }]) {
      const write = setStay(stop.id, inn, { status: "booked", ...body });
      const e = told(await refusal(h.routeEdits.apply(editor, write, view.route.version)));
      expect(e).toMatchObject({ status: 400, code: "bad_request", message: "Check-out has to be after check-in" });
      expect(answered(await sendEdit(editor.api, requestFor(view.route.version, write)))).toEqual(e);
    }
    expect(await route()).toEqual({ ...view, role: "owner" });
  });

  it("choosing one hotel sends the Stop's other chosen hotel back to the shortlist", async () => {
    const before = await route();
    const { id: stopId } = before.stops[0]!;
    const first = await h.routeEdits.apply(editor, setStay(stopId, inn, { status: "chosen" }), before.route.version);
    expect(stayAt(first.view, stopId, inn)?.status).toBe("chosen");
    const second = await h.routeEdits.apply(editor, setStay(stopId, lodge, { status: "chosen" }), first.view.route.version);
    expect(second.added).toBeNull();
    expect([inn, lodge].map((id) => stayAt(second.view, stopId, id)?.status)).toEqual(["shortlist", "chosen"]);
    // Putting a hotel on the shortlist leaves the chosen one alone.
    const third = await h.routeEdits.apply(editor, setStay(stopId, inn, { status: "shortlist" }), second.view.route.version);
    expect([inn, lodge].map((id) => stayAt(third.view, stopId, id)?.status)).toEqual(["shortlist", "chosen"]);
  });

  it("leaves the chosen hotel alone when someone else saves before another is chosen", async () => {
    const start = await route();
    const { id: stopId } = start.stops[0]!;
    await h.routeEdits.apply(editor, setStay(stopId, lodge, { status: "chosen" }), start.route.version);
    const before = await route();
    const { version } = before.route;
    expect(stayAt(before, stopId, lodge)?.status).toBe("chosen");
    const race = landAfter(
      (query) => query === cypher("routes/meta", h.db.dialect),
      () => h.routeEdits.apply(owner, { kind: "patchStop", stopId, body: { notes: "Saved before the Stay" } }, version),
    );
    const e = await refusal(h.routeEdits.apply(editor, setStay(stopId, inn, { status: "chosen" }), version)).finally(race.stop);
    expect(race.landed()).toBe(true);
    expect(told(e)).toMatchObject({ status: 409, code: "version_conflict", details: { currentVersion: version + 1 } });
    expect((await route()).stops[0]!.stays).toEqual(before.stops[0]!.stays);
  });

  it("a missing Stay wins over a stale version on removeStay", async () => {
    const before = await route();
    const { version } = before.route;
    const write: RouteWrite = { kind: "removeStay", stopId: before.stops[0]!.id, hotelId: elsewhere };
    for (const at of [version, version - 1]) {
      const e = told(await refusal(h.routeEdits.apply(editor, write, at)));
      expect(e).toMatchObject({ status: 404, code: "not_found", message: "Stay not found" });
      expect(answered(await sendEdit(editor.api, requestFor(at, write)))).toEqual(e);
    }
    // The schema is checked before either.
    expect(told(await refusal(h.routeEdits.apply(editor, write)))).toMatchObject({ status: 400, message: "Invalid request" });
    expect(await route()).toEqual(before);
  });

  it("publishes one change for each write, directly and over HTTP", async () => {
    const { id: stopId } = (await route()).stops[1]!;
    const writes: RouteWrite[] = [setStay(stopId, elsewhere, { status: "chosen" }), { kind: "removeStay", stopId, hotelId: elsewhere }];
    for (const how of ["direct", "http"] as const) {
      for (const write of writes) {
        const { version } = (await route()).route;
        const heard = listen(TRIP);
        if (how === "direct") await h.routeEdits.apply(editor, write, version);
        else expect((await sendEdit(editor.api, requestFor(version, write))).status).toBe(200);
        heard.stop();
        expect([how, write.kind, heard.changes]).toEqual([how, write.kind, [{ kind: "route", routeId: MAIN, by: editor.id }]]);
        const after = await route();
        expect(after.route.version).toBe(version + 1);
        expect(stayAt(after, stopId, elsewhere)?.status).toBe(write.kind === "setStay" ? "chosen" : undefined);
      }
    }
  });
});

describe("route edits: a paid booking", () => {
  const dates = (view: RouteView, stopId: string, hotelId: string) => {
    const stay = stayAt(view, stopId, hotelId);
    return stay && { status: stay.status, rooms: stay.rooms ?? null, arrive: stay.arrive ?? null, depart: stay.depart ?? null, freeCancelUntil: stay.freeCancelUntil ?? null };
  };

  it("records a paid booking for a buyer who is now a viewer, with the booking's dates or none", async () => {
    const start = await route();
    const { id: stopId } = start.stops[0]!;
    await h.routeEdits.apply(editor, setStay(stopId, inn, { status: "chosen" }), start.route.version);
    const own = { arrive: "2027-01-10", depart: "2027-01-12" };
    const none = { arrive: null, depart: null };
    const cases: [string, string, Omit<StayBody, "version">, object][] = [
      [lodge, inn, { status: "booked", rooms: 2 }, { rooms: 2, ...none, freeCancelUntil: null }],
      [inn, lodge, { status: "booked", rooms: 1, ...own, freeCancelUntil: "2027-01-05" }, { rooms: 1, ...own, freeCancelUntil: "2027-01-05" }],
      // One date, or dates the wrong way round, count as none, whatever the Stay had before.
      [inn, lodge, { status: "booked", rooms: 1, arrive: own.arrive }, { rooms: 1, ...none, freeCancelUntil: null }],
      [inn, lodge, { status: "booked", rooms: 1, arrive: own.depart, depart: own.arrive }, { rooms: 1, ...none, freeCancelUntil: null }],
    ];
    for (const [hotelId, other, body, kept] of cases) {
      const { version } = (await route()).route;
      const heard = listen(TRIP);
      expect(await h.routeEdits.record(setStay(stopId, hotelId, body), viewer.id)).toBe("recorded");
      heard.stop();
      const after = await route();
      expect(dates(after, stopId, hotelId)).toEqual({ status: "booked", ...kept });
      expect(dates(after, stopId, other)).toMatchObject({ status: "shortlist", ...none });
      expect(after.route.version).toBe(version + 1);
      expect(heard.changes).toEqual([{ kind: "route", routeId: MAIN, by: "system" }]);
    }
  });

  it("answers gone for a Stop that doesn't exist, and publishes nothing", async () => {
    const before = await route();
    const heard = listen(TRIP);
    expect(await h.routeEdits.record(setStay("st-never-was", inn, { status: "booked" }), viewer.id)).toBe("gone");
    heard.stop();
    expect(heard.changes).toEqual([]);
    expect(await route()).toEqual(before);
  });

  it("tries again when someone else saves first", async () => {
    const before = await route();
    const { version } = before.route;
    const { id: stopId } = before.stops[0]!;
    const race = landAfter(
      (query) => query === cypher("routes/meta", h.db.dialect),
      () => h.routeEdits.apply(owner, { kind: "patchStop", stopId, body: { notes: "Saved before the booking" } }, version),
    );
    expect(await h.routeEdits.record(setStay(stopId, lodge, { status: "booked", rooms: 4 }), viewer.id).finally(race.stop)).toBe("recorded");
    expect(race.landed()).toBe(true);
    const after = await route();
    expect(after.route.version).toBe(version + 2);
    expect(after.stops[0]!.notes).toBe("Saved before the booking");
    expect(dates(after, stopId, lodge)).toMatchObject({ status: "booked", rooms: 4 });
  });

  it("gives up after 3 tries, and changes and publishes nothing", async () => {
    const before = await route();
    const { id: stopId } = before.stops[0]!;
    const real = h.db.query.bind(h.db);
    let tries = 0;
    // Every try finds that the Route has moved on.
    const spy = vi.spyOn(h.db, "query").mockImplementation(async (query, params, options) => {
      if (query !== cypher("stays/set", h.db.dialect)) return (await real(query, params, options)) as never[];
      tries += 1;
      return [];
    });
    const heard = listen(TRIP);
    const outcome = await h.routeEdits.record(setStay(stopId, inn, { status: "booked" }), viewer.id).finally(() => spy.mockRestore());
    heard.stop();
    expect([outcome, tries]).toEqual(["kept_changing", 3]);
    expect(heard.changes).toEqual([]);
    expect(await route()).toEqual(before);
  });

  it("is how a confirmed checkout books its Stay, which leaves the Route's live change to it", async () => {
    const { id: stopId } = (await route()).stops[0]!;
    const booking = { id: "bk-edits", tripId: TRIP, userId: viewer.id, provider: "demo", kind: "stay", status: "pending", stopId, routeId: MAIN, hotelId: inn, title: "Edits Inn", offerTitle: "Room", date: "2027-01-10", endDate: "2027-01-12", people: 3, amount: 100, currency: "CAD", freeCancelUntil: "2027-01-05" };
    const settle = async (record: Harness["routeEdits"]["record"]) => {
      const notify = vi.fn();
      const warn = vi.fn();
      const ctx = {
        repos: { bookingRecords: { get: async () => booking, update: async () => {} } },
        routeEdits: { record },
        notices: { send: async () => ({ status: "sent" }) },
        notify,
        log: { warn },
      };
      const settler = createBookingSettler(ctx as unknown as Parameters<typeof createBookingSettler>[0], { id: "demo", name: "Demo Tours" } as BookingProvider);
      const heard = listen(TRIP);
      expect(await settler.apply({ type: "confirmed", bookingId: booking.id, sessionId: null, reference: "R1" } as Parameters<typeof settler.apply>[0])).toBe("applied");
      heard.stop();
      expect(notify.mock.calls).toEqual([[TRIP, { kind: "activities" }, "system"]]);
      return { heard: heard.changes, warnings: warn.mock.calls };
    };

    expect(await settle(h.routeEdits.record)).toEqual({ heard: [{ kind: "route", routeId: MAIN, by: "system" }], warnings: [] });
    expect(dates(await route(), stopId, inn)).toEqual({ status: "booked", rooms: 2, arrive: booking.date, depart: booking.endDate, freeCancelUntil: booking.freeCancelUntil });
    expect(await settle(async () => "gone")).toEqual({ heard: [], warnings: [] });
    expect(await settle(async () => "kept_changing")).toEqual({
      heard: [],
      warnings: [[{ bookingId: booking.id }, "booking: the route kept changing, so the stay wasn't marked booked"]],
    });
  });
});

describe("route edits: plans", () => {
  it("plans without a version and leaves the Route's version alone", async () => {
    const before = await route();
    const { version } = before.route;
    const { id: stopId } = before.stops[0]!;
    const unplan: RouteWrite = { kind: "unplan", stopId, activityId: walk };
    expect(plannedAt(before, stopId, walk)).toBeUndefined();
    // A version given anyway counts for nothing, even a stale one.
    for (const at of [undefined, version, version - 1]) {
      const planned = await h.routeEdits.apply(editor, plan(stopId, walk), at);
      expect(whenOf(planned.view, stopId, walk)).toEqual([null, null, null]);
      expect([planned.added, planned.view.route.version]).toEqual([null, version]);
      const gone = await h.routeEdits.apply(editor, unplan, at);
      expect(plannedAt(gone.view, stopId, walk)).toBeUndefined();
      expect([gone.added, gone.view.route.version]).toEqual([null, version]);
    }
    expect(await route()).toEqual(before);
  });

  it("a field left out keeps its value and null clears it, by HTTP and directly", async () => {
    const { id: stopId } = (await route()).stops[0]!;
    const make = {
      direct: async (body: PlanBody) => (await h.routeEdits.apply(editor, plan(stopId, walk, body))).view,
      http: async (body: PlanBody) => {
        const res = await sendEdit(editor.api, requestFor(0, plan(stopId, walk, body)));
        expect(res.status).toBe(200);
        return res.body;
      },
    };
    for (const how of ["direct", "http"] as const) {
      const steps: [PlanBody, (string | number | null)[]][] = [
        [{ day: 2, startTime: "10:00", durationMin: 60 }, [2, "10:00", 60]],
        [{ startTime: null }, [2, null, 60]],
        [{ startTime: "11:30" }, [2, "11:30", 60]],
        [{ day: null }, [null, "11:30", 60]],
        [{ day: 1, durationMin: null }, [1, "11:30", null]],
        [{}, [1, "11:30", null]],
      ];
      for (const [body, when] of steps) expect([how, body, whenOf(await make[how](body), stopId, walk)]).toEqual([how, body, when]);
      await h.routeEdits.apply(editor, { kind: "unplan", stopId, activityId: walk });
    }
  });

  it("a field given as undefined keeps its value, like one left out", async () => {
    const { id: stopId } = (await route()).stops[0]!;
    await h.routeEdits.apply(editor, plan(stopId, walk, { day: 2, startTime: "10:00", durationMin: 60 }));
    const { view } = await h.routeEdits.apply(editor, plan(stopId, walk, { day: undefined, startTime: undefined, durationMin: undefined }));
    expect(whenOf(view, stopId, walk)).toEqual([2, "10:00", 60]);
    const mixed = await h.routeEdits.apply(editor, plan(stopId, walk, { day: undefined, startTime: null }));
    expect(whenOf(mixed.view, stopId, walk)).toEqual([2, null, 60]);
    await h.routeEdits.apply(editor, { kind: "unplan", stopId, activityId: walk });
  });

  it("plans when the request has no body, and keeps what is stored", async () => {
    const { id: stopId } = (await route()).stops[0]!;
    const url = `/stops/${stopId}/plans/${walk}`;
    const headers = { authorization: `Bearer ${editor.token}` };
    const first = await h.app.inject({ method: "PUT", url, headers });
    expect([first.statusCode, whenOf(first.json(), stopId, walk)]).toEqual([200, [null, null, null]]);
    await h.routeEdits.apply(editor, plan(stopId, walk, { day: 2, startTime: "10:00" }));
    // A body of null counts as none.
    for (const body of [{ headers }, { headers: { ...headers, "content-type": "application/json" }, payload: "null" }]) {
      const again = await h.app.inject({ method: "PUT", url, ...body });
      expect([again.statusCode, whenOf(again.json(), stopId, walk)]).toEqual([200, [2, "10:00", null]]);
    }
    await h.routeEdits.apply(editor, { kind: "unplan", stopId, activityId: walk });
  });

  it("refuses an Idea from another city", async () => {
    const before = await route();
    const write = plan(before.stops[0]!.id, farIdea, { day: 1 });
    const heard = listen(TRIP);
    const e = told(await refusal(h.routeEdits.apply(editor, write)));
    expect(e).toMatchObject({ status: 400, code: "bad_request", message: "That activity is in a different city from this stop" });
    expect(answered(await sendEdit(editor.api, requestFor(0, write)))).toEqual(e);
    heard.stop();
    expect(heard.changes).toEqual([]);
    expect(await route()).toEqual(before);
  });

  it("refuses an Idea from another Trip as not found", async () => {
    const before = await route();
    const { id: stopId, city } = before.stops[0]!;
    // One on another Trip of the editor's own, and one on a Trip they aren't on.
    for (const by of [editor, stranger]) {
      const trip = await by.api.post<{ id: string }>("/trips", { name: "Edits other Ideas", startDate: "2027-09-01" });
      const activityId = await addIdea(by, trip.body.id, city.code, "Edits foreign Idea");
      // It is told before a bad body.
      for (const write of [plan(stopId, activityId), plan(stopId, activityId, { startTime: "9am" })]) {
        const e = told(await refusal(h.routeEdits.apply(editor, write)));
        expect(e).toMatchObject({ status: 404, code: "not_found", message: "Activity not found" });
        expect(answered(await sendEdit(editor.api, requestFor(0, write)))).toEqual(e);
      }
    }
    expect(await route()).toEqual(before);
  });

  it("refuses a bad time before a city that doesn't match", async () => {
    const before = await route();
    const write = plan(before.stops[0]!.id, farIdea, { startTime: "9am" });
    const e = told(await refusal(h.routeEdits.apply(editor, write)));
    expect(e).toMatchObject({ status: 400, code: "bad_request", message: "Invalid request", details: { fieldErrors: { startTime: ["Use a 24-hour time like 09:30"] } } });
    expect(answered(await sendEdit(editor.api, requestFor(0, write)))).toEqual(e);
    expect(await route()).toEqual(before);
  });

  it("publishes one change for each write, directly and over HTTP", async () => {
    const { id: stopId } = (await route()).stops[0]!;
    const writes: RouteWrite[] = [plan(stopId, walk, { day: 1 }), { kind: "unplan", stopId, activityId: walk }];
    for (const how of ["direct", "http"] as const) {
      for (const write of writes) {
        const heard = listen(TRIP);
        if (how === "direct") await h.routeEdits.apply(editor, write);
        else expect((await sendEdit(editor.api, requestFor(0, write))).status).toBe(200);
        heard.stop();
        expect([how, write.kind, heard.changes]).toEqual([how, write.kind, [{ kind: "route", routeId: MAIN, by: editor.id }]]);
        expect(plannedAt(await route(), stopId, walk)?.day).toBe(write.kind === "plan" ? 1 : undefined);
      }
    }
  });
});

describe("route edits: a Member action", () => {
  let asOwner: MemberSession;
  beforeAll(async () => {
    asOwner = await h.members.as({ id: owner.id, name: "Edits Owner" });
    // The demo account is a viewer on the demo Trip once someone opens the demo. Here it is an editor on this one, so
    // only its being the demo account can refuse it.
    expect((await client(h.app).post("/auth/demo")).status).toBe(200);
    await h.db.query("MATCH (u:User {id: $userId}), (t:Trip {id: $tripId}) MERGE (u)-[m:MEMBER_OF]->(t) SET m.role = 'editor'", { userId: DEMO_USER_ID, tripId: TRIP });
  });

  /** Counts the in-process requests `work` makes. */
  async function requestsDuring<T>(work: () => Promise<T>): Promise<{ result: T; requests: number }> {
    const inject = vi.spyOn(h.app, "inject");
    try {
      const result = await work();
      return { result, requests: inject.mock.calls.length };
    } finally {
      inject.mockRestore();
    }
  }

  it("a Member action makes no in-process request for a Route write", async () => {
    const before = await route();
    const { result, requests } = await requestsDuring(async () => {
      const view = await asOwner.route(MAIN);
      return asOwner.setNights(view.stops[0]!.id, 2, "latest");
    });
    expect(requests).toBe(0);
    expect(result.version).toBe(before.route.version + 1);
    expect((await route()).stops[0]!.nights).toBe(2);
  });

  it("makes none for a Leg, a Stay on an existing hotel or a plan either", async () => {
    const { id: stopId } = (await route()).stops[0]!;
    const { result, requests } = await requestsDuring(async () => {
      const leg = await asOwner.addLeg(stopId, { ...flight, number: "QUIET 1" }, "latest");
      const stay = await asOwner.putStay(stopId, lodge, { status: "shortlist" }, "latest");
      const planned = await asOwner.plan(stopId, walk, { day: 1 });
      return { leg, stay, planned };
    });
    expect(requests).toBe(0);
    expect(result.leg.view.stops[0]!.legs.find((l) => l.id === result.leg.legId)?.number).toBe("QUIET 1");
    expect(stayAt(result.stay.view, stopId, lodge)?.status).toBe("shortlist");
    expect(plannedAt(result.planned.view, stopId, walk)?.day).toBe(1);
    await asOwner.removeLeg(stopId, result.leg.legId, "latest");
    await asOwner.removeStay(stopId, lodge, "latest");
    await asOwner.unplan(stopId, walk);
  });

  it("write: makes one Route write at the version given, and says what it added", async () => {
    const before = await route();
    const { version } = before.route;
    const { id: stopId } = before.stops[0]!;
    const { result: leg, requests } = await requestsDuring(() => asOwner.write({ kind: "addLeg", stopId, body: { ...flight, number: "WRITE 1" } }, { version }));
    expect(requests).toBe(0);
    expect(leg.version).toBe(version + 1);
    expect(leg.view.stops[0]!.legs.find((l) => l.id === leg.added)?.number).toBe("WRITE 1");
    const home = await asOwner.write({ kind: "addHomeLeg", routeId: MAIN, body: { ...flight, number: "WRITE 2" } }, { version: version + 1 });
    expect(home.view.homeLegs.find((l) => l.id === home.added)?.number).toBe("WRITE 2");
    // A Leg is found by its own id, at a Stop or home.
    for (const legId of [leg.added!, home.added!]) {
      const removed = await asOwner.write({ kind: "deleteLeg", legId }, "latest");
      expect(removed.added).toBeNull();
    }
    const after = await route();
    expect(after.stops[0]!.legs).toEqual(before.stops[0]!.legs);
    expect(after.homeLegs).toEqual(before.homeLegs);
  });

  it("write: a version that has moved on is a conflict, and with \"latest\" it is tried once more", async () => {
    const before = await route();
    const { version } = before.route;
    const [first, second] = before.stops;
    const stale = await refusal(asOwner.write(nights(first!.id, 9), { version: version - 1 }));
    expect(stale).toMatchObject({ name: "MemberActionError", kind: "conflict", details: { currentVersion: version } });
    expect(await route()).toEqual(before);
    const race = landAfter(
      (query) => query === cypher("routes/meta", h.db.dialect),
      () => h.routeEdits.apply(editor, nights(second!.id, second!.nights + 1), version),
    );
    const { view } = await asOwner.write(nights(first!.id, first!.nights + 1), "latest").finally(race.stop);
    expect(race.landed()).toBe(true);
    expect(view.route.version).toBe(version + 2);
    expect(view.stops.slice(0, 2).map((s) => s.nights)).toEqual([first!.nights + 1, second!.nights + 1]);
  });

  it("write: a plan and an unplan make no version check", async () => {
    const { id: stopId } = (await route()).stops[0]!;
    const planned = await asOwner.write(plan(stopId, walk, { day: 2 }), { version: 0 });
    expect(plannedAt(planned.view, stopId, walk)?.day).toBe(2);
    const unplanned = await asOwner.write({ kind: "unplan", stopId, activityId: walk }, { version: 0 });
    expect(plannedAt(unplanned.view, stopId, walk)).toBeUndefined();
  });

  it("write: says when the Route, Stop, Leg or Stay is gone", async () => {
    const before = await route();
    const { id: stopId } = before.stops[0]!;
    const at = { version: before.route.version };
    expect(await refusal(asOwner.write({ kind: "reorder", routeId: "route-never-was", stopIds: [stopId] }, at))).toMatchObject({ kind: "gone", status: 404 });
    expect(await refusal(asOwner.write({ kind: "deleteStop", stopId: "stop-never-was" }, at))).toMatchObject({ kind: "gone", status: 404 });
    expect(await refusal(asOwner.write(plan("stop-never-was", walk), at))).toMatchObject({ kind: "gone", status: 404 });
    expect(await refusal(asOwner.write({ kind: "deleteLeg", legId: "leg-never-was" }, at))).toMatchObject({ kind: "not_found", status: 404, message: "Leg not found" });
    expect(await refusal(asOwner.write({ kind: "removeStay", stopId, hotelId: elsewhere }, at))).toMatchObject({ kind: "not_found", status: 404, message: "That hotel is no longer on the stop." });
    const asStranger = await h.members.as({ id: stranger.id, name: "Edits Stranger" });
    expect(await refusal(asStranger.write({ kind: "deleteLeg", legId: before.homeLegs[0]!.id }, at))).toMatchObject({ kind: "not_found", message: "Leg not found" });
    expect(await route()).toEqual(before);
  });

  it.each<[string, () => Member, string]>([
    ["a viewer", () => ({ id: viewer.id, name: "Edits Viewer" }), "This needs the editor role on the trip"],
    ["the demo account", () => ({ id: DEMO_USER_ID, name: "Demo viewer" }), "The demo account is read-only"],
    ["an editor marked as the demo", () => ({ id: editor.id, name: "Edits Editor", isDemo: true }), "The demo account is read-only"],
  ])("refuses %s as forbidden, with no in-process request, and writes nothing", async (_who, who, message) => {
    const before = await route();
    const session = await h.members.as(who());
    const heard = listen(TRIP);
    const { result, requests } = await requestsDuring(() => refusal(session.setNights(before.stops[0]!.id, 9, "latest")));
    heard.stop();
    expect(result as MemberActionError | null).toMatchObject({ name: "MemberActionError", kind: "forbidden", status: 403, message });
    expect(requests).toBe(0);
    expect(await route()).toEqual(before);
    expect(heard.changes).toEqual([]);
  });
});

describe("route edits: a Member action the database fails", () => {
  const boom = new Error("boom from the database");

  /** Makes the database fail once, on the next query `name`, while `work` runs. */
  async function failing<T>(name: string, work: () => Promise<T>): Promise<T> {
    onError.mockClear();
    const real = h.db.query.bind(h.db);
    let failed = false;
    const spy = vi.spyOn(h.db, "query").mockImplementation(async (query, params, options) => {
      if (!failed && query === cypher(name, h.db.dialect)) {
        failed = true;
        throw boom;
      }
      return (await real(query, params, options)) as never[];
    });
    try {
      return await work();
    } finally {
      spy.mockRestore();
      expect(failed).toBe(true);
    }
  }

  it.each<[string, string, string, (session: MemberSession, stopId: string) => Promise<unknown>]>([
    ["a Route write", "stops/patch", "route-write:patchStop", (session, stopId) => session.setNights(stopId, 5, "latest")],
    ["a Route view", "routes/load", "route-view", (session) => session.route(MAIN)],
  ])("%s: reports the error, and tells the caller only that something went wrong", async (_what, query, where, work) => {
    const before = await route();
    const session = await h.members.as({ id: owner.id, name: "Edits Owner" });
    const logged = vi.spyOn(h.app.log, "error");
    const e = await failing(query, () => refusal(work(session, before.stops[0]!.id)));
    expect(e).toBeInstanceOf(AppError);
    expect(told(e)).toEqual({ status: 500, code: "internal", message: "Something went wrong", details: undefined });
    expect(e!.message).not.toContain("boom");
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError.mock.calls[0]![0]).toBe(boom);
    expect(onError.mock.calls[0]![1]).toEqual({ method: "MEMBER", route: where });
    // The log line says which write failed.
    expect(logged).toHaveBeenCalledWith({ err: boom, method: "MEMBER", route: where }, "unhandled error");
    logged.mockRestore();
    expect(await route()).toEqual(before);
  });

  it("Trip setup stores that something went wrong, never the database's own message", async () => {
    const setup = { cityCodes: ["TYO"], countries: ["JP"], notes: "", interests: ["food"], pace: "balanced", plan: true };
    const trip = await owner.api.post<{ id: string }>("/trips", { name: "Edits setup", startDate: "2027-05-01", latestReturn: "2027-05-15", travellers: 2, setup });
    expect(trip.status).toBe(201);
    const run = await failing("stops/add", () => owner.api.post(`/trips/${trip.body.id}/setup`));
    expect(run.status).toBe(500);
    const stored = await owner.api.get<TripSetupStatus>(`/trips/${trip.body.id}/setup`);
    expect(stored.body.state).toBe("failed");
    expect(stored.text).toContain("Something went wrong");
    expect(run.text + stored.text).not.toContain("boom");
    expect(onError).toHaveBeenCalledTimes(1);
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
    const badLeg = { kind: "patchLeg", legId: before.stops[0]!.legs[0]!.id, body: { mode: "rocket" } } as unknown as RouteWrite;
    const badHome = { kind: "patchLeg", legId: before.homeLegs[0]!.id, body: { mode: "rocket" } } as unknown as RouteWrite;
    const badStay = setStay(stopId, inn, { status: "bought" } as unknown as StayBody);
    const badPlan = plan(stopId, walk, { startTime: "9am" });
    for (const [write, what] of [[bad, "Route"], [badStop, "Stop"], [badLeg, "Leg"], [badHome, "Leg"], [badStay, "Stop"], [badPlan, "Stop"]] as const) {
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
        ["POST", `/stops/${stopId}/legs`],
        ["POST", `/routes/${MAIN}/home-legs`],
        ["PATCH", `/legs/${before.stops[0]!.legs[0]!.id}`],
        ["PUT", `/stops/${stopId}/stays/${inn}`],
        ["PUT", `/stops/${stopId}/plans/${walk}`],
      ] as const) {
        // A plan needs no body, and null counts as none.
        if (payload === "null" && url.includes("/plans/")) continue;
        const res = await h.app.inject({ method, url, payload, headers: { authorization: `Bearer ${editor.token}`, "content-type": "application/json" } });
        expect([method, url, payload, res.statusCode, res.json().error.code, res.json().error.message]).toEqual([method, url, payload, 400, "bad_request", "Invalid request"]);
      }
    }
    expect(await route()).toEqual(before);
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

  const LEG_KINDS: [string, (view: RouteView) => RouteWrite][] = [
    ["addLeg", (v) => ({ kind: "addLeg", stopId: v.stops[0]!.id, body: { ...flight, seq: 0 } })],
    ["addHomeLeg", () => ({ kind: "addHomeLeg", routeId: MAIN, body: flight })],
    ["patchLeg", (v) => ({ kind: "patchLeg", legId: v.stops[0]!.legs[0]!.id, body: { priceCad: 1, from: airport("YYZ") } })],
    ["patchLeg on a Leg home", (v) => ({ kind: "patchLeg", legId: v.homeLegs[0]!.id, body: { priceCad: 1, from: airport("YYZ") } })],
    ["deleteLeg", (v) => ({ kind: "deleteLeg", legId: v.stops[0]!.legs[0]!.id })],
    ["deleteLeg on a Leg home", (v) => ({ kind: "deleteLeg", legId: v.homeLegs[0]!.id })],
  ];

  const STAY_KINDS: [RouteWrite["kind"], (view: RouteView) => RouteWrite][] = [
    ["setStay", (v) => setStay(v.stops[0]!.id, lodge, { status: "chosen", rooms: 9 })],
    ["removeStay", (v) => ({ kind: "removeStay", stopId: v.stops[0]!.id, hotelId: inn })],
  ];

  /** These take no version, so none can be stale. */
  const PLAN_KINDS: [RouteWrite["kind"], (view: RouteView) => RouteWrite][] = [
    ["plan", (v) => plan(v.stops[0]!.id, walk, { day: 1 })],
    ["unplan", (v) => ({ kind: "unplan", stopId: v.stops[0]!.id, activityId: tea })],
  ];

  it.each([...STOP_KINDS, ...LEG_KINDS, ...STAY_KINDS, ...PLAN_KINDS])("%s: HTTP and the module refuse a viewer and a stranger alike", async (_kind, make) => {
    const before = await route();
    const { version } = before.route;
    const write = make(before);

    const viewed = told(await refusal(h.routeEdits.apply(viewer, write, version)));
    expect(viewed).toMatchObject({ status: 403, code: "forbidden", message: "This needs the editor role on the trip" });
    expect(answered(await sendEdit(viewer.api, requestFor(version, write)))).toEqual(viewed);

    const unknown = told(await refusal(h.routeEdits.apply(stranger, write, version)));
    expect(unknown).toMatchObject({ status: 404, code: "not_found" });
    expect(answered(await sendEdit(stranger.api, requestFor(version, write)))).toEqual(unknown);

    expect(await route()).toEqual(before);
  });

  it.each([...STOP_KINDS, ...LEG_KINDS, ...STAY_KINDS])("%s: HTTP and the module refuse a stale version alike", async (_kind, make) => {
    const before = await route();
    const { version } = before.route;
    const write = make(before);

    const stale = told(await refusal(h.routeEdits.apply(editor, write, version - 1)));
    expect(stale).toMatchObject({ status: 409, code: "version_conflict", details: { currentVersion: version } });
    expect(answered(await sendEdit(editor.api, requestFor(version - 1, write)))).toEqual(stale);

    expect(await route()).toEqual(before);
  });
});

describe("route edits: a Member action on a Leg last seen somewhere", () => {
  it("says a Leg gone at the same version is no longer there, at a Stop or home", async () => {
    const asOwner = await h.members.as({ id: owner.id, name: "Edits Owner" });
    const start = await route();
    const { id: stopId } = start.stops[0]!;
    const atStop = await asOwner.write({ kind: "addLeg", stopId, body: { ...flight, number: "GONE 1" } }, "latest");
    const home = await asOwner.write({ kind: "addHomeLeg", routeId: MAIN, body: { ...flight, number: "GONE 2" } }, "latest");
    // Straight from the database, so the Route's version stays as it is.
    await h.db.query("MATCH (l:Leg) WHERE l.id IN $ids DETACH DELETE l", { ids: [atStop.added, home.added] });
    const before = await route();
    expect(before.route.version).toBe(home.version);
    const at = { version: home.version };
    for (const [legId, where, message] of [
      [atStop.added!, stopId, "That leg is no longer on the stop."],
      [home.added!, { home: MAIN }, "That leg is no longer on the route."],
    ] as const) {
      const writes: RouteWrite[] = [{ kind: "patchLeg", legId, body: { number: "NEVER" } }, { kind: "deleteLeg", legId }];
      for (const write of writes) {
        expect(await refusal(asOwner.write(write, at, where))).toMatchObject({ name: "MemberActionError", kind: "not_found", status: 404, message });
        // The Route moved on: a conflict comes first.
        expect(await refusal(asOwner.write(write, { version: home.version - 1 }, where))).toMatchObject({ kind: "conflict", status: 409 });
      }
    }
    expect(await refusal(asOwner.write({ kind: "deleteLeg", legId: atStop.added! }, at, "stop-never-was"))).toMatchObject({ kind: "gone", message: "That stop is no longer on the route." });
    expect(await route()).toEqual(before);
  });
});
