import { PROPOSAL_STALE_MESSAGE, type AssistantProposalResult, type AssistantTurn, type ChangeSetUndoResult, type RouteView } from "@gadaboo/contracts";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { RoundRequest } from "../src/ai";
import { createScriptedAdapter, type ScriptStep } from "../src/ai/scripted";
import { createRepositories } from "../src/repositories";
import { cypher } from "../src/repositories/queries";
import { createChangeSets, RunFailed } from "../src/services/changesets/service";
import type { Op } from "../src/services/changesets/ops";
import { createGuards } from "../src/services/guards";
import { signIn, startHarness, type Harness } from "./harness";
import { routeKit } from "./route-kit";

/**
 * Lists of changes: checked in the order they run, each against the route the
 * ones before it leave, with bookings and dates judged at the end. Accepted
 * means it runs; refused means nothing was written.
 */

const CHANGED = "Someone changed the plan";

let steps: ((request: RoundRequest) => ScriptStep)[] = [];
/** Runs once while the place lookup for a new idea is out: after the list was checked, before it runs. */
let duringLookup: (() => Promise<void>) | null = null;
const model = createScriptedAdapter();
model.script("assistant", async (request) => (steps.shift() ?? (() => ({ text: "Done." })))(request));
model.script("lookup", async () => {
  const hook = duringLookup;
  duringLookup = null;
  await hook?.();
  return { text: "" };
});

let h: Harness;
let me: Awaited<ReturnType<typeof signIn>>;

beforeAll(async () => {
  h = await startHarness({ modelAdapter: model, env: { ASSISTANT_DAILY_LIMIT: "1000", INBOX_LOOKUP: "on" } });
  me = await signIn(h.app, "Lists Owner");
});
afterAll(async () => {
  await h?.close();
});

type Trip = Awaited<ReturnType<typeof makeTrip>>;

/** Tokyo 4, Osaka 3, Seoul 3; with `booked`, a flight into Seoul on its arrival day. */
async function makeTrip(name: string, { booked = false } = {}) {
  const { id, routeId } = (await me.api.post<{ id: string; routeId: string }>("/trips", { name, startDate: "2027-08-01" })).body;
  const get = async () => (await me.api.get<RouteView>(`/routes/${routeId}`)).body;
  const post = async (path: string, body: object) => {
    const res = await me.api.post(path, { ...body, version: (await get()).route.version });
    expect(res.status, res.text).toBeLessThan(300);
  };
  for (const [cityCode, nights] of [["TYO", 4], ["OSA", 3], ["SEL", 3]] as const) await post(`/routes/${routeId}/stops`, { cityCode, nights });
  const [tyo, osa, sel] = (await get()).stops.map((s) => s.id) as [string, string, string];
  const train = { mode: "hsr", from: { kind: "station", id: "stn-tokyo" }, to: { kind: "station", id: "stn-shin-osaka" }, status: "idea" };
  await post(`/stops/${osa}/legs`, { ...train, number: "Nozomi 1" });
  if (booked) {
    const day = (await get()).stops[2]!.arrive;
    await post(`/stops/${sel}/legs`, {
      mode: "flight",
      from: { kind: "airport", id: "KIX" },
      to: { kind: "airport", id: "ICN" },
      number: "KE 724",
      departAt: `${day}T10:00+09:00`,
      arriveAt: `${day}T12:00+09:00`,
      status: "booked",
    });
  }
  const idea = async (cityCode: string, title: string) => (await me.api.post<{ id: string }>("/activities", { tripId: id, cityCode, title, tags: [] })).body.id;
  const area = (await me.api.post<{ id: string }>("/areas", { tripId: id, cityCode: "OSA", name: "Namba" })).body.id;
  const hotel = async (hotelName: string) => (await me.api.post<{ id: string }>("/hotels", { tripId: id, areaId: area, name: hotelName, priceCadPerNight: 100 })).body.id;
  return {
    id,
    routeId,
    get,
    tyo,
    osa,
    sel,
    leg: (await get()).stops[1]!.legs[0]!.id,
    sky: await idea("TYO", "Sky deck"),
    garden: await idea("TYO", "Night garden"),
    inn: await hotel("Namba Inn"),
    tower: await hotel("Tower Hotel"),
  };
}

/** The model calls `tool` once with this list; gives back what the tool told it, and the turn. */
async function ask(trip: Trip, changes: unknown[], tool: "change_plan" | "propose_changes" = "change_plan") {
  let raw = "";
  steps = [
    () => ({ calls: [{ name: tool, args: { [tool === "change_plan" ? "changes" : "proposals"]: changes } }] }),
    (request) => {
      const last = request.transcript.at(-1);
      const r = last?.role === "tool" ? last.results[0] : undefined;
      raw = r?.error ?? String(r?.output);
      return { text: "Done." };
    },
  ];
  const res = await me.api.post(`/trips/${trip.id}/assistant`, { message: "Please change the plan" });
  expect(res.status).toBe(200);
  const done = /event: done\ndata: (.+)/.exec(res.text)![1]!;
  return { raw, result: JSON.parse(raw), turn: JSON.parse(done).turn as AssistantTurn };
}

const undo = (changeSetId: string) => me.api.post<ChangeSetUndoResult>(`/changesets/${changeSetId}/undo`);
const nights = (view: RouteView) => view.stops.map((s) => `${s.city.code} ${s.nights}`).join(", ");
const START = "TYO 4, OSA 3, SEL 3";

/** The route as the member sees it, without the ids a ticket put back gets anew. */
const shape = (view: RouteView) =>
  view.stops.map((s) => ({
    id: s.id,
    nights: s.nights,
    dates: [s.arrive, s.depart],
    arrive: [s.arriveMode, s.arriveNote || null],
    notes: s.notes || null,
    planned: s.planned.map((a) => [a.id, a.day ?? null, a.startTime ?? null]).sort(),
    legs: s.legs.map((l) => [l.mode, l.from.id, l.to.id, l.number, l.status, l.departAt ?? null]),
    stays: s.stays.map((st) => [st.hotel.id, st.status]).sort(),
  }));

async function refused(trip: Trip, changes: unknown[]) {
  const before = await trip.get();
  const out = await ask(trip, changes);
  expect(out.result.applied, out.raw).toBe(false);
  expect(out.result.suggested, out.raw).toBeUndefined();
  expect(out.raw).not.toContain(CHANGED);
  expect(await trip.get()).toEqual(before);
  return out.result as { note: string; dropped: { n: number; reason: string }[] };
}

describe("a list that keeps a booking", () => {
  it("makes a trade written as one move, or as two nights changes in either order", async () => {
    const t = await makeTrip("Trade", { booked: true });
    for (const list of [
      [{ kind: "move_nights", fromStopId: t.osa, toStopId: t.tyo, nights: 1 }],
      [{ kind: "set_nights", stopId: t.tyo, nights: 5 }, { kind: "set_nights", stopId: t.osa, nights: 2 }],
      [{ kind: "set_nights", stopId: t.osa, nights: 2 }, { kind: "set_nights", stopId: t.tyo, nights: 5 }],
    ]) {
      const { result, raw } = await ask(t, list);
      expect(result.applied, raw).toBe(true);
      expect(nights(await t.get())).toBe("TYO 5, OSA 2, SEL 3");
      expect((await undo(result.changeSetId)).status).toBe(200);
      expect(nights(await t.get())).toBe(START);
    }
  });

  it("refuses one half of a trade with advice that is accepted", async () => {
    const t = await makeTrip("Advice", { booked: true });
    const no = await refused(t, [{ kind: "set_nights", stopId: t.tyo, nights: 5 }]);
    expect(no.dropped[0]!.reason).toContain("KE 724 off its booked dates");
    const [, n, from, to] = /move_nights instead: (\d+) nights? from .+? \((.+?)\) to .+? \((.+?)\)/.exec(no.dropped[0]!.reason)!;
    const { result } = await ask(t, [{ kind: "move_nights", fromStopId: from, toStopId: to, nights: Number(n) }]);
    expect(result.applied).toBe(true);
    expect(nights(await t.get())).toBe("TYO 5, OSA 2, SEL 3");
  });

  it("adds a stop together with the nights change it is told to give", async () => {
    const t = await makeTrip("Insert", { booked: true });
    const add = { kind: "add_stop", cityCode: "NGO", afterStopId: t.tyo, nights: 1 };
    const no = await refused(t, [add]);
    const [, stopId, n] = /set_nights for .+? \((.+?)\) to (\d+)/.exec(no.dropped[0]!.reason)!;
    const { result, raw } = await ask(t, [add, { kind: "set_nights", stopId, nights: Number(n) }]);
    expect(result.applied, raw).toBe(true);
    const after = await t.get();
    expect(after.stops).toHaveLength(4);
    expect(after.checks.returnDate).toBe("2027-08-11");
  });

  it("refuses a list that still moves the booking, names the changes, and its advice works", async () => {
    const t = await makeTrip("Not enough", { booked: true });
    const list = [{ kind: "add_note", stopId: t.sel, note: "Hi" }, { kind: "add_stop", cityCode: "NGO", afterStopId: t.tyo, nights: 1 }, { kind: "set_nights", stopId: t.osa, nights: 4 }];
    const no = await refused(t, list);
    expect(no.dropped.map((d) => d.n)).toEqual([2, 3]);
    expect(no.note).toContain("changes 2 and 3 can't be made");
    const [, stopId, n] = /set_nights for .+? \((.+?)\) to (\d+)/.exec(no.dropped[0]!.reason)!;
    expect(stopId).toBe(t.tyo);
    expect((await ask(t, [...list, { kind: "set_nights", stopId, nights: Number(n) }])).result.applied).toBe(true);
  });

  it("still asks before a list that moves the booking", async () => {
    const t = await makeTrip("Moves it", { booked: true });
    for (const list of [
      [{ kind: "set_nights", stopId: t.tyo, nights: 5, moveBookings: true }, { kind: "add_note", stopId: t.tyo, note: "Hi" }],
      [{ kind: "reorder_stops", stopIds: [t.sel, t.tyo, t.osa] }, { kind: "add_note", stopId: t.tyo, note: "Hi" }],
    ]) {
      const { result, raw, turn } = await ask(t, list);
      expect(result, raw).toMatchObject({ applied: false, asked: expect.stringMatching(/^It moves Flight .*KE 724 off its booked dates\.$/) });
      expect(turn.proposals![0]!.summary).toMatch(/\(moves Flight .*KE 724 off its booked dates\)$/);
    }
    // Asking to move it in one change doesn't cover another that moves it further.
    const no = await refused(t, [{ kind: "set_nights", stopId: t.tyo, nights: 5, moveBookings: true }, { kind: "set_nights", stopId: t.osa, nights: 4 }]);
    expect(no.dropped.map((d) => d.n)).toEqual([2]);
    expect(nights(await t.get())).toBe(START);
  });
});

describe("a list that can't be made", () => {
  it("says a new stop can't be in the order, and the advice works", async () => {
    const t = await makeTrip("Reorder");
    const add = { kind: "add_stop", cityCode: "NGO", afterStopId: t.osa, nights: 1 };
    const order = { kind: "reorder_stops", stopIds: [t.osa, t.tyo, t.sel] };
    const no = await refused(t, [add, order]);
    expect(no.dropped).toEqual([{ n: 2, kind: "reorder_stops", reason: expect.stringContaining("Put reorder_stops before add_stop in the list") }]);
    expect(no.note).toContain("change 2 can't be made");
    const { result } = await ask(t, [order, add]);
    expect(result.applied).toBe(true);
    expect(nights(await t.get())).toBe("OSA 3, NGO 1, TYO 4, SEL 3");
  });

  it("says when the changes before one leave too little for it", async () => {
    const t = await makeTrip("Twice");
    const no = await refused(t, [
      { kind: "move_nights", fromStopId: t.osa, toStopId: t.tyo, nights: 2 },
      { kind: "move_nights", fromStopId: t.osa, toStopId: t.sel, nights: 2 },
    ]);
    expect(no.dropped).toEqual([{ n: 2, kind: "move_nights", reason: "After the changes before it in the list: Osaka has only 1 night." }]);
  });

  it("refuses the whole list for one bad change, but not for one already so", async () => {
    const t = await makeTrip("Whole");
    const note = { kind: "add_note", stopId: t.tyo, note: "Hi" };
    expect((await refused(t, [note, { kind: "set_nights", stopId: "stop-made-up", nights: 2 }])).dropped[0]!.reason).toContain("There is no stop stop-made-up");
    await refused(t, [note, { kind: "set_nights", stopId: t.tyo, nights: -1 }]);
    // A pending id is ours: the model can't name one.
    expect((await refused(t, [{ kind: "add_stop", cityCode: "NGO", nights: 1 }, { kind: "set_nights", stopId: "pending-stop-1", nights: 2 }])).dropped[0]!.reason).toContain("in another call");
    await refused(t, [{ kind: "remove_leg", legId: t.leg }, { kind: "patch_leg", legId: t.leg, number: "Nozomi 3" }]);
    const { result } = await ask(t, [note, { kind: "set_nights", stopId: t.tyo, nights: 4 }]);
    expect(result).toMatchObject({ applied: true, dropped: [{ n: 2, reason: "Tokyo already has 4 nights." }] });
  });
});

describe("accepted means it runs, and Undo restores", () => {
  const lists: [name: string, list: (t: Trip) => unknown[], after: string][] = [
    ["nights that make the trip longer", (t) => [{ kind: "set_nights", stopId: t.tyo, nights: 5 }, { kind: "set_nights", stopId: t.sel, nights: 4 }], "TYO 5, OSA 3, SEL 4"],
    ["the same stop twice", (t) => [{ kind: "set_nights", stopId: t.osa, nights: 5 }, { kind: "move_nights", fromStopId: t.osa, toStopId: t.sel, nights: 3 }], "TYO 4, OSA 2, SEL 6"],
    ["moves that use up a stop", (t) => [{ kind: "move_nights", fromStopId: t.osa, toStopId: t.tyo, nights: 2 }, { kind: "move_nights", fromStopId: t.osa, toStopId: t.sel, nights: 1 }], "TYO 6, OSA 0, SEL 4"],
    [
      "a new order, two new stops and nights",
      (t) => [{ kind: "reorder_stops", stopIds: [t.osa, t.tyo, t.sel] }, { kind: "add_stop", cityCode: "NGO", afterStopId: t.osa, nights: 1 }, { kind: "add_stop", cityCode: "TAE", nights: 2 }, { kind: "set_nights", stopId: t.tyo, nights: 3 }],
      "OSA 3, NGO 1, TYO 3, SEL 3, TAE 2",
    ],
    [
      "a plan on a day the list adds",
      (t) => [{ kind: "set_nights", stopId: t.tyo, nights: 6 }, { kind: "schedule_activity", stopId: t.tyo, activityId: t.sky, day: 6 }, { kind: "plan_activity", stopId: t.tyo, activityId: t.garden, day: 5 }],
      "TYO 6, OSA 3, SEL 3",
    ],
    [
      "plan, move and unplan one idea",
      (t) => [{ kind: "plan_activity", stopId: t.tyo, activityId: t.sky, day: 1 }, { kind: "schedule_activity", stopId: t.tyo, activityId: t.sky, day: 2, startTime: "10:00" }, { kind: "unplan_activity", stopId: t.tyo, activityId: t.sky }],
      START,
    ],
    [
      "a ticket changed then removed, and one added",
      (t) => [{ kind: "patch_leg", legId: t.leg, number: "Nozomi 9" }, { kind: "remove_leg", legId: t.leg }, { kind: "add_leg", stopId: t.sel, mode: "flight", from: { hubId: "KIX" }, to: { hubId: "ICN" }, number: "KE 1" }],
      START,
    ],
    [
      "how to get there, around a ticket",
      (t) => [{ kind: "set_arrive_mode", stopId: t.osa, arriveMode: "road" }, { kind: "remove_leg", legId: t.leg }, { kind: "add_leg", stopId: t.osa, mode: "flight", from: { hubId: "HND" }, to: { hubId: "KIX" } }],
      START,
    ],
    ["a first ticket of another kind", (t) => [{ kind: "add_leg", stopId: t.sel, mode: "hsr", from: { hubId: "stn-tokyo" }, to: { hubId: "stn-shin-osaka" } }, { kind: "add_note", stopId: t.sel, note: "One" }], START],
    [
      "one hotel then another, and notes",
      (t) => [{ kind: "choose_stay", stopId: t.osa, hotelId: t.inn }, { kind: "choose_stay", stopId: t.osa, hotelId: t.tower }, { kind: "add_note", stopId: t.osa, note: "One" }, { kind: "add_note", stopId: t.osa, note: "Two" }],
      START,
    ],
  ];
  it.each(lists)("%s", async (name, list, after) => {
    const t = await makeTrip(name);
    const before = await t.get();
    const { result, raw } = await ask(t, list(t));
    expect(result.applied, raw).toBe(true);
    expect(result.dropped ?? []).toEqual([]);
    expect(nights(await t.get())).toBe(after);
    const undone = await undo(result.changeSetId);
    expect(undone.status, undone.text).toBe(200);
    expect(shape(await t.get())).toEqual(shape(before));
  });

  it("holds for lists picked at random", { timeout: 120_000 }, async () => {
    let seed = 7;
    const pick = <T>(xs: readonly T[]): T => xs[(seed = (seed * 48271) % 2147483647) % xs.length]!;
    const tally = { applied: 0, asked: 0, refused: 0 };
    const trips = [await makeTrip("Random"), await makeTrip("Random, booked", { booked: true })];
    for (let round = 0; round < 40; round++) {
      const t = trips[round % 2]!;
      const before = await t.get();
      const ids = before.stops.map((s) => s.id);
      const legs = before.stops.flatMap((s) => s.legs.map((l) => l.id));
      const one = () =>
        pick([
          () => ({ kind: "set_nights", stopId: pick(ids), nights: pick([1, 2, 3, 4, 5]) }),
          () => ({ kind: "move_nights", fromStopId: pick(ids), toStopId: pick(ids), nights: pick([1, 2]) }),
          () => ({ kind: "add_stop", cityCode: pick(["NGO", "TAE"]), nights: 1, ...(pick([true, false]) ? { afterStopId: pick(ids) } : {}) }),
          () => ({ kind: "reorder_stops", stopIds: pick([[...ids].reverse(), [...ids.slice(1), ids[0]!]]) }),
          () => ({ kind: "schedule_activity", stopId: t.tyo, activityId: pick([t.sky, t.garden]), day: pick([1, 3, 5]) }),
          () => ({ kind: "remove_leg", legId: pick(legs) }),
          () => ({ kind: "set_arrive_mode", stopId: pick(ids), arriveMode: pick(["road", "train"]) }),
          () => ({ kind: "choose_stay", stopId: t.osa, hotelId: pick([t.inn, t.tower]) }),
          () => ({ kind: "add_note", stopId: pick(ids), note: `Note ${round}` }),
        ])();
      const list = Array.from({ length: pick([2, 3]) }, one);
      const { result, raw } = await ask(t, list);
      const said = JSON.stringify({ list, raw });
      // Never "accepted, then failed", and nobody else is here to blame.
      expect(result.error, said).toBeUndefined();
      expect(raw, said).not.toContain(CHANGED);
      if (result.applied) {
        tally.applied++;
        const undone = await undo(result.changeSetId);
        expect(undone.status, said + undone.text).toBe(200);
        expect(shape(await t.get()), said).toEqual(shape(before));
      } else {
        tally[result.asked ? "asked" : "refused"]++;
        if (!result.asked) expect(result.dropped.length, said).toBeGreaterThan(0);
        expect((await t.get()).route.version, said).toBe(before.route.version);
      }
    }
    expect(Math.min(tally.applied, tally.asked, tally.refused), JSON.stringify(tally)).toBeGreaterThan(0);
  });
});

describe("someone really changes the plan", () => {
  it("between the check and the run: writes nothing of a list that no longer fits, and says so", async () => {
    const t = await makeTrip("Raced");
    duringLookup = async () => {
      await me.api.patch(`/stops/${t.osa}`, { nights: 1, version: (await t.get()).route.version });
    };
    const { result, raw } = await ask(t, [
      { kind: "add_activity", cityCode: "TYO", title: "Raced idea" },
      { kind: "move_nights", fromStopId: t.osa, toStopId: t.tyo, nights: 2 },
    ]);
    expect(duringLookup).toBeNull();
    expect(result, raw).toMatchObject({ applied: false, asked: expect.stringContaining(CHANGED) });
    expect(nights(await t.get())).toBe("TYO 4, OSA 1, SEL 3");
    expect((await me.api.get<{ title: string }[]>(`/trips/${t.id}/activities`)).body.map((a) => a.title)).not.toContain("Raced idea");
  });

  it("between the check and the run: a list that still fits is checked again and made", async () => {
    const t = await makeTrip("Raced, fits");
    duringLookup = async () => {
      await me.api.patch(`/stops/${t.sel}`, { nights: 5, version: (await t.get()).route.version });
    };
    const { result } = await ask(t, [
      { kind: "add_activity", cityCode: "TYO", title: "Raced idea" },
      { kind: "move_nights", fromStopId: t.osa, toStopId: t.tyo, nights: 2 },
    ]);
    expect(result).toMatchObject({ applied: true, planChanged: expect.stringContaining(CHANGED) });
    expect(nights(await t.get())).toBe("TYO 6, OSA 1, SEL 5");
  });

  /** Runs `mine` with `other` landing right after the write `query`, before the route is read back. */
  async function interrupted<T>(query: string, other: () => Promise<{ status: number }>, mine: () => Promise<T>): Promise<T> {
    const real = h.db.query.bind(h.db);
    // Started outside the request it interrupts, so it runs as a request of its own.
    let open = () => {};
    const landing = new Promise<void>((resolve) => (open = resolve)).then(other);
    let landed = false;
    const spy = vi.spyOn(h.db, "query").mockImplementation(async (q, params, options) => {
      const rows = await real(q, params, options);
      if (!landed && q === cypher(query, h.db.dialect)) {
        landed = true;
        open();
        expect((await landing).status).toBe(201);
      }
      return rows as never[];
    });
    try {
      return await mine();
    } finally {
      spy.mockRestore();
      expect(landed).toBe(true);
    }
  }

  it("as a stop or ticket goes in: Undo removes the Assistant's, never theirs", async () => {
    const t = await makeTrip("Theirs");
    const version = async () => (await t.get()).route.version;
    const stop = await interrupted(
      "stops/add",
      async () => me.api.post(`/routes/${t.routeId}/stops`, { cityCode: "TAE", nights: 1, position: 0, version: await version() }),
      () => ask(t, [{ kind: "add_stop", cityCode: "NGO", nights: 1 }]),
    );
    expect(stop.result.applied, stop.raw).toBe(true);
    expect(nights(await t.get())).toBe("TAE 1, TYO 4, OSA 3, SEL 3, NGO 1");
    expect((await undo(stop.result.changeSetId)).status).toBe(200);
    expect(nights(await t.get())).toBe("TAE 1, TYO 4, OSA 3, SEL 3");

    const flight = { mode: "flight", from: { kind: "airport", id: "KIX" }, to: { kind: "airport", id: "ICN" } };
    const leg = await interrupted(
      "legs/add",
      async () => me.api.post(`/stops/${t.sel}/legs`, { ...flight, number: "THEIRS", seq: 0, version: await version() }),
      () => ask(t, [{ kind: "add_leg", stopId: t.sel, mode: "flight", from: { hubId: "KIX" }, to: { hubId: "ICN" }, number: "OURS" }]),
    );
    expect(leg.result.applied, leg.raw).toBe(true);
    expect((await undo(leg.result.changeSetId)).status).toBe(200);
    expect((await t.get()).stops.find((s) => s.id === t.sel)!.legs.map((l) => l.number)).toEqual(["THEIRS"]);
  });
});

describe("cards", () => {
  const apply = (t: Trip, id: string) => me.api.post<AssistantProposalResult>(`/trips/${t.id}/assistant/proposals/${id}/apply`);
  const askFirst = (t: Trip) => me.api.put(`/trips/${t.id}/assistant/settings`, { askFirst: true });

  it("offers both halves of a trade, each saying it needs the other", async () => {
    const t = await makeTrip("Trade cards", { booked: true });
    await askFirst(t);
    const { turn } = await ask(t, [{ kind: "set_nights", stopId: t.tyo, nights: 5 }, { kind: "set_nights", stopId: t.osa, nights: 2 }], "propose_changes");
    expect(turn.proposals!.map((p) => p.detail)).toEqual([
      expect.stringMatching(/^On its own this moves Flight .*KE 724 off its booked dates\. Apply it together with "Osaka: 3 → 2 nights"\.$/),
      expect.stringMatching(/^On its own this moves Flight .*KE 724 off its booked dates\. Apply it together with "Tokyo: 4 → 5 nights"\.$/),
    ]);
    expect(nights(await t.get())).toBe(START);
    for (const p of turn.proposals!) expect((await apply(t, p.id)).status).toBe(200);
    expect(nights(await t.get())).toBe("TYO 5, OSA 2, SEL 3");

    // One half alone is still refused.
    const alone = await ask(t, [{ kind: "set_nights", stopId: t.tyo, nights: 6 }], "propose_changes");
    expect(alone.turn.proposals).toBeUndefined();
    expect(alone.result.dropped[0].reason).toContain("move_nights instead");
  });

  it("keeps suggestions that are alternatives apart", async () => {
    const t = await makeTrip("Options");
    await askFirst(t);
    const { turn } = await ask(t, [{ kind: "move_nights", fromStopId: t.osa, toStopId: t.tyo, nights: 2 }, { kind: "move_nights", fromStopId: t.osa, toStopId: t.sel, nights: 2 }], "propose_changes");
    expect(turn.proposals!.map((p) => p.detail)).toEqual([null, null]);
  });

  it("says which card comes first, and keeps one applied too early until then", async () => {
    const t = await makeTrip("First");
    await askFirst(t);
    const { turn } = await ask(t, [{ kind: "set_nights", stopId: t.tyo, nights: 6 }, { kind: "schedule_activity", stopId: t.tyo, activityId: t.sky, day: 6 }], "propose_changes");
    const [longer, plan] = turn.proposals!;
    expect(longer!.detail).toBeNull();
    expect(plan!.detail).toBe('Apply "Tokyo: 4 → 6 nights" first.');
    const early = await apply(t, plan!.id);
    expect(early.text).toContain("Tokyo has only 4 days on this route.");
    expect(early.text).not.toContain(PROPOSAL_STALE_MESSAGE);
    expect(early.body.proposal).toMatchObject({ status: "open", waits: true });
    expect((await t.get()).stops[0]!.planned).toEqual([]);

    // Once the first one is applied, the same card works, and no longer says why it didn't.
    expect((await apply(t, longer!.id)).body.proposal.status).toBe("applied");
    const thread = (await me.api.get<{ turns: AssistantTurn[] }>(`/trips/${t.id}/assistant`)).body.turns;
    expect(thread.flatMap((turn) => turn.proposals ?? []).find((p) => p.id === plan!.id)).toMatchObject({ status: "open", note: null });
    expect((await apply(t, plan!.id)).body.proposal.status).toBe("applied");
    expect((await t.get()).stops[0]!.planned.map((p) => [p.id, p.day])).toEqual([[t.sky, 6]]);
  });
});

describe("something the run is about to change is already gone", () => {
  const { landAfter } = routeKit(() => h);

  /** The refusal a run of these operations ends with. The Route is as the run finds it, unless something lands in between. */
  async function runRefusal(t: Trip, ops: Op[]) {
    const repos = createRepositories(h.db);
    const changeSets = createChangeSets({ repos, members: h.members, live: h.live, notify: () => undefined, log: h.app.log, guards: createGuards(repos) });
    const session = await h.members.as({ id: me.id, name: "Lists Owner" });
    const e = await changeSets.execute(session, { tripId: t.id, routeId: t.routeId, expectVersion: null, steps: ops.map((op) => ({ op })) }).then(() => null, (x: unknown) => x);
    expect(e).toBeInstanceOf(RunFailed);
    return (e as RunFailed).reason;
  }

  /** A held Leg's booking details are read just before it is removed: after the run's last look at the Route. */
  async function holdLeg(t: Trip) {
    expect((await me.api.patch(`/legs/${t.leg}`, { status: "held", version: (await t.get()).route.version })).status).toBe(200);
  }
  const deletedAfterTheLastLook = (t: Trip) =>
    landAfter(
      (query) => query === cypher("legs/private", h.db.dialect),
      async () => {
        const { version } = (await t.get()).route;
        expect((await me.api.del(`/legs/${t.leg}?version=${version}`)).status).toBe(200);
      },
    );

  it("a Leg someone deletes meanwhile is a conflict: the plan changed", async () => {
    const t = await makeTrip("Leg gone, run");
    await holdLeg(t);
    const race = deletedAfterTheLastLook(t);
    const reason = await runRefusal(t, [{ op: "delete_leg", legId: t.leg }]).finally(race.stop);
    expect(race.landed()).toBe(true);
    expect(reason).toMatchObject({ name: "MemberActionError", kind: "conflict", status: 409, details: { currentVersion: (await t.get()).route.version } });
  });

  it("a card for that Leg goes stale, with a 409", async () => {
    const t = await makeTrip("Leg gone, card");
    await holdLeg(t);
    await me.api.put(`/trips/${t.id}/assistant/settings`, { askFirst: true });
    const { turn, raw } = await ask(t, [{ kind: "remove_leg", legId: t.leg }], "propose_changes");
    const card = turn.proposals?.[0];
    expect(card, raw).toMatchObject({ status: "open" });
    const race = deletedAfterTheLastLook(t);
    const res = await me.api.post(`/trips/${t.id}/assistant/proposals/${card!.id}/apply`).finally(race.stop);
    expect(race.landed()).toBe(true);
    expect(res.status, res.text).toBe(409);
    expect(res.body.error).toMatchObject({ code: "version_conflict", message: PROPOSAL_STALE_MESSAGE, details: { proposal: { id: card!.id, status: "stale" } } });
  });

  it("a new Stop someone removes before the Route is read back fails the run, which is rolled back", async () => {
    const t = await makeTrip("Stop gone");
    const before = await t.get();
    const race = landAfter(
      (query) => query === cypher("stops/add", h.db.dialect),
      async () => {
        const { stops, route } = await t.get();
        const added = stops.find((s) => s.city.code === "NGO")!;
        expect((await me.api.del(`/stops/${added.id}?version=${route.version}`)).status).toBe(200);
      },
    );
    const reason = await runRefusal(t, [
      { op: "patch_stop", stopId: t.tyo, fields: { nights: 6 } },
      { op: "add_stop", routeId: t.routeId, cityCode: "NGO", nights: 1, position: 1 },
    ]).finally(race.stop);
    expect(race.landed()).toBe(true);
    expect(reason).toMatchObject({ name: "MemberActionError", kind: "gone", status: 404, message: "That stop is no longer on the route." });
    expect(shape(await t.get())).toEqual(shape(before));
  });

  it("a hotel deleted since can't be taken off its Stop by an undo, which says so", async () => {
    const t = await makeTrip("Hotel gone");
    // The cards before this turned it on, for every Trip of this Member.
    await me.api.put(`/trips/${t.id}/assistant/settings`, { askFirst: false });
    const { result, raw } = await ask(t, [{ kind: "choose_stay", stopId: t.osa, hotelId: t.inn }]);
    expect(result.applied, raw).toBe(true);
    const { version } = (await t.get()).route;
    expect((await me.api.del(`/hotels/${t.inn}`)).status).toBe(204);
    const after = await t.get();
    expect(after.route.version).toBe(version);
    const sentence = "That hotel is no longer on the stop.";
    expect(await runRefusal(t, [{ op: "delete_stay", stopId: t.osa, hotelId: t.inn }])).toMatchObject({ kind: "not_found", status: 404, message: sentence });
    const undone = await undo(result.changeSetId);
    expect(undone.status).toBe(409);
    expect(undone.text).toContain(sentence);
    expect(await t.get()).toEqual(after);
  });
});
