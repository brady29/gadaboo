import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { DocumentsView, LedgerView, Me, PackingView, RouteView, TodosView, TripDetail } from "@gadaboo/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createRepositories } from "../src/repositories";
import { deleteAccount } from "../src/services/account";
import { crew, send, TRIP } from "./crew-kit";
import { client, signIn, startHarness, startInstance, type Harness } from "./harness";
import { jpeg, pdf } from "./upload-kit";

let h: Harness;
let dir: string;
let c: Awaited<ReturnType<typeof crew>>;
beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), "gadaboo-account-"));
  h = await startHarness({ env: { UPLOADS_DIR: dir, CHAT: "on" } });
  c = await crew(h, "Account");
});
afterAll(async () => {
  await h?.close();
  rmSync(dir, { recursive: true, force: true });
});
const routeOf = async (who: typeof c.owner) => (await who.api.get<TripDetail>(`/trips/${TRIP}`)).body.routes[0]!.id;
const visas = (v: RouteView) => JSON.stringify(v.checks.visa);

describe("passports and entry rules", () => {
  it("changes the checks for that person only", async () => {
    const routeId = await routeOf(c.owner);
    const before = (await c.owner.api.get<RouteView>(`/routes/${routeId}`)).body;
    expect(before.checks.visa.every((v) => v.source !== "dataset")).toBe(true);

    const saved = await c.owner.api.patch<Me>("/me", { passports: ["IN"] });
    expect(saved.body.passports).toEqual(["IN"]);
    const mine = (await c.owner.api.get<RouteView>(`/routes/${routeId}`)).body;
    expect(mine.checks.visa.length).toBe(before.checks.visa.length);
    expect(mine.checks.visa.every((v) => v.source === "dataset")).toBe(true);
    // Everyone else still gets the hand-checked rules, and never learns whose passport is which.
    const theirs = await c.editor.api.get<RouteView>(`/routes/${routeId}`);
    expect(visas(theirs.body)).toBe(visas(before));
    expect((await c.editor.api.get(`/trips/${TRIP}`)).text).not.toContain("passports");
    // What goes to a group chat isn't about one person's passport.
    expect((await c.owner.api.get(`/routes/${routeId}/export.txt`)).text).toBe((await c.editor.api.get(`/routes/${routeId}/export.txt`)).text);
  });

  it("the assistant, which also answers in the group's chat, never works from one member's passport", async () => {
    const routeId = await routeOf(c.owner);
    const inner = await (await h.members.as({ id: c.owner.id, name: "Account Owner" })).route(routeId);
    expect(inner.checks.visa.every((v) => v.source !== "dataset")).toBe(true);
  });

  it("clearing it brings the checked rules back, and two is the most", async () => {
    const routeId = await routeOf(c.owner);
    const plain = visas((await c.editor.api.get<RouteView>(`/routes/${routeId}`)).body);
    await c.owner.api.patch("/me", { passports: [] });
    expect(visas((await c.owner.api.get<RouteView>(`/routes/${routeId}`)).body)).toBe(plain);
    expect((await c.owner.api.patch("/me", { passports: ["IN", "CA", "US"] })).status).toBe(400);
    expect((await c.owner.api.patch("/me", { passports: ["india"] })).status).toBe(400);
  });

  it("keeps a display currency, and only for the person who set it", async () => {
    expect((await c.owner.api.patch<Me>("/me", { displayCurrency: "GBP" })).body.displayCurrency).toBe("GBP");
    expect((await c.owner.api.get<Me>("/me")).body.displayCurrency).toBe("GBP");
    expect((await c.owner.api.patch("/me", { displayCurrency: "XXX" })).status).toBe(400);
    expect((await c.owner.api.patch<Me>("/me", { displayCurrency: null })).body.displayCurrency).toBeNull();
    expect((await c.demo.patch("/me", { displayCurrency: "GBP" })).status).toBe(403);
  });
});

describe("a guest who makes an account", () => {
  it("brings their own list, documents and profile", async () => {
    const res = await h.app.inject({ method: "POST", url: "/auth/guest", payload: {} });
    const token = (res.json() as { token: string }).token;
    const guest = { token, api: client(h.app, token) };
    const trip = (await guest.api.post<{ id: string }>("/trips", { name: "Guest trip", startDate: "2027-09-01" })).body.id;
    await guest.api.post(`/trips/${trip}/packing`, { label: "Sun hat", list: "mine" });
    await guest.api.patch("/me", { passports: ["JP"] });
    const upload = await send(h, guest, `/trips/${trip}/documents`, [{ name: "title", value: "Visa" }, { name: "kind", value: "visa" }, { name: "file", filename: "a.pdf", type: "application/pdf", data: pdf(1) }]);
    expect(upload.status, upload.text).toBe(201);
    const real = await signIn(h.app, "Account Claimer");
    expect((await real.api.post("/auth/claim", { guestToken: token })).status).toBe(200);
    expect((await real.api.get<PackingView>(`/trips/${trip}/packing`)).body.mine.map((i) => i.label)).toEqual(["Sun hat"]);
    const documents = (await real.api.get<DocumentsView>(`/trips/${trip}/documents`)).body.documents;
    expect(documents).toMatchObject([{ title: "Visa", mine: true }]);
    expect((await real.api.get(`/files/${documents[0]!.fileId}`)).status).toBe(200);
    expect((await real.api.get<Me>("/me")).body.passports).toEqual(["JP"]);
  });
});

describe("deleting an account", () => {
  const words = { confirm: "delete my account" };

  it("asks for the words, and never in the demo", async () => {
    expect((await c.owner.api.del("/me")).status).toBe(400);
    expect((await c.owner.api.del("/me", { confirm: "yes" })).status).toBe(400);
    expect((await c.demo.del("/me", words)).status).toBe(403);
  });

  it("deletes trips only they were on, and hands the rest over with the sums unchanged", async () => {
    const files = () => (existsSync(dir) ? readdirSync(dir, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).length : 0);
    const filesBefore = files();
    const solo = (await c.owner.api.post<{ id: string }>("/trips", { name: "Just me", startDate: "2027-09-01" })).body.id;
    const add = (tripId: string, title: string) =>
      send(h, c.owner, `/trips/${tripId}/documents`, [{ name: "title", value: title }, { name: "kind", value: "passport" }, { name: "file", filename: "a.pdf", type: "application/pdf", data: pdf(1) }]);
    expect((await add(solo, "Solo")).status).toBe(201);
    expect((await add(TRIP, "Shared trip")).status).toBe(201);
    // Shared with everyone, so it is the group's and stays; the photo in their message goes with the message.
    const shared = await send(h, c.owner, `/trips/${TRIP}/documents`, [{ name: "title", value: "Group booking" }, { name: "kind", value: "booking" }, { name: "file", filename: "b.pdf", type: "application/pdf", data: pdf(1) }]);
    expect(shared.status).toBe(201);
    const photo = await send(h, c.owner, `/trips/${TRIP}/chat`, [{ name: "text", value: "Look" }, { name: "photo", filename: "a.jpg", type: "image/jpeg", data: await jpeg() }]);
    expect(photo.status, photo.text).toBe(201);
    expect(files()).toBe(filesBefore + 4);
    // A comment also shows as a line in the chat.
    expect((await c.owner.api.post("/activities/act-teamlab/comments", { text: "Zebra crossing" })).status).toBe(201);
    const money = (await c.owner.api.get<LedgerView>(`/trips/${TRIP}/expenses`)).body;
    await c.owner.api.post(`/trips/${TRIP}/expenses`, { title: "Dinner", amount: 9000, currency: money.currency, paidBy: c.owner.id, date: "2026-11-04", split: { mode: "equal", people: [c.owner.id, c.viewer.id, c.editor.id] } });
    await c.owner.api.post(`/trips/${TRIP}/todos`, { title: "Buy passes", assignee: c.owner.id });
    await c.owner.api.post(`/trips/${TRIP}/packing`, { label: "Mine", list: "mine" });
    // Deciding as a group: a poll option they made, their answer, and their private limit.
    expect((await c.owner.api.put(`/trips/${TRIP}/budget-limit`, { amountCad: 4321 })).status).toBe(200);
    const poll = await c.owner.api.post(`/trips/${TRIP}/polls`, { poll: "place", cityCode: "TYO" });
    expect(poll.status, poll.text).toBeLessThan(300);
    const before = (await c.viewer.api.get<LedgerView>(`/trips/${TRIP}/expenses`)).body.settleUp;

    const res = await c.owner.api.del("/me", words);
    expect(res.status, res.text).toBe(200);
    expect(res.body).toEqual({ deleted: [solo], left: [TRIP], passedOn: [{ tripId: TRIP, to: c.editor.id }] });

    const trip = (await c.editor.api.get<TripDetail>(`/trips/${TRIP}`)).body;
    expect(trip.role).toBe("owner");
    const after = (await c.viewer.api.get<LedgerView>(`/trips/${TRIP}/expenses`)).body;
    expect(after.settleUp.map((t) => [t.from, t.cents])).toEqual(before.map((t) => [t.from, t.cents]));
    expect(after.people.map((p) => p.name)).toContain("Former member");
    expect((await c.editor.api.get<TodosView>(`/trips/${TRIP}/todos`)).body.todos.find((t) => t.title === "Buy passes")).toMatchObject({ assignee: null });
    expect(files()).toBe(filesBefore + 1);
    const kept = (await c.viewer.api.get<DocumentsView>(`/trips/${TRIP}/documents`)).body.documents;
    expect(kept).toMatchObject([{ title: "Group booking", addedBy: { name: "Someone who left" } }]);
    expect((await c.viewer.api.get(`/files/${kept[0]!.fileId}`)).status).toBe(200);

    // Nothing left that points at them.
    const nodes = await h.db.query<{ labels: string[]; props: Record<string, unknown> }>("MATCH (n) RETURN labels(n) AS labels, properties(n) AS props");
    const still = nodes.filter((n) => JSON.stringify(n.props).includes(c.owner.id) || /Account Owner|Zebra crossing/.test(JSON.stringify(n.props)));
    expect(still).toEqual([]);
  });

  it("a member who isn't an owner just goes", async () => {
    const res = await c.friend.api.del("/me", words);
    expect(res.body).toEqual({ deleted: [], left: [TRIP], passedOn: [] });
    // The token from before is refused rather than bringing the account back; signing in again starts an empty one.
    const again = await startInstance(h);
    for (const api of [c.friend.api, client(again.app, c.friend.token)]) expect((await api.get("/trips")).status).toBe(401);
    await again.close();
    expect(await h.db.query("MATCH (u:User {id: $id}) RETURN u", { id: c.friend.id })).toEqual([]);
    await new Promise((r) => setTimeout(r, 1100));
    const fresh = await signIn(h.app, "Account Friend");
    expect(fresh.id).toBe(c.friend.id);
    expect((await fresh.api.get("/trips")).body).toEqual([]);
  });

  it("an AI app's token ends with the account, and never makes one", async () => {
    const who = await signIn(h.app, "Account Connector");
    const { token } = (await who.api.post<{ token: string }>("/me/ai-apps", {})).body;
    const call = async (t: string) => (await client(h.app, t).post("/mcp", {})).status;
    expect(await call(token)).not.toBe(401);
    // Even after signing up again, when the count of revoked tokens starts over.
    expect((await who.api.del("/me", words)).status).toBe(200);
    expect(await call(token)).toBe(401);
    await new Promise((r) => setTimeout(r, 1100));
    await signIn(h.app, "Account Connector");
    expect(await call(token)).toBe(401);
  });

  it("stops while the files can't be deleted, and can be sent again", async () => {
    const who = await signIn(h.app, "Account Unlucky");
    const trip = (await who.api.post<{ id: string }>("/trips", { name: "Stuck", startDate: "2027-09-01" })).body.id;
    const broken = { remove: () => Promise.reject(new Error("storage is down")), removeTrip: () => Promise.reject(new Error("storage is down")) };
    const deps = { repos: createRepositories(h.db), files: broken, demoTripId: null };
    await expect(deleteAccount(deps, who.id, null, { warn: () => undefined })).rejects.toMatchObject({ status: 503 });
    expect((await who.api.get(`/trips/${trip}`)).status).toBe(200);
    expect((await who.api.del("/me", words)).body).toMatchObject({ deleted: [trip] });
  });

  it("takes their name off what they sent and changed on a trip that stays", async () => {
    const who = await signIn(h.app, "Account Named");
    const invite = await c.editor.api.post<{ token: string }>(`/trips/${TRIP}/invites`, { role: "editor" });
    await who.api.post(`/invites/${invite.body.token}/accept`);
    await h.db.query(
      `MATCH (t:Trip {id: $trip})
       CREATE (t)-[:HAS_INBOX_ITEM]->(:InboxItem {id: 'ii-named', senderName: 'Account Named', appliedBy: 'Account Named'})
       CREATE (t)-[:HAS_INBOX_ITEM]->(:InboxItem {id: 'ii-other', sender: 'y@example.com', senderName: 'Somebody Else', appliedBy: 'Somebody Else'})
       CREATE (:Message {id: 'msg-named', kind: 'system', text: 'Gadaboo changed the plan for Account Named: moved a night', createdAt: '2026-01-01T00:00:00Z'})-[:IN]->(t)`,
      { trip: TRIP },
    );
    expect((await who.api.del("/me", words)).status).toBe(200);
    const items = await h.db.query<{ p: Record<string, unknown> }>("MATCH (i:InboxItem) WHERE i.id IN ['ii-named', 'ii-other'] RETURN properties(i) AS p ORDER BY i.id");
    expect(JSON.stringify(items[0])).not.toContain("Account Named");
    expect(items[1]!.p).toMatchObject({ senderName: "Somebody Else", appliedBy: "Somebody Else" });
    expect(await h.db.query("MATCH (m:Message {id: 'msg-named'}) RETURN m.text AS text")).toEqual([{ text: "Gadaboo changed the plan: moved a night" }]);
  });
});
