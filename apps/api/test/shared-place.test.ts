import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ActivityPage, CopyShareResult, RouteView, ShareStatus } from "@gadaboo/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { signIn, startHarness, type Harness } from "./harness";

/**
 * A place in two Trips. Copying a shared Route links the catalogue places it plans to the copier's Trip
 * (shares/copy-plans.cypher), so one Activity node is then FOR both Trips. Everything here is set up through the API,
 * the way it happens in production: a pick arrives when a Route first goes to its city, it is planned at the Stop,
 * the Route is shared, and someone else copies it.
 */

const TRIP = "asia-2027";
const MAIN = "route-main";

type Signed = Awaited<ReturnType<typeof signIn>>;

/** A seed folder holding one pick, in Lisbon. */
function picksFixture(): string {
  const dir = mkdtempSync(join(tmpdir(), "gadaboo-shared-place-"));
  mkdirSync(join(dir, "picks"));
  const pick = {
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
  writeFileSync(join(dir, "picks", "LIS.json"), JSON.stringify({ city: "LIS", writtenOn: "2026-12-19", picks: [pick] }));
  return dir;
}

let h: Harness;
/** Owns the Trip the place started in. */
let first: Signed;
/** Owns the Trip made by copying the shared Route. */
let second: Signed;
/** In neither Trip. */
let stranger: Signed;
let placeId = "";
let copy: CopyShareResult;

beforeAll(async () => {
  h = await startHarness({ env: { PICKS: "on", SEED_DIR: picksFixture(), SHARES: "on", PUBLIC_WEB_URL: "https://gadaboo.test" } });
  first = await signIn(h.app, "First Owner");
  second = await signIn(h.app, "Second Owner");
  stranger = await signIn(h.app, "Passing Stranger");
  await first.api.post(`/invites/${h.ownerInvite}/accept`);

  // The first Trip's Route goes to Lisbon, and the city's pick joins its library.
  const before = (await first.api.get<RouteView>(`/routes/${MAIN}`)).body;
  const added = await first.api.post<RouteView>(`/routes/${MAIN}/stops`, { cityCode: "LIS", nights: 3, version: before.route.version });
  expect(added.status).toBe(201);
  const lisbon = added.body.stops.find((s) => s.city.code === "LIS")!;
  const picks = async () => (await first.api.get<ActivityPage>(`/trips/${TRIP}/activities/page?scope=catalogue&city=LIS`)).body.items;
  let items = await picks();
  for (let i = 0; i < 50 && items.length < 1; i++) {
    await new Promise((r) => setTimeout(r, 100));
    items = await picks();
  }
  expect(items.map((a) => a.title)).toEqual(["Belém Tower"]);
  placeId = items[0]!.id;

  // Planned at the Stop, shared, and copied by someone else.
  expect((await first.api.put(`/stops/${lisbon.id}/plans/${placeId}`, { day: 1 })).status).toBe(200);
  const share = await first.api.post<ShareStatus>(`/routes/${MAIN}/share`, {});
  expect(share.status).toBe(201);
  const copied = await second.api.post<CopyShareResult>(`/shares/${share.body.slug}/copy`, { startDate: "2028-04-01" });
  expect(copied.status).toBe(201);
  copy = copied.body;
});

afterAll(async () => {
  await h?.close();
});

const plannedIn = async (who: Signed, routeId: string) => {
  const view = (await who.api.get<RouteView>(`/routes/${routeId}`)).body;
  return view.stops.flatMap((s) => s.planned.map((p) => p.id));
};

describe("a place in two Trips", () => {
  it("is the same place in both Routes after a shared Route is copied", async () => {
    expect(await plannedIn(first, MAIN)).toContain(placeId);
    expect(await plannedIn(second, copy.routeId)).toContain(placeId);
  });

  it("lets a Member of the Trip it started in read it", async () => {
    expect((await first.api.get(`/activities/${placeId}/comments`)).status).toBe(200);
  });

  it("lets a Member of the Trip that copied it read it", async () => {
    expect((await second.api.get(`/activities/${placeId}/comments`)).status).toBe(200);
  });

  it("answers a stranger with 404", async () => {
    expect((await stranger.api.get(`/activities/${placeId}/comments`)).status).toBe(404);
  });
});
