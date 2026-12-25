/**
 * What each Member action asks the API for: the method, the path and the body of its in-process requests, and what it
 * makes of the answers. The app behind them is faked, so there is no database (members.test.ts runs the real one).
 */
import type { FoundPlace, LibraryActivity, RouteView } from "@gadaboo/contracts";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMemberActions, type MemberActionsContext, type MemberSession } from "../src/services/members";

/** An answer: a body with a 200, or nothing at all with a 204. */
type Answers = Record<string, unknown>;

const NOTHING = Symbol("204");
const inject = vi.fn<MemberActionsContext["inject"]>();
const pinFound = vi.fn(async () => true);
const apply = vi.fn(async () => ({ view, added: null }));

const idea = (over: Partial<LibraryActivity> = {}) => ({ id: "a/1", title: "Tea", cityName: "Kyoto", url: null, ...over }) as LibraryActivity;
const view = { route: { id: "r1", tripId: "t/1", version: 3 }, trip: { id: "t/1" }, stops: [{ id: "s1", city: { code: "UKY" }, stays: [] }], homeLegs: [] } as unknown as RouteView;

const actions = createMemberActions({
  auth: { issue: async () => "a-token" },
  inject,
  repos: {
    access: { stopRole: async () => ({ routeId: "r1", role: "owner" }) },
    activities: { get: async () => idea() },
  },
  routeEdits: { view: async () => view, apply },
  places: { pinFound },
  notify: () => undefined,
  live: { hold: (work: () => Promise<unknown>) => work() },
  log: { warn: () => undefined },
  reportError: () => undefined,
} as unknown as MemberActionsContext);

let me: MemberSession;

/** Answers by method and path. Anything else is a 404, as an endpoint that isn't there is. */
function answer(answers: Answers) {
  inject.mockImplementation(async ({ method, url }) => {
    const key = `${method} ${String(url)}`;
    if (!(key in answers)) return { statusCode: 404, body: "", json: () => ({ error: { code: "not_found", message: `No answer for ${key}` } }) };
    const body = answers[key];
    if (body === NOTHING) return { statusCode: 204, body: "", json: () => JSON.parse("") as unknown };
    return { statusCode: 200, body: JSON.stringify(body), json: () => body };
  });
}
/** Every request so far: its method, its path and, when it has one, its body. */
const sent = () => inject.mock.calls.map(([{ headers: _headers, ...request }]) => request);

beforeEach(async () => {
  vi.clearAllMocks();
  me = await actions.as({ id: "u1", name: "Ana" });
});

describe("what a Member action asks for", () => {
  it("reads as the Member", async () => {
    const reads = [
      [() => me.trip("t/1"), "/trips/t%2F1"],
      [() => me.ideas("t/1"), "/trips/t%2F1/activities"],
      [() => me.legPrivate("l/1"), "/legs/l%2F1/private"],
      // A path of the caller's own goes as it is.
      [() => me.read("/paths?from=TYO&to=A,B"), "/paths?from=TYO&to=A,B"],
    ] as const;
    for (const [ask, url] of reads) {
      inject.mockClear();
      answer({ [`GET ${url}`]: { its: url } });
      expect(await ask()).toEqual({ its: url });
      expect(inject.mock.calls).toEqual([[{ method: "GET", url, headers: { authorization: "Bearer a-token" } }]]);
    }
  });

  it("makes a Route", async () => {
    answer({ "POST /trips/t%2F1/routes": view });
    expect(await me.createRoute("t/1", { name: "Slow", tags: ["older"] })).toBe(view);
    expect(sent()).toStrictEqual([{ method: "POST", url: "/trips/t%2F1/routes", payload: { name: "Slow", tags: ["older"] } }]);
  });

  it("adds a new Idea with what the Found place has, then its note", async () => {
    const link = "https://example.com/tea";
    answer({ "GET /cities/UKY/activities?tripId=t%2F1": [idea({ title: "Another" })], "POST /activities": idea(), "POST /activities/a%2F1/comments": [] });
    const found = { website: link, eventDate: "2027-05-20" } as FoundPlace;
    expect(await me.addIdea("t/1", { cityCode: "UKY", title: "Tea", found, note: `  ${"n".repeat(300)}` })).toEqual({
      activityId: "a/1", title: "Tea", cityName: "Kyoto", existed: false, filled: false, pin: null,
    });
    expect(sent()).toStrictEqual([
      { method: "GET", url: "/cities/UKY/activities?tripId=t%2F1" },
      { method: "POST", url: "/activities", payload: { cityCode: "UKY", title: "Tea", tripId: "t/1", website: link, ticketUrl: null, reserveUrl: null, when: { on: "2027-05-20" } } },
      { method: "POST", url: "/activities/a%2F1/comments", payload: { text: "n".repeat(280) } },
    ]);
  });

  it("adds no note when there are no words in it", async () => {
    answer({ "GET /cities/UKY/activities?tripId=t%2F1": [], "POST /activities": idea() });
    await me.addIdea("t/1", { cityCode: "UKY", title: "Tea", note: "  " });
    expect(sent().map((r) => r.url)).toEqual(["/cities/UKY/activities?tripId=t%2F1", "/activities"]);
  });

  it("fills only the gaps of the Same idea", async () => {
    answer({ "GET /cities/UKY/activities?tripId=t%2F1": [idea({ website: "https://mine.example.com" })], "PATCH /activities/a%2F1": idea() });
    const found = { website: "https://theirs.example.com", ticketUrl: "https://example.com/tickets", eventDate: "2027-05-20" } as FoundPlace;
    expect(await me.addIdea("t/1", { cityCode: "UKY", title: "tea!", url: "https://example.com/post", found })).toMatchObject({ existed: true, filled: true, pin: null });
    expect(sent()[1]).toStrictEqual({
      method: "PATCH",
      url: "/activities/a%2F1",
      payload: { url: "https://example.com/post", ticketUrl: "https://example.com/tickets", when: { on: "2027-05-20" } },
    });
  });

  it("asks for an empty change before it pins an Idea with no gaps", async () => {
    answer({ "PATCH /activities/a%2F1": idea() });
    expect(await me.fillIdea("t/1", "a/1", { lat: 35, lon: 135, placeStatus: "placed" } as FoundPlace)).toMatchObject({ filled: false, pin: "placed" });
    expect(sent()).toStrictEqual([{ method: "PATCH", url: "/activities/a%2F1", payload: {} }]);
    expect(pinFound).toHaveBeenCalledTimes(1);
  });

  it("finds a hotel, or adds it in its Area, found or added", async () => {
    const hotels = "GET /trips/t%2F1/hotels?city=UKY";
    const areas = "GET /cities/UKY/areas?tripId=t%2F1";
    const reads = [{ method: "GET", url: "/trips/t%2F1/hotels?city=UKY" }, { method: "GET", url: "/cities/UKY/areas?tripId=t%2F1" }];
    const stay = () => me.setStay("s1", { name: "Inn", areaName: "Gion", priceCadPerNight: 90 }, { status: "chosen" }, "latest");
    const addHotel = (areaId: string) => ({ method: "POST", url: "/hotels", payload: { name: "Inn", priceCadPerNight: 90, tripId: "t/1", areaId } });

    answer({ [hotels]: [{ id: "h1", name: "INN" }] });
    expect((await stay()).hotelId).toBe("h1");
    expect(sent()).toStrictEqual(reads.slice(0, 1));

    inject.mockClear();
    answer({ [hotels]: [], [areas]: [{ id: "ar1", name: "gion" }], "POST /hotels": { id: "h2" } });
    expect((await stay()).hotelId).toBe("h2");
    expect(sent()).toStrictEqual([...reads, addHotel("ar1")]);

    inject.mockClear();
    answer({ [hotels]: [], [areas]: [], "POST /areas": { id: "ar2" }, "POST /hotels": { id: "h3" } });
    expect((await stay()).hotelId).toBe("h3");
    expect(sent()).toStrictEqual([...reads, { method: "POST", url: "/areas", payload: { tripId: "t/1", cityCode: "UKY", name: "Gion" } }, addHotel("ar2")]);
  });

  it("adds an Area", async () => {
    answer({ "POST /areas": { id: "ar1" } });
    expect(await me.addArea("t/1", { cityCode: "UKY", name: "Gion", vibes: ["quiet"] })).toEqual({ id: "ar1" });
    expect(sent()).toStrictEqual([{ method: "POST", url: "/areas", payload: { cityCode: "UKY", name: "Gion", vibes: ["quiet"], tripId: "t/1" } }]);
  });

  it("changes the Trip's settings", async () => {
    answer({ "PATCH /trips/t%2F1": { id: "t/1" } });
    expect(await me.patchTrip("t/1", { budgetPerPerson: 4000 })).toEqual({ id: "t/1" });
    expect(sent()).toStrictEqual([{ method: "PATCH", url: "/trips/t%2F1", payload: { budgetPerPerson: 4000 } }]);
  });

  it("splits a receipt between everyone on the ledger, and adds none for someone who isn't on it", async () => {
    const receipt = { title: "Dinner", amount: 60, currency: "CAD", date: "2027-05-10", category: "food" } as const;
    answer({ "GET /trips/t%2F1/expenses": { people: [{ id: "u1" }, { id: "u2" }] }, "POST /trips/t%2F1/expenses": { id: "e1" } });
    expect(await me.addSharedExpense("t/1", receipt)).toEqual({ expenseId: "e1" });
    expect(sent()).toStrictEqual([
      { method: "GET", url: "/trips/t%2F1/expenses" },
      { method: "POST", url: "/trips/t%2F1/expenses", payload: { ...receipt, paidBy: "u1", split: { mode: "equal", people: ["u1", "u2"] } } },
    ]);

    inject.mockClear();
    answer({ "GET /trips/t%2F1/expenses": { people: [{ id: "u2" }] } });
    await expect(me.addSharedExpense("t/1", receipt)).rejects.toMatchObject({ kind: "invalid" });
    expect(sent()).toHaveLength(1);
  });

  it("removes an Idea and an expense", async () => {
    answer({ "DELETE /activities/a%2F1": NOTHING, "DELETE /expenses/e%2F1": NOTHING });
    expect(await me.removeIdea("a/1")).toBeUndefined();
    expect(await me.removeExpense("e/1")).toBeUndefined();
    expect(sent()).toStrictEqual([{ method: "DELETE", url: "/activities/a%2F1" }, { method: "DELETE", url: "/expenses/e%2F1" }]);
  });
});

describe("what was deleted between a write and its read back", () => {
  it("a Trip is null", async () => {
    answer({ "PATCH /trips/t%2F1": null });
    expect(await me.patchTrip("t/1", { budgetPerPerson: 4000 })).toBeNull();
  });

  it("a new Idea is refused as one that is gone before the write is, and gets no note or pin", async () => {
    answer({ "GET /cities/UKY/activities?tripId=t%2F1": [], "POST /activities": null });
    const found = { lat: 35, lon: 135, placeStatus: "placed" } as FoundPlace;
    await expect(me.addIdea("t/1", { cityCode: "UKY", title: "Tea", found, note: "Try it" })).rejects.toMatchObject({ name: "MemberActionError", kind: "not_found", message: "Activity not found" });
    expect(sent()).toHaveLength(2);
    expect(pinFound).not.toHaveBeenCalled();
  });

  it.each([["a link to fill", { website: "https://example.com" }], ["only a pin", { lat: 35, lon: 135, placeStatus: "placed" }]])("an Idea with %s is refused the same way", async (_what, found) => {
    answer({ "PATCH /activities/a%2F1": null });
    await expect(me.fillIdea("t/1", "a/1", found as FoundPlace)).rejects.toMatchObject({ name: "MemberActionError", kind: "not_found", message: "Activity not found" });
    expect(pinFound).not.toHaveBeenCalled();
  });
});
