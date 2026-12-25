import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AuthToken, RouteView, TripListItem } from "@gadaboo/contracts";
import { client, signIn, startHarness, startInstance, type Harness } from "./harness";

/** POST /trips sent again with the same request id: the answer to the first one was lost, or both are on the way. */

let h: Harness;
let owner: Awaited<ReturnType<typeof signIn>>;
beforeAll(async () => {
  h = await startHarness();
  owner = await signIn(h.app, "Once Owner");
});
afterAll(async () => {
  await h?.close();
});

type Made = { id: string; routeId: string; missed: string[]; setup?: string };
const plain = { name: "Seoul week", startDate: "2028-05-01", travellers: 2 };
const drafted = { ...plain, mustDos: [{ cityCode: "SEL", title: "Concert", from: "2028-05-03", to: "2028-05-03" }] };
const twoCities = {
  ...plain,
  mustDos: [
    { cityCode: "SEL", title: "Concert", from: "2028-05-03", to: "2028-05-03" },
    { cityCode: "TYO", title: "Sumo", from: "2028-05-08", to: "2028-05-08" },
  ],
};
/** The route's stops, and what is planned at each. */
const routeOf = async (routeId: string) => {
  const { body } = await owner.api.get<RouteView>(`/routes/${routeId}`);
  return body.stops.map((s) => [s.city.code, s.nights, s.planned.map((p) => p.activity.title)]);
};
const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
/** Puts a finished trip back to how an instance that went away while laying its route out leaves it. */
const leaveBehind = (made: Made, since: string) =>
  h.db.query("MATCH (t:Trip {id: $id}) SET t.draftingAt = $since RETURN t.id AS id", { id: made.id, since });
const trips = async (api = owner.api) => (await api.get<TripListItem[]>("/trips")).body.length;

describe("making a trip twice with one request id", () => {
  it.each([
    ["an empty trip", plain],
    ["a drafted trip", drafted],
    ["a trip to set up", { ...plain, setup: { plan: true } }],
  ])("answers with the trip already made: %s", async (what, trip) => {
    const before = await trips();
    const body = { ...trip, requestId: `again-${what}` };
    const first = await owner.api.post<Made>("/trips", body);
    expect(first.status).toBe(201);
    const second = await owner.api.post<Made>("/trips", body);
    expect([second.status, second.body]).toEqual([201, first.body]);
    expect(await trips()).toBe(before + 1);
    const routes = (await owner.api.get<{ routes: { id: string }[] }>(`/trips/${first.body.id}`)).body.routes;
    expect(routes.map((r) => r.id)).toEqual([first.body.routeId]);
  });

  it("makes one trip when they arrive together", async () => {
    const before = await trips();
    const body = { ...drafted, requestId: "together-1" };
    const all = await Promise.all(Array.from({ length: 5 }, () => owner.api.post<Made>("/trips", body)));
    expect(all.map((r) => r.status)).toEqual([201, 201, 201, 201, 201]);
    expect(new Set(all.map((r) => r.body.id)).size).toBe(1);
    expect(await trips()).toBe(before + 1);
  });

  it("makes one trip when two copies of the API are asked at once", async () => {
    // Each copy knows only its own requests, so between them the database's unique constraint decides.
    const second = await startInstance(h);
    try {
      const before = await trips();
      const all = await Promise.all(
        Array.from({ length: 6 }, (_, i) => client(i % 2 ? second.app : h.app, owner.token).post<Made>("/trips", { ...plain, requestId: "two-copies-1" })),
      );
      expect(all.map((r) => r.status)).toEqual(all.map(() => 201));
      expect(new Set(all.map((r) => r.body.id)).size).toBe(1);
      expect(await trips()).toBe(before + 1);
    } finally {
      await second.close();
    }
  });

  it("finishes a trip whose first route was never laid out, or only part of it", async () => {
    const whole = [["SEL", expect.any(Number), ["Concert"]], ["TYO", expect.any(Number), ["Sumo"]]];
    for (const left of [0, 1, 2]) {
      const body = { ...twoCities, requestId: `left-${left}` };
      const { body: made } = await owner.api.post<Made>("/trips", body);
      expect(await routeOf(made.routeId)).toEqual(whole);
      const { body: view } = await owner.api.get<RouteView>(`/routes/${made.routeId}`);
      let version = view.route.version;
      for (const stop of [...view.stops].reverse().slice(0, 2 - left)) version = (await owner.api.del<RouteView>(`/stops/${stop.id}?version=${version}`)).body.route.version;
      if (left === 2) await owner.api.del(`/stops/${view.stops[1]!.id}/plans/${view.stops[1]!.planned[0]!.activity.id}`);
      await leaveBehind(made, ago(120_000));

      const before = await trips();
      const again = await owner.api.post<Made>("/trips", body);
      expect([again.status, again.body], `${left} left`).toEqual([201, made]);
      expect(await routeOf(made.routeId), `${left} left`).toEqual(whole);
      expect(await trips()).toBe(before);
    }
  });

  it("leaves a route its owner has changed since as it is", async () => {
    const body = { ...twoCities, requestId: "changed-since" };
    const { body: made } = await owner.api.post<Made>("/trips", body);
    const { body: view } = await owner.api.get<RouteView>(`/routes/${made.routeId}`);
    await owner.api.patch(`/stops/${view.stops[0]!.id}`, { nights: 9, version: view.route.version });
    const changed = await routeOf(made.routeId);
    expect(changed[0]![1]).toBe(9);
    await leaveBehind(made, ago(120_000));
    expect((await owner.api.post<Made>("/trips", body)).body).toEqual(made);
    expect(await routeOf(made.routeId)).toEqual(changed);
  });

  it("waits for another copy of the API that is still laying the route out", async () => {
    const body = { ...drafted, requestId: "still-going" };
    const { body: made } = await owner.api.post<Made>("/trips", body);
    const since = ago(1000);
    await leaveBehind(made, since);
    let answered = false;
    const again = owner.api.post<Made>("/trips", body).then((r) => ((answered = true), r));
    await new Promise((r) => setTimeout(r, 1000));
    expect(answered).toBe(false);
    await h.db.query("MATCH (t:Trip {id: $id}) SET t.draftingAt = null RETURN t.id AS id", { id: made.id });
    expect((await again).body).toEqual(made);
    expect(await routeOf(made.routeId)).toHaveLength(1);
  });

  it("makes another for a different request, a different trip, a different person, or no request id", async () => {
    const other = await signIn(h.app, "Once Other");
    const before = await trips();
    const body = { ...plain, requestId: "different-1" };
    const made = [
      await owner.api.post<Made>("/trips", body),
      await owner.api.post<Made>("/trips", { ...body, requestId: "different-2" }),
      await owner.api.post<Made>("/trips", { ...body, travellers: 3 }),
      await owner.api.post<Made>("/trips", plain),
      await owner.api.post<Made>("/trips", plain),
      await other.api.post<Made>("/trips", body),
    ];
    expect(new Set(made.map((r) => r.body.id)).size).toBe(6);
    expect(await trips()).toBe(before + 5);
    expect(await trips(other.api)).toBe(1);
  });

  it("doesn't tell a guest at their limit that the trip they just made is one too many", async () => {
    const { token } = (await h.app.inject({ method: "POST", url: "/auth/guest", payload: {} })).json() as AuthToken;
    const guest = client(h.app, token);
    await guest.post("/trips", { ...plain, requestId: "guest-trip-1" });
    const last = await guest.post<Made>("/trips", { ...plain, requestId: "guest-trip-2" });
    const again = await guest.post<Made>("/trips", { ...plain, requestId: "guest-trip-2" });
    expect([again.status, again.body]).toEqual([201, last.body]);
    expect((await guest.post("/trips", { ...plain, requestId: "guest-trip-3" })).status).toBe(403);
  });
});
