import type { ActivityPage, BudgetLimitView, DayDraftResult, DayDraftView, InviteIdea, LibraryActivity, PollsView, RainSwapView, RouteView, TripDetail, VotesView } from "@gadaboo/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { LiveHub } from "../src/live";
import { createRepositories } from "../src/repositories";
import { createDayDrafts } from "../src/services/day-draft";
import { createFlightPrices } from "../src/services/flights/service";
import { runReminders } from "../src/services/reminders/service";
import { client, signIn, startHarness, type Harness } from "./harness";

const TRIP = "asia-2027";
const MAIN = "route-main";
let h: Harness;
type Person = Awaited<ReturnType<typeof signIn>>;
let owner: Person;
let editor: Person;
let viewer: Person;
let outsider: Person;
const mails: { to: string; subject: string }[] = [];

const join = async (who: Person, role: string, body?: object) => {
  const invite = await owner.api.post(`/trips/${TRIP}/invites`, { role });
  return who.api.post(`/invites/${invite.body.token}/accept`, body);
};
const route = async (who = owner) => (await who.api.get<RouteView>(`/routes/${MAIN}`)).body;
const draft = async (query = "") => (await owner.api.get<DayDraftView>(`/routes/${MAIN}/day-draft${query}`)).body;
const vote = (who: Person, id: string, value: number, strong?: boolean) => who.api.put<LibraryActivity>(`/activities/${encodeURIComponent(id)}/vote`, { value, ...(strong === undefined ? {} : { strong }) });
const inCity = async (code: string, who = owner) => (await who.api.get<ActivityPage>(`/trips/${TRIP}/activities/page?city=${code}&limit=50`)).body.items;
const idea = async (who: Person, id: string) => (await who.api.get<LibraryActivity[]>(`/trips/${TRIP}/activities`)).body.find((a) => a.id === id)!;

beforeAll(async () => {
  h = await startHarness({
    mailer: {
      async send(mail) {
        mails.push(mail);
      },
    },
  });
  owner = await signIn(h.app, "Vote Owner");
  editor = await signIn(h.app, "Vote Editor");
  viewer = await signIn(h.app, "Vote Viewer");
  outsider = await signIn(h.app, "Vote Outsider");
  await owner.api.post(`/invites/${h.ownerInvite}/accept`);
  await join(editor, "editor");
  await join(viewer, "viewer");
  // The sample trip has a handful of ideas a city; the draft needs a starter list to choose from.
  const kinds = ["temple", "museum", "park", "restaurant", "market", "restaurant", "viewpoint", "museum", "temple", "restaurant"];
  const cities = ["TYO", "OSA", "SEL"].map((code) => ({ code, places: kinds.map((category, i) => ({ id: `cat-${code}-${i}`, title: `${category} ${i} in ${code}`, category, indoor: category === "museum", score: 1 - i / 20, off: i * 0.004 })) }));
  for (const { code, places } of cities) {
    await h.db.query(
      `MATCH (c:City {code: $code}), (t:Trip {id: $trip}) UNWIND $places AS p
       CREATE (a:Activity {id: p.id, title: p.title, category: p.category, indoor: p.indoor, score: p.score, catalogue: true, listed: true, durationMin: 75, lat: c.lat + p.off, lon: c.lon})
       CREATE (a)-[:IN]->(c) CREATE (a)-[:FOR]->(t)`,
      { code, trip: TRIP, places },
    );
  }
});

afterAll(async () => {
  await h?.close();
});

describe("must dos and the veto", () => {
  it("gives each member three must dos in a city and one veto on the trip", async () => {
    const tokyo = await inCity("TYO");
    expect(tokyo.length).toBeGreaterThan(5);
    for (const a of tokyo.slice(0, 3)) expect((await vote(viewer, a.id, 1, true)).body).toMatchObject({ myVote: 1, myStrong: true, musts: 1 });
    const over = await vote(viewer, tokyo[3]!.id, 1, true);
    expect(over.status).toBe(400);
    expect((await vote(viewer, tokyo[3]!.id, 1)).status).toBe(200);
    // Pressing the same one again is no fourth, another member has their own three, and taking one back frees it.
    expect((await vote(viewer, tokyo[0]!.id, 1, true)).status).toBe(200);
    expect((await vote(editor, tokyo[3]!.id, 1, true)).status).toBe(200);
    await vote(viewer, tokyo[0]!.id, 0);
    expect((await vote(viewer, tokyo[3]!.id, 1, true)).status).toBe(200);

    expect((await vote(viewer, tokyo[4]!.id, -1, true)).body).toMatchObject({ myVote: -1, myStrong: true, vetoed: true });
    expect((await vote(viewer, tokyo[5]!.id, -1, true)).status).toBe(400);
    // Others see that it was vetoed, never by whom.
    const seen = (await idea(owner, tokyo[4]!.id));
    expect(seen).toMatchObject({ vetoed: true, myVote: 0 });
    expect(JSON.stringify(seen)).not.toContain("Vote Viewer");
    expect((await viewer.api.get<VotesView>(`/trips/${TRIP}/votes`)).body.mine.veto?.activityId).toBe(tokyo[4]!.id);
    expect((await owner.api.get<VotesView>(`/trips/${TRIP}/votes`)).body.mine.veto).toBeNull();
  });

  it("keeps a must do when the same vote comes again without saying, and drops it for a plain one", async () => {
    const [, a] = await inCity("TYO");
    expect((await vote(viewer, a!.id, 1)).body.myStrong).toBe(true);
    expect((await vote(viewer, a!.id, 1, false)).body.myStrong).toBeUndefined();
  });

  it("holds the limit when several come at once", async () => {
    const seoul = (await inCity("SEL")).slice(0, 6);
    expect(seoul.length).toBe(6);
    const results = await Promise.all(seoul.map((a) => vote(editor, a.id, 1, true)));
    expect(results.filter((r) => r.status === 200)).toHaveLength(3);
  });
});

describe("the day draft", () => {
  it("shows days from the votes without writing anything, and says why an idea is left out", async () => {
    const before = await route();
    const d = await draft();
    expect(d.version).toBe(before.route.version);
    expect(d.stops.map((s) => s.stopId)).toEqual(before.stops.map((s) => s.id));
    const items = d.stops.flatMap((s) => s.days.flatMap((x) => x.items));
    expect(items.length).toBeGreaterThan(5);
    expect(new Set(items.map((i) => i.activityId)).size).toBe(items.length);
    const vetoed = (await inCity("TYO")).find((a) => a.vetoed)!;
    expect(items.map((i) => i.activityId)).not.toContain(vetoed.id);
    // Who voted what never leaves the server.
    expect(JSON.stringify(d)).not.toMatch(/fans|userId/);
    expect((await route()).stops).toEqual(before.stops);
  });

  it("plans the day the trip ends, on the last stop only", async () => {
    const view = await route();
    const d = await draft();
    const last = view.stops.at(-1)!;
    for (const s of view.stops) expect(d.stops.find((x) => x.stopId === s.id)!.days).toHaveLength(s.id === last.id ? s.nights + 1 : Math.max(1, s.nights));
    expect(d.stops.at(-1)!.days.at(-1)).toMatchObject({ stopDay: last.nights + 1, date: view.checks.returnDate });
    // A person's plan that day stays there when the days are drafted again.
    const [mine] = await inCity(last.city.code);
    const planned = await owner.api.put<RouteView>(`/stops/${last.id}/plans/${encodeURIComponent(mine!.id)}`, { day: last.nights + 1, startTime: "09:00", durationMin: 60 });
    expect(planned.status).toBe(200);
    const again = (await draft()).stops.at(-1)!.days.at(-1)!;
    expect(again.items.find((i) => i.activityId === mine!.id)).toMatchObject({ startTime: "09:00", kept: true });
    await owner.api.del(`/stops/${last.id}/plans/${encodeURIComponent(mine!.id)}`);
  });

  it("writes the draft once, keeps what people planned, and takes only its own work back", async () => {
    const before = await route();
    const byHand = before.stops.flatMap((s) => s.planned.map((p) => ({ stop: s.id, p })));
    const applied = await owner.api.put<DayDraftResult>(`/routes/${MAIN}/day-draft`, { version: before.route.version });
    expect(applied.status).toBe(200);
    const { view } = applied.body;
    expect(view.route.version).toBe(before.route.version + 1);
    const drafted = view.stops.flatMap((s) => s.planned.filter((p) => p.drafted === "added").map((p) => ({ stop: s.id, p })));
    expect(drafted.length).toBeGreaterThan(3);
    for (const { stop, p } of byHand) {
      const now = view.stops.find((s) => s.id === stop)!.planned.find((x) => x.id === p.id)!;
      expect(now).toBeTruthy();
      if (p.day) expect(now.day).toBe(p.day);
      if (p.startTime) expect(now).toMatchObject({ startTime: p.startTime, durationMin: p.durationMin });
    }
    // The draft was worked out for the old version: a second go with it is refused.
    expect((await owner.api.put(`/routes/${MAIN}/day-draft`, { version: before.route.version })).status).toBe(409);
    // Drafting again settles on the same days.
    const again = await owner.api.put<DayDraftResult>(`/routes/${MAIN}/day-draft`, { version: view.route.version });
    expect(again.body.view.stops.map((s) => s.planned.map((p) => [p.id, p.day, p.startTime]).sort())).toEqual(view.stops.map((s) => s.planned.map((p) => [p.id, p.day, p.startTime]).sort()));

    // Moving one makes it a person's: clearing the draft leaves it.
    const moved = drafted[0]!;
    await editor.api.put(`/stops/${moved.stop}/plans/${encodeURIComponent(moved.p.id)}`, { planned: true, startTime: "16:45" });
    const cleared = await owner.api.del<RouteView>(`/routes/${MAIN}/day-draft`);
    expect(cleared.status).toBe(200);
    const left = cleared.body.stops.flatMap((s) => s.planned.map((p) => p.id));
    expect(left.sort()).toEqual([...byHand.map((x) => x.p.id), moved.p.id].sort());
    const kept = cleared.body.stops.find((s) => s.id === moved.stop)!.planned.find((p) => p.id === moved.p.id)!;
    expect(kept.startTime).toBe("16:45");
    expect(kept.drafted).toBeUndefined();
    for (const { stop, p } of byHand) {
      const now = cleared.body.stops.find((s) => s.id === stop)!.planned.find((x) => x.id === p.id)!;
      expect([now.day ?? null, now.startTime ?? null]).toEqual([p.day ?? null, p.startTime ?? null]);
    }
    await editor.api.put(`/stops/${moved.stop}/plans/${encodeURIComponent(moved.p.id)}`, { planned: false });
  });

  it("gives back the time and length a person had set, and leaves alone what they changed meanwhile", async () => {
    const start = await route();
    const spare = (await draft()).stops.flatMap((s) => s.days.flatMap((d) => d.items.filter((i) => i.mark === "added" && i.role === "sight").map((i) => ({ stop: s.stopId, id: i.activityId }))));
    const [timed, gone] = spare as [{ stop: string; id: string }, { stop: string; id: string }];
    const path = (x: { stop: string; id: string }) => `/stops/${x.stop}/plans/${encodeURIComponent(x.id)}`;
    await editor.api.put(path(timed), { startTime: "15:00", durationMin: 50 });
    await editor.api.put(path(gone), {});
    const repos = createRepositories(h.db);
    const drafts = createDayDrafts(repos);

    // Someone takes an idea off between the draft being worked out and written: it stays off.
    const load = repos.routes.writeDraft;
    const racing = createDayDrafts({
      ...repos,
      routes: {
        ...repos.routes,
        writeDraft: async (...args: Parameters<typeof load>) => {
          await repos.routes.unplan(gone.stop, gone.id);
          return load(...args);
        },
      },
    });
    await racing.apply(MAIN, (await route()).route.version);
    const planned = async () => (await route()).stops.flatMap((s) => s.planned.map((p) => ({ stop: s.id, ...p })));
    expect((await planned()).some((p) => p.id === gone.id)).toBe(false);
    expect((await planned()).find((p) => p.id === timed.id)).toMatchObject({ startTime: "15:00", drafted: "scheduled" });
    // Again, now from the drafted state, then off.
    await drafts.apply(MAIN, (await route()).route.version);
    await owner.api.del(`/routes/${MAIN}/day-draft`);
    const back = (await planned()).find((p) => p.id === timed.id)!;
    expect([back.day ?? null, back.startTime, back.durationMin, back.drafted]).toEqual([null, "15:00", 50, undefined]);
    await editor.api.del(path(timed));
    expect((await route()).stops.map((s) => s.planned.map((p) => p.id).sort())).toEqual(start.stops.map((s) => s.planned.map((p) => p.id).sort()));
  });

  it("lets one draft at a time in", async () => {
    const version = (await route()).route.version;
    const tries = await Promise.all([1, 2, 3].map(() => owner.api.put<DayDraftResult>(`/routes/${MAIN}/day-draft`, { version })));
    expect(tries.map((t) => t.status).sort()).toEqual([200, 409, 409]);
    // Held by a writer: nobody else reads half of it and writes on top, or clears it.
    await h.db.query("MATCH (r:Route {id: $id}) SET r.draftUntil = $until, r.draftBy = 'someone'", { id: MAIN, until: new Date(Date.now() + 60_000).toISOString() });
    const now = (await route()).route.version;
    expect((await owner.api.put(`/routes/${MAIN}/day-draft`, { version: now })).status).toBe(409);
    expect((await owner.api.del(`/routes/${MAIN}/day-draft`)).status).toBe(409);
    // One that never finished lets go in the end.
    await h.db.query("MATCH (r:Route {id: $id}) SET r.draftUntil = '2020-01-01T00:00:00.000Z'", { id: MAIN });
    expect((await owner.api.del(`/routes/${MAIN}/day-draft`)).status).toBe(200);
  });

  it("lets viewers look but not write, and nobody else in", async () => {
    const version = (await route()).route.version;
    expect((await viewer.api.get(`/routes/${MAIN}/day-draft`)).status).toBe(200);
    expect((await viewer.api.put(`/routes/${MAIN}/day-draft`, { version })).status).toBe(403);
    expect((await viewer.api.del(`/routes/${MAIN}/day-draft`)).status).toBe(403);
    for (const path of ["day-draft", "rain-swaps"]) expect((await outsider.api.get(`/routes/${MAIN}/${path}`)).status).toBe(404);
  });

  it("offers indoor swaps for planned outdoor days", async () => {
    const version = (await route()).route.version;
    await owner.api.put(`/routes/${MAIN}/day-draft`, { version });
    const swaps = await viewer.api.get<RainSwapView[]>(`/routes/${MAIN}/rain-swaps`);
    expect(swaps.status).toBe(200);
    const planned = new Set((await route()).stops.flatMap((s) => s.planned.map((p) => p.id)));
    for (const s of swaps.body) {
      expect(planned.has(s.outId)).toBe(true);
      expect(planned.has(s.inId)).toBe(false);
    }
    await owner.api.del(`/routes/${MAIN}/day-draft`);
  });
});

describe("voting deadlines", () => {
  it("shows who has voted and nudges the rest once a day", async () => {
    const view = (await owner.api.get<VotesView>(`/trips/${TRIP}/votes`)).body;
    expect(view.members.find((m) => m.name === "Vote Viewer")!.started).toBe(true);
    expect(view.members.find((m) => m.name === "Vote Owner")).toEqual({ id: owner.id, name: "Vote Owner", started: false, done: false });
    expect((await viewer.api.post(`/trips/${TRIP}/votes/remind`, {})).status).toBe(403);
    await editor.api.put(`/trips/${TRIP}/votes/done`, { done: true });
    const first = (await owner.api.post(`/trips/${TRIP}/votes/remind`, {})).body;
    const waiting = view.members.length - 2;
    expect(first.sent + first.already + first.unreachable).toBe(waiting);
    const second = (await owner.api.post(`/trips/${TRIP}/votes/remind`, {})).body;
    expect(second.sent).toBe(0);
    expect(second.already).toBe(first.sent);
  });

  it("turns the votes into days when everyone is done", async () => {
    expect((await viewer.api.post(`/trips/${TRIP}/votes/round`, {})).status).toBe(403);
    const started = (await owner.api.post<VotesView>(`/trips/${TRIP}/votes/round`, {})).body;
    expect(started.round?.startedBy).toBe("Vote Owner");
    expect(started.members.every((m) => !m.done)).toBe(true);
    const hours = (Date.parse(started.round!.endsAt) - Date.now()) / 3_600_000;
    expect(hours).toBeGreaterThan(23.9);
    expect(hours).toBeLessThanOrEqual(24);
    const repos = createRepositories(h.db);
    for (const m of started.members) if (![owner.id, editor.id, viewer.id].includes(m.id)) await repos.votes.setDone(TRIP, m.id, true);
    await owner.api.put(`/trips/${TRIP}/votes/done`, { done: true });
    const mid = (await editor.api.put<VotesView>(`/trips/${TRIP}/votes/done`, { done: true })).body;
    expect(mid.round).not.toBeNull();
    // Two last ones at once end it once.
    const version = (await route()).route.version;
    const [last] = await Promise.all([viewer.api.put<VotesView>(`/trips/${TRIP}/votes/done`, { done: true }), viewer.api.put(`/trips/${TRIP}/votes/done`, { done: true })]);
    expect(last.status).toBe(200);
    const after = (await owner.api.get<VotesView>(`/trips/${TRIP}/votes`)).body;
    expect(after.round).toBeNull();
    expect(after.plannedAt).toBeTruthy();
    const view = await route();
    expect(view.route.version).toBe(version + 1);
    expect(view.stops.some((s) => s.planned.some((p) => p.drafted === "added"))).toBe(true);
    await owner.api.del(`/routes/${MAIN}/day-draft`);
  });

  it("doesn't say days were planned when nobody voted", async () => {
    const trip = (await owner.api.post<{ id: string }>("/trips", { name: "No votes", startDate: "2027-09-01" })).body.id;
    await owner.api.post(`/trips/${trip}/votes/round`, {});
    const view = (await owner.api.put<VotesView>(`/trips/${trip}/votes/done`, { done: true })).body;
    expect(view.round).toBeNull();
    expect(view.plannedAt).toBeNull();
    await owner.api.del(`/trips/${trip}`);
  });

  it("ends a passed deadline from the daily job", async () => {
    await owner.api.post(`/trips/${TRIP}/votes/round`, { hours: 1 });
    await h.db.query("MATCH (t:Trip {id: $id}) SET t.voteEndsAt = '2020-01-01T00:00:00.000Z'", { id: TRIP });
    const repos = createRepositories(h.db);
    const result = await runReminders(
      { repos, flights: createFlightPrices({ config: h.config, repos }), telegram: null, mailer: null, publicWebUrl: "https://gadaboo.test" },
      { today: "2026-06-01", log: { info() {}, warn() {} } },
    );
    expect(result.votesEnded).toBe(1);
    expect((await route()).stops.some((s) => s.planned.some((p) => p.drafted))).toBe(true);
    await owner.api.del(`/routes/${MAIN}/day-draft`);
  });
});

describe("group polls", () => {
  it("finds dates that suit everyone, and only the owner sets them", async () => {
    expect((await viewer.api.post(`/trips/${TRIP}/polls`, { poll: "dates", from: "2027-05-01", to: "2027-06-15" })).status).toBe(403);
    expect((await editor.api.post(`/trips/${TRIP}/polls`, { poll: "dates", from: "2027-06-15", to: "2027-05-01" })).status).toBe(400);
    const made = (await editor.api.post<PollsView>(`/trips/${TRIP}/polls`, { poll: "dates", from: "2027-05-10", to: "2027-07-20" })).body;
    const option = made.options[0]!;
    expect(option).toMatchObject({ yes: 1, mine: "yes" });
    expect(option.waiting).toContain("Vote Viewer");
    expect((await editor.api.post(`/trips/${TRIP}/polls`, { poll: "dates", from: "2027-05-10", to: "2027-07-20" })).status).toBe(400);
    const answered = (await viewer.api.put<PollsView>(`/poll-options/${option.id}/answer`, { answer: "no" })).body.options[0]!;
    expect(answered).toMatchObject({ yes: 1, no: 1, mine: "no", cant: ["Vote Viewer"] });
    expect((await outsider.api.put(`/poll-options/${option.id}/answer`, { answer: "yes" })).status).toBe(404);
    expect((await outsider.api.get(`/trips/${TRIP}/polls`)).status).toBe(404);
    expect((await editor.api.post(`/poll-options/${option.id}/choose`)).status).toBe(403);
    expect((await owner.api.post(`/poll-options/${option.id}/choose`)).status).toBe(200);
    expect((await owner.api.get<TripDetail>(`/trips/${TRIP}`)).body.trip).toMatchObject({ startDate: "2027-05-10", latestReturn: "2027-07-20" });
    expect((await viewer.api.del(`/poll-options/${option.id}`)).status).toBe(403);
    expect((await editor.api.del<PollsView>(`/poll-options/${option.id}`)).body.options).toEqual([]);
  });

  it("picks a place by counts alone and adds it to the route", async () => {
    expect((await editor.api.post(`/trips/${TRIP}/polls`, { poll: "place", cityCode: "ZZZ" })).status).toBe(400);
    const here = new Set((await route()).stops.map((s) => s.city.code));
    const cities = await h.db.query<{ code: string }>("MATCH (c:City) RETURN c.code AS code ORDER BY code", {});
    const code = cities.find((c) => !here.has(c.code))!.code;
    const option = (await editor.api.post<PollsView>(`/trips/${TRIP}/polls`, { poll: "place", cityCode: code })).body.options[0]!;
    const view = (await viewer.api.put<PollsView>(`/poll-options/${option.id}/answer`, { answer: "no" })).body.options[0]!;
    expect(view).toMatchObject({ no: 1, cant: [], waiting: [] });
    // Two editors at once add it once.
    const chosen = await Promise.all([editor, owner].map((who) => who.api.post(`/poll-options/${option.id}/choose`)));
    expect(chosen.map((c) => c.body.routeId)).toEqual([MAIN, MAIN]);
    expect((await route()).stops.filter((s) => s.city.code === code)).toHaveLength(1);
  });
});

describe("what a vote gives away", () => {
  it("names nobody in live updates about votes and ideas, except to the person themselves", () => {
    const hub = new LiveHub();
    const seen: Record<string, unknown[]> = { a: [], b: [] };
    for (const id of ["a", "b"]) hub.connect("t", { id, name: id }, { write: (chunk) => void (chunk.startsWith("event: change") && seen[id]!.push(JSON.parse(chunk.split("data: ")[1]!))), end() {} });
    hub.publish("t", { kind: "activities" }, "a");
    hub.publish("t", { kind: "votes" }, "a");
    hub.publish("t", { kind: "todos" }, "a");
    expect(seen.a!.map((c) => (c as { by: string }).by)).toEqual(["a", "a", "a"]);
    expect(seen.b!.map((c) => (c as { by: string }).by)).toEqual(["system", "system", "a"]);
    hub.closeAll();
  });

  it("counts a place on two trips for each trip's own members", async () => {
    const other = (await outsider.api.post("/trips", { name: "Another trip", startDate: "2027-05-10" })).body as { id: string };
    const shared = (await inCity("TYO")).find((a) => !a.vetoed && !a.musts)!;
    await h.db.query("MATCH (a:Activity {id: $id}), (t:Trip {id: $trip}) CREATE (a)-[:FOR]->(t)", { id: shared.id, trip: other.id });
    const repos = createRepositories(h.db);
    expect(await repos.activities.vote(other.id, outsider.id, shared.id, -1, true)).toBe(true);
    expect((await repos.activities.get(TRIP, owner.id, shared.id))?.vetoed ?? false).toBe(false);
    expect((await repos.activities.get(other.id, outsider.id, shared.id))?.vetoed).toBe(true);
    await h.db.query("MATCH (a:Activity {id: $id})-[f:FOR]->(:Trip {id: $trip}) DELETE f", { id: shared.id, trip: other.id });
    await repos.activities.vote(TRIP, outsider.id, shared.id, 0);
  });
});

describe("private budget limits", () => {
  it("shows each person only their own, and the group's number once three have answered", async () => {
    const path = `/trips/${TRIP}/budget-limit`;
    expect((await outsider.api.get(path)).status).toBe(404);
    await owner.api.put(path, { amountCad: 4000 });
    const two = (await editor.api.put<BudgetLimitView>(path, { amountCad: 2380 })).body;
    expect(two).toMatchObject({ mine: 2380, answered: 2, groupLimitCad: null, needed: 3 });
    const three = (await viewer.api.put<BudgetLimitView>(path, { amountCad: 3000 })).body;
    expect(three).toMatchObject({ mine: 3000, answered: 3, groupLimitCad: 2350 });
    expect(JSON.stringify(three)).not.toContain("2380");
    expect(JSON.stringify(await owner.api.get(`/trips/${TRIP}`))).not.toContain("2380");
    expect((await editor.api.put<BudgetLimitView>(path, { amountCad: null })).body).toMatchObject({ mine: null, answered: 2, groupLimitCad: null });
  });
});

describe("voting from the invite", () => {
  it("shows ideas without votes to anyone with the link, and counts the votes once they join", async () => {
    const invite = await owner.api.post(`/trips/${TRIP}/invites`, { role: "viewer" });
    const anyone = client(h.app);
    const ideas = await anyone.get<InviteIdea[]>(`/invites/${invite.body.token}/ideas`);
    expect(ideas.status).toBe(200);
    expect(ideas.body.length).toBeGreaterThan(3);
    expect(Object.keys(ideas.body[0]!).sort()).toEqual(["category", "cityName", "cover", "id", "summary", "title"]);
    expect((await anyone.get("/invites/not-a-real-token/ideas")).status).toBe(404);
    const [yes, no] = ideas.body;
    const joined = await outsider.api.post(`/invites/${invite.body.token}/accept`, {
      votes: [
        { activityId: yes!.id, value: 1 },
        { activityId: no!.id, value: -1 },
        { activityId: "nope", value: 1 },
      ],
    });
    expect(joined.status).toBe(200);
    expect((await idea(outsider, yes!.id)).myVote).toBe(1);
    expect((await idea(outsider, no!.id)).myVote).toBe(-1);
  });
});
