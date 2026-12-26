import type { AuthToken, ClaimResult, ExpenseView, LibraryActivity, Me, TasteView, TripListItem } from "@gadaboo/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createRepositories } from "../src/repositories";
import { mapRepository } from "../src/repositories/map";
import { claimGuest, deleteStaleGuests } from "../src/services/guests/service";
import { client, signIn, startHarness, type Harness } from "./harness";

/** Guests (spec feature 2): starting without an account, what needs one, signing up with everything kept, and cleanup. */

let h: Harness;
let ipCounter = 0;

/** A new guest from its own address (each address may make three a day). */
async function newGuest(app = h.app, ip = `10.0.0.${++ipCounter}`, body: object = {}) {
  const res = await app.inject({ method: "POST", url: "/auth/guest", payload: body, remoteAddress: ip });
  const json = res.json() as AuthToken & { error?: { code: string } };
  return { status: res.statusCode, body: json, token: json.token, id: json.user?.id, api: client(app, json.token) };
}

const silent = { info: () => undefined, warn: () => undefined };

beforeAll(async () => {
  h = await startHarness();
});
afterAll(async () => {
  await h?.close();
});

describe("starting as a guest", () => {
  it("says guests are open and Turnstile isn't checked here", async () => {
    const config = await client(h.app).get("/auth/config");
    expect(config.body).toMatchObject({ guests: true, turnstileSiteKey: null });
  });

  it("makes a guest account with a 30-day token that /me knows is a guest", async () => {
    const g = await newGuest();
    expect(g.status).toBe(200);
    expect(g.id).toMatch(/^guest_/);
    expect(g.body.user).toMatchObject({ name: "Guest", guest: true });
    const me = await g.api.get<Me>("/me");
    expect(me.body).toMatchObject({ id: g.id, guest: true });
    expect(me.body.guestSince).toBeTruthy();
  });

  it("lets three guests start from one address a day", async () => {
    const ip = "10.9.9.9";
    for (let i = 0; i < 3; i++) expect((await newGuest(h.app, ip)).status).toBe(200);
    const fourth = await newGuest(h.app, ip);
    expect(fourth.status).toBe(429);
  });

  it("plans up to two trips, then asks to sign up", async () => {
    const g = await newGuest();
    expect((await g.api.post("/trips", { name: "One", startDate: "2027-08-01" })).status).toBe(201);
    expect((await g.api.post("/trips", { name: "Two", startDate: "2027-09-01" })).status).toBe(201);
    const third = await g.api.post("/trips", { name: "Three", startDate: "2027-10-01" });
    expect(third.status).toBe(403);
    expect(third.body.error.code).toBe("sign_up_needed");
  });

  it("needs an account to invite, join, share a calendar, use the inbox address or Telegram", async () => {
    const g = await newGuest();
    const trip = (await g.api.post<{ id: string }>("/trips", { name: "Solo", startDate: "2027-08-01" })).body.id;
    const blocked = [
      await g.api.post(`/trips/${trip}/invites`, { role: "editor" }),
      await g.api.post(`/invites/${h.ownerInvite}/accept`),
      await g.api.get(`/trips/${trip}/calendar`),
      await g.api.post(`/trips/${trip}/calendar`, {}),
      await g.api.post(`/trips/${trip}/inbox/address`),
      await g.api.post(`/trips/${trip}/telegram/code`),
      await g.api.post(`/routes/${(await g.api.get<{ routes: { id: string }[] }>(`/trips/${trip}`)).body.routes?.[0]?.id ?? "none"}/share`, {}),
    ];
    for (const res of blocked) {
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe("sign_up_needed");
    }
    // Everything else on their own trip works.
    expect((await g.api.get(`/trips/${trip}`)).status).toBe(200);
    expect((await g.api.post("/activities", { tripId: trip, cityCode: "TYO", title: "Ramen crawl" })).status).toBe(201);
    const inbox = await g.api.get(`/trips/${trip}/inbox`);
    expect(inbox.status).toBe(200);
    expect(inbox.body.address).toBeNull();
  });
});

describe("signing up keeps everything", () => {
  it("doesn't give an account a second veto on a trip both were on", async () => {
    const g = await newGuest();
    const trip = (await g.api.post<{ id: string }>("/trips", { name: "Both on it", startDate: "2027-08-01" })).body.id;
    const add = async (title: string) => (await g.api.post<LibraryActivity>("/activities", { tripId: trip, cityCode: "TYO", title })).body.id;
    const [a, b, c] = [await add("First idea"), await add("Second idea"), await add("Third idea")];
    const ben = await signIn(h.app, "Claiming Ben");
    await h.db.query("MATCH (u:User {id: $id}), (t:Trip {id: $trip}) CREATE (u)-[:MEMBER_OF {role: 'editor'}]->(t)", { id: ben.id, trip });
    expect((await ben.api.put(`/activities/${a}/vote`, { value: -1, strong: true })).status).toBe(200);
    expect((await g.api.put(`/activities/${b}/vote`, { value: -1, strong: true })).status).toBe(200);
    expect((await g.api.put(`/activities/${c}/vote`, { value: 1, strong: true })).status).toBe(200);
    expect((await ben.api.post<ClaimResult>("/auth/claim", { guestToken: g.token })).body.votes).toBe(2);
    const mine = (await ben.api.get<LibraryActivity[]>(`/trips/${trip}/activities`)).body;
    const vote = (id: string) => { const x = mine.find((i) => i.id === id)!; return [x.myVote, x.myStrong ?? false]; };
    expect([vote(a), vote(b), vote(c)]).toEqual([[-1, true], [-1, false], [1, true]]);
  });

  it("moves the guest's trips, ideas, votes, comments, expenses, to-dos and taste to the account", async () => {
    const g = await newGuest();
    const trip = (await g.api.post<{ id: string }>("/trips", { name: "Guest trip", startDate: "2027-08-01" })).body.id;
    const idea = (await g.api.post<LibraryActivity>("/activities", { tripId: trip, cityCode: "TYO", title: "Tsukiji breakfast" })).body;
    expect((await g.api.put(`/activities/${idea.id}/vote`, { value: 1 })).status).toBe(200);
    expect((await g.api.post(`/activities/${idea.id}/comments`, { text: "Early start" })).status).toBe(201);
    const expense = await g.api.post<ExpenseView>(`/trips/${trip}/expenses`, {
      title: "Sushi",
      amount: 3000,
      currency: "CAD",
      paidBy: g.id,
      date: "2027-08-02",
      split: { mode: "equal", people: [g.id] },
    });
    expect(expense.status).toBe(201);
    expect((await g.api.post(`/trips/${trip}/todos`, { title: "Book the hotel", scope: "group", assignee: g.id })).status).toBe(201);
    expect((await g.api.put<TasteView>("/me/taste", { tags: ["food"], pace: "packed" })).status).toBe(200);

    expect((await g.api.put(`/trips/${trip}/budget-limit`, { amountCad: 900 })).status).toBe(200);
    expect((await g.api.put(`/trips/${trip}/votes/done`, { done: true })).status).toBe(200);
    expect((await g.api.post(`/trips/${trip}/polls`, { poll: "dates", from: "2027-08-01", to: "2027-08-05" })).status).toBe(201);

    // A guest token can't claim, and the body must be a guest token.
    expect((await g.api.post("/auth/claim", { guestToken: g.token })).status).toBe(403);
    const ana = await signIn(h.app, "Claiming Ana");
    expect((await ana.api.post("/auth/claim", { guestToken: ana.token })).status).toBe(400);

    const claimed = await ana.api.post<ClaimResult>("/auth/claim", { guestToken: g.token });
    expect(claimed.status).toBe(200);
    expect(claimed.body).toMatchObject({ trips: [trip], votes: 1, comments: 1, expenses: 1, taste: true });

    expect((await ana.api.get(`/trips/${trip}/budget-limit`)).body.mine).toBe(900);
    expect((await ana.api.get(`/trips/${trip}/votes`)).body.mine.done).toBe(true);
    expect((await ana.api.get(`/trips/${trip}/polls`)).body.options[0].mine).toBe("yes");
    const trips = (await ana.api.get<TripListItem[]>("/trips")).body;
    expect(trips.find((t) => t.id === trip)).toMatchObject({ role: "owner" });
    const library = (await ana.api.get<LibraryActivity[]>(`/cities/TYO/activities?tripId=${trip}`)).body;
    expect(library.find((a) => a.id === idea.id)).toMatchObject({ myVote: 1 });
    const expenses = (await ana.api.get<{ expenses: ExpenseView[] }>(`/trips/${trip}/expenses`)).body;
    const sushi = (Array.isArray(expenses) ? expenses : expenses.expenses).find((e: ExpenseView) => e.title === "Sushi")!;
    expect(sushi.paidBy).toBe(ana.id);
    expect(sushi.shares).toEqual([{ personId: ana.id, cents: 3000 }]);
    const todos = (await ana.api.get<{ title: string; assignee: string | null }[]>(`/trips/${trip}/todos`)).body;
    expect(JSON.stringify(todos)).toContain(ana.id);
    expect(JSON.stringify(todos)).not.toContain(g.id!);
    expect((await ana.api.get<TasteView>("/me/taste")).body.taste).toMatchObject({ tags: ["food"], pace: "packed" });

    // The guest is gone, and nothing points at it any more.
    const left = await h.db.query<{ n: number }>("MATCH (n) WHERE n.id = $id OR n.createdBy = $id OR n.paidBy = $id RETURN count(n) AS n", { id: g.id });
    expect(Number(left[0]!.n)).toBe(0);
  });
});

describe("signing up with an account that has the same things", () => {
  const [early, middle, late] = ["2027-01-01T08:00:00.000Z", "2027-01-02T08:00:00.000Z", "2027-01-03T08:00:00.000Z"];

  /** A guest's trip with two ideas and two areas, and an account that is on it too. */
  async function bothOn(name: string) {
    const repos = createRepositories(h.db);
    const map = mapRepository(h.db);
    const g = await newGuest();
    const account = await signIn(h.app, name);
    const { id: tripId } = await repos.trips.create(g.id, { name, startDate: "2027-08-01" });
    await repos.trips.setMemberRole(tripId, account.id, "editor");
    const idea = (title: string) => repos.activities.create(g.id, { tripId, cityCode: "TYO", title, tags: [] });
    const area = (title: string) => repos.explorer.createArea(g.id, { tripId, cityCode: "TYO", name: title, vibes: [] });
    return { repos, map, g, account, tripId, ideas: [await idea("One"), await idea("Two")] as const, areas: [await area("One"), await area("Two")] as const };
  }

  it("keeps a place both saved once, with the first date", async () => {
    const { repos, map, g, account, ideas } = await bothOn("Saving Sam");
    await map.save(g.id, ideas[0], early);
    await map.save(account.id, ideas[0], late);
    await map.save(g.id, ideas[1], late);
    await map.save(account.id, ideas[1], middle);
    await claimGuest(repos, g.id, account.id);
    const saved = (await map.saved(account.id)).map((p) => [p.id, p.savedAt]);
    expect(saved.sort()).toEqual([[ideas[0], early], [ideas[1], middle]].sort());
  });

  it("keeps the account's own price watch where both watch, and brings the others", async () => {
    const { repos, g, account, areas } = await bothOn("Watching Wes");
    await repos.watches.set("area", areas[0], g.id, { thresholdPct: 30, targetCad: 90, baselineCad: 200 });
    await repos.watches.set("area", areas[0], account.id, { thresholdPct: 10, targetCad: null, baselineCad: 150 });
    await repos.watches.set("area", areas[1], g.id, { thresholdPct: 25, targetCad: 80, baselineCad: 100 });
    await claimGuest(repos, g.id, account.id);
    expect(await repos.watches.list("area", areas[0])).toMatchObject([{ userId: account.id, thresholdPct: 10, targetCad: null, baselineCad: 150 }]);
    expect(await repos.watches.list("area", areas[1])).toMatchObject([{ userId: account.id, thresholdPct: 25, targetCad: 80, baselineCad: 100 }]);
  });

  it.each([
    ["the guest", late, early],
    ["the account", early, late],
  ])("keeps the later chat position when %s had read further", async (_who, guestAt, accountAt) => {
    const { repos, g, account, tripId } = await bothOn("Reading Ros");
    await repos.chat.markRead(tripId, g.id, guestAt);
    await repos.chat.markRead(tripId, account.id, accountAt);
    await claimGuest(repos, g.id, account.id);
    expect((await repos.chat.unread(tripId, account.id)).readUpTo).toBe(late);
  });

  it("names the account once in a message and a to-do that had both, and makes the guest's messages its own", async () => {
    const { repos, g, account, tripId } = await bothOn("Mentioned Mo");
    for (const [n, ids] of [[g.id, account.id, "x"], [account.id, g.id], [g.id]].entries()) {
      await repos.chat.create({ id: `msg_${tripId}_${n}`, tripId, kind: "member", text: "Hi", createdAt: early, authorId: g.id, mentionsJson: JSON.stringify(ids) });
      await repos.todos.create(tripId, { id: `todo_${tripId}_${n}`, title: "Pack", scope: "each", assignee: null, done: false, doneAt: null, completedBy: null, doneBy: JSON.stringify(ids), createdBy: g.id, createdAt: early } as Parameters<typeof repos.todos.create>[1]);
    }
    await claimGuest(repos, g.id, account.id);
    const messages = (await repos.chat.page(tripId, null, 10)).sort((a, b) => a.id.localeCompare(b.id));
    expect(messages.map((m) => JSON.parse(m.mentionsJson!))).toEqual([[account.id, "x"], [account.id], [account.id]]);
    expect(new Set(messages.map((m) => m.authorId))).toEqual(new Set([account.id]));
    const todos = (await repos.todos.list(tripId)).sort((a, b) => a.id.localeCompare(b.id));
    expect(todos.map((t) => t.doneBy)).toEqual([[account.id, "x"], [account.id], [account.id]]);
  });

  it("keeps the account's own settings, and one record of a notice or a suggestion both got", async () => {
    const { repos, g, account, tripId, ideas } = await bothOn("Settled Sol");
    for (const id of [g.id, account.id]) {
      await repos.users.setUsername(id, id === g.id ? "sol-guest" : "sol-account");
      await repos.notify.setSettings(id, JSON.stringify({ of: id }));
      await repos.reminders.setEmail(tripId, id, id === g.id);
      await repos.notify.claim(`${id}|2027-01-01|same`, id, "2027-01-01", "claim");
      await repos.recommend.recordShown({ tripId, stopId: "stop-x", userId: id, basis: "votes", rows: [{ activityId: ideas[0], position: 0, because: "votes" }], now: early });
    }
    await claimGuest(repos, g.id, account.id);
    expect(await repos.users.byUsername("sol-account")).toMatchObject({ id: account.id });
    expect(await repos.users.byUsername("sol-guest")).toBeNull();
    expect((await repos.notify.settings(account.id))?.json).toBe(JSON.stringify({ of: account.id }));
    expect((await repos.reminders.settings(tripId))?.members).toMatchObject([{ id: account.id, digestEmail: false }]);
    const notices = await h.db.query<{ id: string }>("MATCH (n:NoticeSent) WHERE n.id ENDS WITH '|same' RETURN n.id AS id", {});
    expect(notices.map((n) => n.id)).toEqual([`${account.id}|2027-01-01|same`]);
    const shown = await h.db.query<{ userId: string; times: number }>("MATCH (s:SuggestionShown {tripId: $tripId}) RETURN s.userId AS userId, s.times AS times", { tripId });
    expect(shown.map((s) => [s.userId, Number(s.times)])).toEqual([[account.id, 2]]);
  });

  it("does nothing more when the same claim is sent again", async () => {
    const { repos, map, g, account, ideas } = await bothOn("Twice Tia");
    await map.save(g.id, ideas[0], early);
    await claimGuest(repos, g.id, account.id);
    await claimGuest(repos, g.id, account.id);
    expect(await map.saved(account.id)).toHaveLength(1);
  });
});

describe("cleanup", () => {
  it("deletes guests not seen for 30 days with the trips only they were on", async () => {
    const old = await newGuest();
    const oldTrip = (await old.api.post<{ id: string }>("/trips", { name: "Forgotten", startDate: "2027-08-01" })).body.id;
    const fresh = await newGuest();
    await fresh.api.post("/trips", { name: "Fresh", startDate: "2027-08-01" });
    const longAgo = new Date(Date.now() - 40 * 86_400_000).toISOString();
    await h.db.query("MATCH (u:User {id: $id}) SET u.lastSeenAt = $at", { id: old.id, at: longAgo });

    const repos = createRepositories(h.db);
    expect(await deleteStaleGuests(repos, new Date(), silent, { dryRun: true })).toBe(0);
    expect(await deleteStaleGuests(repos, new Date(), silent)).toBeGreaterThanOrEqual(1);
    const count = async (q: string, params: Record<string, unknown>) => Number((await h.db.query<{ n: number }>(q, params))[0]!.n);
    expect(await count("MATCH (u:User {id: $id}) RETURN count(u) AS n", { id: old.id })).toBe(0);
    expect(await count("MATCH (t:Trip {id: $id}) RETURN count(t) AS n", { id: oldTrip })).toBe(0);
    expect(await count("MATCH (u:User {id: $id}) RETURN count(u) AS n", { id: fresh.id })).toBe(1);
  });

  it("takes the mail held for a guest with them", async () => {
    const repos = createRepositories(h.db);
    const old = await newGuest();
    const held = await repos.inbox.holdMessage({ userId: old.id, from: "a@example.test", fromName: null, subject: "Hotel", text: "Booked", items: null, verified: false, travellers: 1, note: null });
    await repos.guests.remove(old.id);
    const left = await h.db.query<{ n: number }>("MATCH (m:HeldMessage {id: $held}) RETURN count(m) AS n", { held });
    expect(Number(left[0]!.n)).toBe(0);
  });
});

describe("with Turnstile", () => {
  let t: Harness;
  const checked: string[] = [];
  beforeAll(async () => {
    t = await startHarness({
      env: { TURNSTILE_SITE_KEY: "site-key", TURNSTILE_SECRET: "turnstile-test-secret", NODE_ENV: "test" },
      turnstileFetch: (async (_url: string, init: RequestInit) => {
        const body = new URLSearchParams(String(init.body));
        checked.push(body.get("response") ?? "");
        return new Response(JSON.stringify({ success: body.get("response") === "pass" }), { status: 200 });
      }) as unknown as typeof fetch,
    });
  });
  afterAll(async () => {
    await t?.close();
  });

  it("asks Cloudflare about the token and refuses a guest without a good one", async () => {
    expect((await client(t.app).get("/auth/config")).body.turnstileSiteKey).toBe("site-key");
    expect((await newGuest(t.app, "10.1.0.1")).status).toBe(403);
    expect((await newGuest(t.app, "10.1.0.1", { turnstileToken: "fail" })).status).toBe(403);
    expect((await newGuest(t.app, "10.1.0.1", { turnstileToken: "pass" })).status).toBe(200);
    expect(checked).toEqual(["fail", "pass"]);
  });
});
