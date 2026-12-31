import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type {
  ActivityPage,
  BookingOffersResult,
  CheckoutResult,
  Comment,
  CopyShareResult,
  GuideView,
  LibraryActivity,
  RouteView,
  SavedResponse,
  ShareStatus,
  TripBookingRecords,
} from "@gadaboo/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prepareDatabase } from "../src/bootstrap";
import { splitSharedPlaces } from "../src/services/shares/split";
import { SEED_DIR, signIn, startHarness, type Harness } from "./harness";

/**
 * Each Trip has its own Ideas. Copying a shared Route used to link the catalogue places it plans to the copier's
 * Trip, so one place was in two Trips: the guard then let in the Members of whichever Trip the database listed first,
 * and they renamed, deleted, voted and commented for both. Now a copy gets its own copy of each place, and places
 * that two Trips already hold are split when the API starts.
 */

const TRIP = "asia-2027";
const MAIN = "route-main";

type Signed = Awaited<ReturnType<typeof signIn>>;

/** A seed folder holding three picks, in Lisbon. */
function picksFixture(): string {
  const dir = mkdtempSync(join(tmpdir(), "gadaboo-shared-place-"));
  mkdirSync(join(dir, "picks"));
  const tower = {
    id: "pick-lis-belem-tower",
    title: "Belém Tower",
    nameLocal: "Torre de Belém",
    category: "historic_site",
    summary: "A 16th-century fortress on the Tagus, carved with ropes and armillary spheres.",
    durationMin: 60,
    bestTime: "morning",
    indoor: false,
    priceLevel: "$",
    goodFor: ["views"],
    costCad: 15,
    mapsQuery: "Torre de Belém, Lisbon",
    lat: 38.6916,
    lon: -9.216,
  };
  const market = {
    ...tower,
    id: "pick-lis-time-out-market",
    title: "Mercado da Ribeira",
    nameLocal: undefined,
    category: "market",
    summary: "The old riverside market hall, half produce stalls and half a food hall.",
    costCad: 12,
    mapsQuery: "Mercado da Ribeira, Lisbon",
    lat: 38.7069,
    lon: -9.1459,
  };
  const factory = { ...market, id: "pick-lis-lx-factory", title: "LX Factory", category: "neighbourhood", mapsQuery: "LX Factory, Lisbon", lat: 38.7035, lon: -9.1789 };
  writeFileSync(join(dir, "picks", "LIS.json"), JSON.stringify({ city: "LIS", writtenOn: "2026-12-19", picks: [tower, market, factory] }));
  return dir;
}

let h: Harness;
/** Owns the Trip the places started in. */
let first: Signed;
/** Owns the Trip made by copying the shared Route, and is in no other. */
let second: Signed;
/** In both Trips: a viewer on the first, an editor on the copy. */
let both: Signed;
/** In neither Trip. */
let stranger: Signed;
/** The first Trip's places: the tower is planned on the shared Route, the market and the factory are not. */
let towerId = "";
let marketId = "";
let factoryId = "";
let copy: CopyShareResult;

const status = async (who: Signed, activityId: string) => (await who.api.get(`/activities/${activityId}/comments`)).status;
const comments = async (who: Signed, activityId: string) => (await who.api.get<Comment[]>(`/activities/${activityId}/comments`)).body.map((c) => c.text);
const library = async (who: Signed, tripId: string, activityId: string) =>
  (await who.api.get<LibraryActivity[]>(`/trips/${tripId}/activities`)).body.find((a) => a.id === activityId);
const lisbon = async (who: Signed, routeId: string) => (await who.api.get<RouteView>(`/routes/${routeId}`)).body.stops.find((s) => s.city.code === "LIS")!;
const invite = async (owner: Signed, tripId: string, role: "editor" | "viewer", who: Signed) => {
  const made = await owner.api.post<{ token: string }>(`/trips/${tripId}/invites`, { role });
  expect((await who.api.post(`/invites/${made.body.token}/accept`)).status).toBe(200);
};

beforeAll(async () => {
  h = await startHarness({
    env: {
      PICKS: "on",
      SEED_DIR: picksFixture(),
      SHARES: "on",
      PUBLIC_WEB_URL: "https://gadaboo.test",
      BOOKING_PROVIDER: "demo",
      BOOKING_WEBHOOK_SECRET: "booking-webhook-secret-for-tests",
      PUBLIC_API_URL: "https://api.gadaboo.test",
      WEB_ORIGIN: "https://gadaboo.test",
    },
  });
  first = await signIn(h.app, "First Owner");
  second = await signIn(h.app, "Second Owner");
  both = await signIn(h.app, "Both Trips");
  stranger = await signIn(h.app, "Passing Stranger");
  await first.api.post(`/invites/${h.ownerInvite}/accept`);

  // The first Trip's Route goes to Lisbon, and the city's picks join its library: catalogue places, through the API.
  const before = (await first.api.get<RouteView>(`/routes/${MAIN}`)).body;
  const added = await first.api.post<RouteView>(`/routes/${MAIN}/stops`, { cityCode: "LIS", nights: 3, version: before.route.version });
  expect(added.status).toBe(201);
  const picks = async () => (await first.api.get<ActivityPage>(`/trips/${TRIP}/activities/page?scope=catalogue&city=LIS`)).body.items;
  let items = await picks();
  for (let i = 0; i < 50 && items.length < 3; i++) {
    await new Promise((r) => setTimeout(r, 100));
    items = await picks();
  }
  expect(items.map((a) => a.title).sort()).toEqual(["Belém Tower", "LX Factory", "Mercado da Ribeira"]);
  towerId = items.find((a) => a.title === "Belém Tower")!.id;
  marketId = items.find((a) => a.title === "Mercado da Ribeira")!.id;
  factoryId = items.find((a) => a.title === "LX Factory")!.id;

  // The tower is planned, voted for and commented on; then the Route is shared and someone else copies it.
  const stop = added.body.stops.find((s) => s.city.code === "LIS")!;
  expect((await first.api.put(`/stops/${stop.id}/plans/${towerId}`, { day: 1, startTime: "09:30" })).status).toBe(200);
  expect((await first.api.put(`/activities/${towerId}/vote`, { value: 1 })).status).toBe(200);
  expect((await first.api.post(`/activities/${towerId}/comments`, { text: "The first Trip's own talk" })).status).toBe(201);
  const share = await first.api.post<ShareStatus>(`/routes/${MAIN}/share`, {});
  expect(share.status).toBe(201);
  const copied = await second.api.post<CopyShareResult>(`/shares/${share.body.slug}/copy`, { startDate: "2028-04-01" });
  expect(copied.status).toBe(201);
  copy = copied.body;

  await invite(first, TRIP, "viewer", both);
  await invite(second, copy.tripId, "editor", both);
});

afterAll(async () => {
  await h?.close();
});

describe("copying a shared Route", () => {
  let copyId = "";

  it("gives the new Trip its own copy of a catalogue place, planned as it was", async () => {
    const theirs = (await lisbon(second, copy.routeId)).planned;
    expect(theirs.map((p) => p.title)).toEqual(["Belém Tower"]);
    expect(theirs[0]).toMatchObject({ day: 1, startTime: "09:30" });
    copyId = theirs[0]!.id;
    expect(copyId).not.toBe(towerId);
    expect((await lisbon(first, MAIN)).planned.map((p) => p.id)).toEqual([towerId]);
  });

  it("brings what the catalogue says about the place, and none of the first Trip's votes or comments", async () => {
    const mine = (await library(second, copy.tripId, copyId))!;
    expect(mine).toMatchObject({
      title: "Belém Tower",
      nameLocal: "Torre de Belém",
      category: "historic_site",
      costCad: 15,
      mapsQuery: "Torre de Belém, Lisbon",
      lat: 38.6916,
      lon: -9.216,
      placeStatus: "placed",
      votes: 0,
      myVote: 0,
      commentCount: 0,
    });
    expect(mine.enrichment).toMatchObject({ summary: "A 16th-century fortress on the Tagus, carved with ropes and armillary spheres.", summaryAi: true, durationMin: 60 });
    expect(mine.enrichment?.aiLabel).toBeTruthy();
    expect(mine.sources?.map((s) => s.source)).toContain("picks");
    expect(await comments(second, copyId)).toEqual([]);
  });

  it("lets each Trip's Members into their own place, and nobody into the other Trip's", async () => {
    expect(await status(first, towerId)).toBe(200);
    expect(await status(first, copyId)).toBe(404);
    expect(await status(second, copyId)).toBe(200);
    expect(await status(second, towerId)).toBe(404);
    expect(await status(stranger, towerId)).toBe(404);
    expect(await status(stranger, copyId)).toBe(404);
  });

  it("keeps votes, comments and edits inside the Trip that made them", async () => {
    expect((await second.api.put(`/activities/${copyId}/vote`, { value: -1 })).status).toBe(200);
    expect((await second.api.post(`/activities/${copyId}/comments`, { text: "The copy's own talk" })).status).toBe(201);
    expect((await second.api.patch(`/activities/${copyId}`, { title: "Renamed in the copy" })).status).toBe(200);

    expect(await library(first, TRIP, towerId)).toMatchObject({ title: "Belém Tower", votes: 1, commentCount: 1 });
    expect(await comments(first, towerId)).toEqual(["The first Trip's own talk"]);
    expect(await library(second, copy.tripId, copyId)).toMatchObject({ title: "Renamed in the copy", votes: -1, commentCount: 1 });
    expect(await comments(second, copyId)).toEqual(["The copy's own talk"]);
  });

  it("keeps a delete inside the Trip that made it", async () => {
    expect((await second.api.del(`/activities/${copyId}`)).status).toBe(204);
    expect((await lisbon(second, copy.routeId)).planned).toEqual([]);
    expect((await lisbon(first, MAIN)).planned.map((p) => p.id)).toEqual([towerId]);
    expect(await library(first, TRIP, towerId)).toMatchObject({ title: "Belém Tower", votes: 1, commentCount: 1 });
  });
});

/**
 * A place from before: one Activity that two Trips hold. The API no longer makes one, so this is written the way the
 * old copy wrote it (a second FOR, and the copy's Stop planning the first Trip's place).
 */
describe("a place two Trips already hold", () => {
  let copyId = "";

  beforeAll(async () => {
    const stop = await lisbon(second, copy.routeId);
    for (const id of [marketId, factoryId]) {
      await h.db.query("MATCH (a:Activity {id: $id}), (t:Trip {id: $tripId}) MERGE (a)-[:FOR]->(t)", { id, tripId: copy.tripId });
      await h.db.query("MATCH (s:Stop {id: $stopId}), (a:Activity {id: $id}) MERGE (s)-[p:PLANS]->(a) SET p.day = 2, p.startTime = '12:00'", { stopId: stop.id, id });
    }
  });

  it("answers a Member of either Trip, and no stranger, whichever Trip the database lists first", async () => {
    expect(await status(first, marketId)).toBe(200);
    expect(await status(second, marketId)).toBe(200);
    expect(await status(stranger, marketId)).toBe(404);
  });

  it("gives someone in both Trips the better of their two roles", async () => {
    // A viewer on the first Trip and an editor on the copy: editing needs the editor role.
    expect((await both.api.patch(`/activities/${marketId}`, { website: "https://example.com/market" })).status).toBe(200);
  });

  it("is split when the API starts: the newer Trip gets its own copy, with all that Trip and its own people hung on the place", async () => {
    for (const [who, value, text] of [[first, 1, "from the first Trip"], [second, -1, "from the copy"], [both, 1, "from someone in both"]] as const) {
      expect((await who.api.put(`/activities/${marketId}/vote`, { value })).status).toBe(200);
      expect((await who.api.post(`/activities/${marketId}/comments`, { text })).status).toBe(201);
      expect((await who.api.put(`/activities/${marketId}/save`)).status).toBe(200);
    }
    // The copy's Trip also has a guide that mentions the place, and a booking started for it.
    const written = await second.api.post<GuideView>(`/trips/${copy.tripId}/guides`, { title: "Lisbon on a plate", cityCode: "LIS", bodyMd: `Eat at [@Mercado da Ribeira](idea:${marketId}).` });
    expect(written.status).toBe(201);
    expect(written.body.mentions).toEqual([marketId]);
    const offers = (await second.api.get<BookingOffersResult>(`/activities/${marketId}/offers?people=2&date=2028-04-20`)).body.offers;
    const booked = await second.api.post<CheckoutResult>("/bookings/checkout", { kind: "activity", activityId: marketId, offerId: offers[0]!.id, date: "2028-04-20", people: 2 });
    expect(booked.status).toBe(201);

    // Under the old rule a delete in one Trip deleted for both: the factory is gone from the copy's plan too.
    expect((await first.api.del(`/activities/${factoryId}`)).status).toBe(204);

    // What the API does to its database before it listens.
    const logged: { line: unknown; message?: string }[] = [];
    const config = { ...h.config, DB_AUTO_MIGRATE: true, DB_AUTO_SEED: false, SEED_DIR };
    await prepareDatabase(h.db, config, { info: (line, message) => logged.push({ line, message }), warn: () => {} });
    expect(logged.find((l) => l.message === "places two trips held were split")?.line).toEqual({ places: 2, copies: 1 });

    // The copy's Stop plans the copy's own place now, on the same day and at the same time.
    const planned = (await lisbon(second, copy.routeId)).planned;
    expect(planned.map((p) => p.title)).toEqual(["Mercado da Ribeira"]);
    expect(planned[0]).toMatchObject({ day: 2, startTime: "12:00" });
    copyId = planned[0]!.id;
    expect(copyId).not.toBe(marketId);

    // Its own Member's vote, comment and save came with it; the first Trip's, and those of someone in both, stayed.
    expect(await status(second, marketId)).toBe(404);
    expect(await library(second, copy.tripId, copyId)).toMatchObject({ title: "Mercado da Ribeira", category: "market", website: "https://example.com/market", votes: -1, myVote: -1, commentCount: 1 });
    expect(await comments(second, copyId)).toEqual(["from the copy"]);
    expect((await second.api.get<SavedResponse>("/me/saved")).body.places.map((p) => p.id)).toEqual([copyId]);
    const guide = (await second.api.get<GuideView>(`/guides/${written.body.id}`)).body;
    expect(guide.bodyMd).toBe(`Eat at [@Mercado da Ribeira](idea:${copyId}).`);
    expect(guide.mentions).toEqual([copyId]);
    expect(guide.places.map((p) => p.id)).toEqual([copyId]);
    const records = (await second.api.get<TripBookingRecords>(`/trips/${copy.tripId}/booking-records`)).body.records;
    expect(records.map((r) => r.activityId)).toEqual([copyId]);

    expect(await status(first, copyId)).toBe(404);
    expect(await library(first, TRIP, marketId)).toMatchObject({ title: "Mercado da Ribeira", votes: 2, myVote: 1, commentCount: 2 });
    expect(await comments(first, marketId)).toEqual(["from the first Trip", "from someone in both"]);
    expect((await first.api.get<SavedResponse>("/me/saved")).body.places.map((p) => p.id)).toEqual([marketId]);
    expect((await both.api.get<SavedResponse>("/me/saved")).body.places.map((p) => p.id)).toEqual([marketId]);
  });

  it("does not bring back a place that was deleted while both Trips held it", async () => {
    const theirs = (await second.api.get<LibraryActivity[]>(`/trips/${copy.tripId}/activities`)).body;
    expect(theirs.map((a) => a.title)).not.toContain("LX Factory");
    expect(await status(second, factoryId)).toBe(404);
    expect(await library(first, TRIP, factoryId)).toBeUndefined();
  });

  it("changes nothing when it runs again", async () => {
    expect(await splitSharedPlaces(h.db)).toEqual({ places: 0, copies: 0 });
    expect((await lisbon(second, copy.routeId)).planned.map((p) => p.id)).toEqual([copyId]);
    expect(await library(first, TRIP, marketId)).toMatchObject({ votes: 2, commentCount: 2 });
  });
});
