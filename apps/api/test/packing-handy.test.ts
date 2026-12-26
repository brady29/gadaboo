import type { HandyView, PackingItemView, PackingView, RouteView, TripDetail } from "@gadaboo/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { crew, TRIP } from "./crew-kit";
import { client, startHarness, type Harness } from "./harness";

let h: Harness;
let c: Awaited<ReturnType<typeof crew>>;
beforeAll(async () => {
  h = await startHarness();
  c = await crew(h, "Packing");
});
afterAll(async () => {
  await h?.close();
});

describe("packing lists", () => {
  let tent: PackingItemView;
  let secret: PackingItemView;
  const list = async (who: { api: ReturnType<typeof client> }) => (await who.api.get<PackingView>(`/trips/${TRIP}/packing`)).body;

  it("starts empty, with suggestions for this route", async () => {
    const view = await list(c.owner);
    expect(view).toMatchObject({ shared: [], mine: [], canEdit: true, canKeepOwn: true });
    expect(view.suggestions.length).toBeGreaterThan(3);
    // A viewer can't add to the group's list, so is only offered things for their own.
    expect((await list(c.viewer)).suggestions.every((s) => s.list === "mine")).toBe(true);
  });

  it("editors keep the shared list and say who brings what", async () => {
    const added = await c.editor.api.post<PackingItemView>(`/trips/${TRIP}/packing`, { label: "First aid kit", quantity: 1, bringer: c.viewer.id });
    expect(added.status).toBe(201);
    tent = added.body;
    expect(tent).toMatchObject({ list: "shared", bringer: c.viewer.id, packed: false, quantity: 1 });
    expect((await list(c.friend)).shared).toHaveLength(1);
    expect((await c.viewer.api.post(`/trips/${TRIP}/packing`, { label: "Speaker" })).status).toBe(403);
    expect((await c.editor.api.post(`/trips/${TRIP}/packing`, { label: "Speaker", bringer: c.outsider.id })).status).toBe(400);
    expect((await c.outsider.api.get(`/trips/${TRIP}/packing`)).status).toBe(404);
    expect((await c.outsider.api.post(`/trips/${TRIP}/packing`, { label: "x", list: "mine" })).status).toBe(404);
  });

  it("whoever brings it can tick it; other viewers can't", async () => {
    expect((await c.viewer.api.post(`/packing/${tent.id}/check`, { packed: true })).body.packed).toBe(true);
    expect((await c.friend.api.post(`/packing/${tent.id}/check`, { packed: false })).status).toBe(403);
    expect((await c.viewer.api.patch(`/packing/${tent.id}`, { label: "Changed" })).status).toBe(403);
    expect((await c.viewer.api.del(`/packing/${tent.id}`)).status).toBe(403);
    expect((await c.outsider.api.post(`/packing/${tent.id}/check`, { packed: false })).status).toBe(404);
    const freed = await c.editor.api.patch<PackingItemView>(`/packing/${tent.id}`, { bringer: null, quantity: null });
    expect(freed.body).toMatchObject({ bringer: null, quantity: null, packed: true, label: "First aid kit" });
  });

  it("keeps a member's own list from everyone else, the owner included", async () => {
    const added = await c.viewer.api.post<PackingItemView>(`/trips/${TRIP}/packing`, { label: "Private medicine", list: "mine" });
    expect(added.status).toBe(201);
    secret = added.body;
    expect((await list(c.viewer)).mine.map((i) => i.label)).toEqual(["Private medicine"]);
    for (const who of [c.owner, c.editor, c.friend]) {
      expect(JSON.stringify(await list(who))).not.toContain("Private medicine");
      expect((await who.api.patch(`/packing/${secret.id}`, { label: "Seen" })).status).toBe(404);
      expect((await who.api.post(`/packing/${secret.id}/check`, { packed: true })).status).toBe(404);
      expect((await who.api.del(`/packing/${secret.id}`)).status).toBe(404);
    }
    expect((await c.viewer.api.post(`/packing/${secret.id}/check`, { packed: true })).body.packed).toBe(true);
    expect((await c.viewer.api.post(`/trips/${TRIP}/packing`, { label: "x", list: "mine", bringer: c.owner.id })).status).toBe(400);
  });

  it("tells the others nothing about a private item, and not who changed the shared list", async () => {
    const heard: string[] = [];
    const stop = h.live.connect(TRIP, { id: "listener", name: "Listener" }, { write: (chunk) => heard.push(chunk), end: () => undefined }, { silent: true });
    heard.length = 0;
    const mine = (await c.friend.api.post<PackingItemView>(`/trips/${TRIP}/packing`, { label: "Quiet thing", list: "mine" })).body;
    await c.friend.api.post(`/packing/${mine.id}/check`, { packed: true });
    await c.friend.api.del(`/packing/${mine.id}`);
    expect(heard).toEqual([]);
    const shared = (await c.editor.api.post<PackingItemView>(`/trips/${TRIP}/packing`, { label: "Loud thing" })).body;
    await c.editor.api.del(`/packing/${shared.id}`);
    stop();
    expect(heard).toHaveLength(2);
    expect(heard.join()).not.toContain(c.editor.id);
  });

  it("the demo can look at the shared list and nothing more", async () => {
    const view = (await c.demo.get<PackingView>(`/trips/${TRIP}/packing`)).body;
    expect(view).toMatchObject({ canEdit: false, canKeepOwn: false, mine: [], suggestions: [] });
    expect((await c.demo.post(`/trips/${TRIP}/packing`, { label: "x", list: "mine" })).status).toBe(403);
  });
});

describe("keep at hand", () => {
  let id = "";
  const url = `/trips/${TRIP}/handy`;

  it("editors add it, tied to a stop if they like; members see it", async () => {
    const trip = (await c.owner.api.get<TripDetail>(`/trips/${TRIP}`)).body;
    const route = (await c.owner.api.get<RouteView>(`/routes/${trip.routes[0]!.id}`)).body;
    const stop = route.stops[0]!;
    const added = await c.editor.api.post<HandyView>(url, { kind: "door", label: "Front door", value: "HX4471", stopId: stop.id });
    expect(added.status).toBe(201);
    expect(added.body.items[0]).toMatchObject({ kind: "door", value: "HX4471", stopId: stop.id, stopName: stop.city.name });
    id = added.body.items[0]!.id;
    await c.editor.api.post(url, { kind: "wifi", value: "HouseNet", secret: "wifi-pass-99" });
    const seen = (await c.viewer.api.get<HandyView>(url)).body;
    expect(seen.canEdit).toBe(false);
    expect(seen.items.map((i) => i.secret)).toEqual([null, "wifi-pass-99"]);
    // Only a stop of this trip.
    expect((await c.editor.api.post(url, { kind: "door", value: "1", stopId: "nope" })).status).toBe(400);
    expect((await c.editor.api.post(url, { kind: "phone", value: "call me" })).status).toBe(400);
  });

  it("viewers can't change it and others don't see it", async () => {
    expect((await c.viewer.api.post(url, { kind: "note", value: "x" })).status).toBe(403);
    expect((await c.viewer.api.put(`/handy/${id}`, { kind: "note", value: "x" })).status).toBe(403);
    expect((await c.viewer.api.del(`/handy/${id}`)).status).toBe(403);
    expect((await c.outsider.api.get(url)).status).toBe(404);
    expect((await c.outsider.api.del(`/handy/${id}`)).status).toBe(404);
    expect((await c.demo.get<HandyView>(url)).body).toEqual({ items: [], canEdit: false });
  });

  it("is in nothing that is shared, copied, exported or read for the assistant", async () => {
    const trip = (await c.owner.api.get<TripDetail>(`/trips/${TRIP}`)).body;
    const routeId = trip.routes[0]!.id;
    const share = await c.owner.api.post<{ slug: string }>(`/routes/${routeId}/shares`, {});
    const pages = [
      `/trips/${TRIP}`,
      `/routes/${routeId}`,
      `/routes/${routeId}/export.txt`,
      `/routes/${routeId}/export.ics`,
      ...(share.body?.slug ? [`/shares/${share.body.slug}`] : []),
    ];
    for (const page of pages) {
      const res = await c.owner.api.get(page);
      expect(res.text, page).not.toMatch(/HX4471|wifi-pass-99/);
    }
  });

  it("is replaced and deleted", async () => {
    const changed = await c.owner.api.put<HandyView>(`/handy/${id}`, { kind: "phone", label: "Host", value: "+81 3-1234-5678", secret: "dropped" });
    expect(changed.body.items.find((i) => i.id === id)).toMatchObject({ kind: "phone", label: "Host", secret: null, stopId: null });
    expect((await c.owner.api.del(`/handy/${id}`)).status).toBe(204);
    expect((await c.owner.api.get<HandyView>(url)).body.items).toHaveLength(1);
  });
});

describe("leaving", () => {
  it("takes their own list and frees what they were bringing", async () => {
    await c.owner.api.post(`/trips/${TRIP}/packing`, { label: "Adapter", bringer: c.viewer.id });
    expect((await c.viewer.api.del(`/trips/${TRIP}/members/${c.viewer.id}`)).status).toBe(200);
    const rows = await h.db.query<{ label: string; bringer: string | null }>("MATCH (i:PackingItem) RETURN i.label AS label, i.bringer AS bringer ORDER BY label");
    expect(rows).toEqual([
      { label: "Adapter", bringer: null },
      { label: "First aid kit", bringer: null },
    ]);
  });
});
