import type { FunnelView, GoodToKnowView, LibraryActivity, PlaceRatingView, TripDetail } from "@gadaboo/contracts";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { FIELD_MASK, SEARCH_URL } from "../src/services/ratings";
import { createAuth } from "../src/auth";
import { crew, TRIP } from "./crew-kit";
import { client, signIn, startHarness, startInstance, type Harness } from "./harness";

const calls: { url: string; headers: Record<string, string>; body: any }[] = [];
let answer: () => Response;
const google = (async (url: string, init: RequestInit) => {
  calls.push({ url: String(url), headers: init.headers as Record<string, string>, body: JSON.parse(String(init.body)) });
  return answer();
}) as unknown as typeof fetch;

let h: Harness;
let c: Awaited<ReturnType<typeof crew>>;
let activity: string;
beforeAll(async () => {
  h = await startHarness({ env: { GOOGLE_PLACES_API_KEY: "test-key", GOOGLE_PLACES_DAILY_LIMIT: "3" }, fetches: { placeRatings: google } });
  c = await crew(h, "Know");
  activity = (await h.db.query<{ id: string }>("MATCH (a:Activity)-[:FOR]->(:Trip {id: $t}) RETURN a.id AS id ORDER BY id LIMIT 1", { t: TRIP }))[0]!.id;
});
afterAll(async () => {
  await h?.close();
});
beforeEach(() => {
  calls.length = 0;
  answer = () =>
    Response.json({
      places: [
        {
          displayName: { text: "Senso-ji" },
          rating: 4.5,
          userRatingCount: 91234,
          googleMapsUri: "https://maps.google.com/?cid=1",
          reviewSummary: { text: { text: "People like the lanterns." }, disclosureText: { text: "Summarized with Gemini" }, reviewsUri: "https://www.google.com/maps/r", flagContentUri: "https://evil.example/flag" },
        },
      ],
    });
});

describe("good to know", () => {
  it("has the facts for each country on the route, with where they come from", async () => {
    const trip = (await c.owner.api.get<TripDetail>(`/trips/${TRIP}`)).body;
    const url = `/routes/${trip.routes[0]!.id}/good-to-know`;
    const plain = (await c.viewer.api.get<GoodToKnowView>(url)).body;
    // The sample trip's home isn't a city Gadaboo knows, so nothing is said about time or adapters.
    expect(plain.countries[0]).toMatchObject({ iso: "KR", currency: "KRW", drives: "right", plugs: ["C", "F"], volts: 220, emergency: ["112", "119"], fromHome: [], needsAdapter: null });
    await h.db.query("MATCH (t:Trip {id: $t}) SET t.homeCityCode = 'TYO'", { t: TRIP });
    const view = (await c.viewer.api.get<GoodToKnowView>(url)).body;
    expect(view.countries.slice(0, 2)).toMatchObject([
      { iso: "KR", fromHome: [0], needsAdapter: true },
      { iso: "TW", fromHome: [-60], needsAdapter: false },
    ]);
    expect(view.sources.length).toBeGreaterThan(2);
    expect(view.checkedOn).toMatch(/^\d{4}-\d\d-\d\d$/);
    expect((await c.outsider.api.get(url)).status).toBe(404);
  });
});

describe("place ratings", () => {
  const get = (who = c.viewer.api) => who.get<PlaceRatingView>(`/activities/${activity}/rating`);

  it("asks Google for only what is shown, and keeps nothing", async () => {
    const res = await get();
    expect(res.body).toEqual({
      status: "ok",
      place: {
        name: "Senso-ji",
        rating: 4.5,
        ratingCount: 91234,
        mapsUrl: "https://maps.google.com/?cid=1",
        summary: { text: "People like the lanterns.", disclosure: "Summarized with Gemini", reviewsUrl: "https://www.google.com/maps/r", reportUrl: null },
      },
    });
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ url: SEARCH_URL, headers: { "x-goog-api-key": "test-key", "x-goog-fieldmask": FIELD_MASK }, body: { pageSize: 1 } });
    const stored = await h.db.query("MATCH (n) WHERE any(k IN keys(n) WHERE toString(n[k]) CONTAINS 'like the lanterns') RETURN n.id AS id").catch(() => []);
    expect(stored).toEqual([]);
  });

  it("isn't for the demo or people off the trip, and stops at the day's limit", async () => {
    expect((await get(c.outsider.api)).status).toBe(404);
    expect((await get(c.demo)).body.status).toBe("off");
    expect(calls).toHaveLength(0);
    answer = () => new Response("no", { status: 500 });
    expect((await get()).body).toEqual({ status: "none", place: null });
    answer = () => Response.json({});
    expect((await get()).body.status).toBe("none");
    expect((await get()).body.status).toBe("busy");
    expect(calls).toHaveLength(2);
  });

  it("is off without a key", async () => {
    const plain = await startInstance(h, { config: { GOOGLE_PLACES_API_KEY: undefined } });
    expect((await client(plain.app, c.viewer.token).get(`/activities/${activity}/rating`)).body).toEqual({ status: "off", place: null });
    await plain.close();
  });
});

describe("the funnel", () => {
  const today = new Date().toISOString().slice(0, 10);
  const totals = async (app: Harness["app"]) => (await client(app, c.owner.token).get<FunnelView>("/admin/funnel")).body.totals;

  it("counts steps with nothing about who, and only admins see them", async () => {
    const admin = await startInstance(h, { config: { ADMIN_USER_IDS: [c.owner.id] } });
    const before = await totals(admin.app);
    // The crew: three invites sent and four accepted (the seed's own is the fourth).
    expect(before).toMatchObject({ visit: 0, account_created: 0, invite_sent: 3, invite_accepted: 4 });
    // An account counts as created the first time its sign-in is seen, and only then. A guest isn't one.
    const auth = createAuth(h.config);
    const newcomer = await auth.issue({ id: "clerk_new", name: "New" });
    await client(h.app, newcomer).get("/me");
    await client(h.app, newcomer).get("/trips");
    await client(admin.app, newcomer).get("/trips");
    await client(h.app, await auth.issue({ id: "guest_new", guest: true })).get("/me");
    await expect.poll(async () => (await totals(admin.app)).account_created).toBe(1);

    const anyone = client(h.app);
    expect((await anyone.post("/funnel", { step: "visit" })).status).toBe(204);
    expect((await anyone.post("/funnel", { step: "account_created" })).status).toBe(400);
    expect((await anyone.post("/funnel", { step: "visit", userId: "me" })).status).toBe(400);
    for (const headers of [{ dnt: "1" }, { "sec-gpc": "1" }]) {
      expect((await h.app.inject({ method: "POST", url: "/funnel", payload: { step: "visit" }, headers })).statusCode).toBe(204);
    }
    // A friend's first vote counts once; an owner's never.
    await c.owner.api.put(`/activities/${activity}/vote`, { value: 1 });
    await c.viewer.api.put(`/activities/${activity}/vote`, { value: 1 });
    await c.viewer.api.put(`/activities/${activity}/vote`, { value: -1 });
    await expect.poll(async () => (await totals(admin.app)).friend_voted).toBe(1);
    // So does one made on the invite page, before the account.
    const invited = await signIn(h.app, "Voted First");
    const invite = await c.owner.api.post<{ token: string }>(`/trips/${TRIP}/invites`, { role: "viewer" });
    await invited.api.post(`/invites/${invite.body.token}/accept`, { votes: [{ activityId: activity, value: 1 }] });
    await expect.poll(async () => (await totals(admin.app)).friend_voted).toBe(2);
    expect((await totals(admin.app)).visit).toBe(1);
    const view = (await client(admin.app, c.owner.token).get<FunnelView>("/admin/funnel?days=7")).body;
    expect(view.days[0]).toMatchObject({ day: today });

    expect((await client(admin.app, c.viewer.token).get("/admin/funnel")).status).toBe(403);
    expect((await c.owner.api.get("/admin/funnel")).status).toBe(403);
    const rows = await h.db.query<{ p: Record<string, unknown> }>("MATCH (f:FunnelCount) RETURN properties(f) AS p");
    expect([...new Set(rows.flatMap((r) => Object.keys(r.p)))].sort()).toEqual(["count", "day", "id", "step"]);
    await admin.close();
  });

  it("is not the library's business", async () => {
    const list = (await c.viewer.api.get<LibraryActivity[]>(`/trips/${TRIP}/activities`)).body;
    expect(JSON.stringify(list)).not.toContain("friendVoted");
  });
});
