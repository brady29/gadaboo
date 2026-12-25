import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AuthToken, TripListItem } from "@gadaboo/contracts";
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
