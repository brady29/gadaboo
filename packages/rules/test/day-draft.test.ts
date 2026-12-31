import { describe, expect, it } from "vitest";
import { draftDays, draftStop, rainSwap, shortestDay, timeProblem, type DraftIdea, type DayDraftStop } from "../src/day-draft";
import { hopBetween, hopLabel } from "../src/hop";
import { buildItinerary } from "../src/itinerary";
import { sunTimes } from "../src/sun";
import { visitWindows } from "../src/visit-window";

// Lisbon: its middle, and offsets of about 1 km.
const LIS = { lat: 38.7139, lon: -9.1394 };
const at = (north: number, east: number) => ({ lat: LIS.lat + north / 111, lon: LIS.lon + east / 87 });
const idea = (id: string, over: Partial<DraftIdea> = {}): DraftIdea => ({
  id, title: id, ups: 0, downs: 0, vetoed: false, fans: [], mustFans: [], category: "museum", durationMin: 90, ...at(0, 0), ...over,
});
const liked = (id: string, fans: string[], over: Partial<DraftIdea> = {}) => idea(id, { fans, ups: fans.length, ...over });
const stop = (over: Partial<DayDraftStop> = {}): DayDraftStop => ({
  stopId: "s1", cityName: "Lisbon", ...LIS, tz: "Europe/Lisbon", arrive: "2027-01-11", nights: 3, arriveMode: "flight",
  legsIn: [{ mode: "flight", departAt: "2027-01-10T20:00-05:00", arriveAt: "2027-01-11T10:30+00:00" }], legsOut: [], ideas: [], ...over,
});
const mins = (t: string | null) => Number(t!.slice(0, 2)) * 60 + Number(t!.slice(3));
const ids = (d: ReturnType<typeof draftStop>) => d.days.flatMap((x) => x.items.map((i) => i.activityId));

describe("sun times", () => {
  it("is right to a few minutes", () => {
    // Lisbon, 11 January: 07:54 to 17:36. Reykjavik in June barely sets. Tromsø has no sunrise in December.
    const lisbon = sunTimes(38.71, -9.14, "2027-01-11", "Europe/Lisbon")!;
    expect(Math.abs(lisbon.rise - (7 * 60 + 54))).toBeLessThan(5);
    expect(Math.abs(lisbon.set - (17 * 60 + 36))).toBeLessThan(5);
    const tokyo = sunTimes(35.68, 139.69, "2027-06-21", "Asia/Tokyo")!;
    expect(Math.abs(tokyo.rise - (4 * 60 + 26))).toBeLessThan(5);
    expect(Math.abs(tokyo.set - 19 * 60)).toBeLessThan(5);
    expect(sunTimes(69.65, 18.96, "2027-12-21", "Europe/Oslo")).toBeNull();
    expect(sunTimes(69.65, 18.96, "2027-06-21", "Europe/Oslo")).toEqual({ rise: 0, set: 1440 });
    expect(sunTimes(38, -9, "2027-01-11", null)).toBeNull();
  });
});

describe("getting between places", () => {
  it("walks short hops and rides long ones", () => {
    expect(hopBetween(at(0, 0), at(1, 0))).toMatchObject({ mode: "walk", minutes: 17 });
    expect(hopBetween(at(0, 0), at(6, 0))).toMatchObject({ mode: "ride", minutes: 30 });
    expect(hopBetween(at(0, 0), { lat: null, lon: null })).toBeNull();
    expect(hopLabel(hopBetween(at(0, 0), at(1, 0))!)).toBe("About 17 min on foot");
  });

  it("reorders a day's places to save getting about, and leaves meals and other fixed times alone", () => {
    const place = (id: string, startTime: string, km: number, fixed = false) => ({ id, startTime, durationMin: 60, fixed, ...at(km, 0) });
    // Out, back, lunch in the middle, out again: the far ones belong together.
    const day = [place("a", "09:00", 0), place("far", "10:30", 1.8), place("lunch", "12:30", 0.2, true), place("b", "14:00", 0.1), place("far2", "15:30", 1.7)];
    const better = shortestDay(day)!;
    expect(better.savedMinutes).toBeGreaterThanOrEqual(5);
    expect(better.times.map((t) => t.id)).not.toContain("lunch");
    const after = day.map((p) => ({ ...p, startTime: better.times.find((t) => t.id === p.id)?.startTime ?? p.startTime })).sort((x, y) => x.startTime.localeCompare(y.startTime));
    const order = after.map((p) => p.id);
    expect(Math.abs(order.indexOf("far") - order.indexOf("far2"))).toBe(1);
    for (const [n, p] of after.slice(1).entries()) expect(mins(p.startTime)).toBeGreaterThanOrEqual(mins(after[n]!.startTime) + 60 + hopBetween(after[n], p)!.minutes);
    // Nothing to gain, or nowhere it would be open: no suggestion.
    expect(shortestDay(after)).toBeNull();
    expect(shortestDay(day, () => false)).toBeNull();
    expect(shortestDay(day.slice(0, 1))).toBeNull();
  });
});

describe("when a place can be visited", () => {
  const sun = { rise: 474, set: 1056 };
  it("uses its own hours, then what is usual, and daylight for places that need it", () => {
    expect(visitWindows({ category: "museum", openingHours: "Tu-Su 10:00-18:00" }, "2027-01-11", sun)).toMatchObject({ intervals: [], why: "closed" });
    expect(visitWindows({ category: "museum" }, "2027-01-11", sun)).toMatchObject({ intervals: [[600, 1050]], known: false });
    expect(visitWindows({ category: "hike" }, "2027-01-11", sun).intervals).toEqual([[474, 1056]]);
    // A night view is still a night view.
    expect(visitWindows({ category: "viewpoint", bestTime: "night" }, "2027-01-11", sun).intervals[0]![1]).toBeGreaterThan(1300);
    expect(visitWindows({ category: "festival", when: { from: "2027-03-20", to: "2027-04-10" } }, "2027-01-11", sun).why).toBe("date");
  });
});

describe("the day draft", () => {
  it("keeps the arrival day light and starts it after the flight", () => {
    const ideas = Array.from({ length: 9 }, (_, i) => liked(`m${i}`, ["a", "b"], at(0.2 * (i % 3), 0.2 * i)));
    const d = draftStop(stop({ ideas }));
    expect(d.days[0]!.kind).toBe("arrival");
    expect(d.days[0]!.items.length).toBeLessThanOrEqual(2);
    // Lands 10:30: nothing before 12:15.
    for (const i of d.days[0]!.items) expect(mins(i.startTime)).toBeGreaterThanOrEqual(12 * 60 + 15);
    expect(d.days[1]!.items).toHaveLength(3);
    expect(d.days[2]!.items).toHaveLength(3);
    expect(d.leftOut).toHaveLength(1);
    expect(d.leftOut[0]).toMatchObject({ reason: "full", message: "The days in Lisbon are full." });
  });

  it("leaves the days before an overnight arrival empty, and stops before a flight out", () => {
    const late = draftStop(stop({ legsIn: [{ mode: "flight", arriveAt: "2027-01-12T07:00+00:00" }], ideas: [liked("a", ["x"])] }));
    expect(late.days[0]).toMatchObject({ kind: "away", items: [], openMeals: [] });
    const out = draftStop(stop({ nights: 1, legsIn: [{ mode: "train", arriveAt: "2027-01-11T09:00+00:00" }], legsOut: [{ mode: "flight", departAt: "2027-01-11T17:00+00:00" }], ideas: [liked("a", ["x"]), liked("b", ["x"])] }));
    expect(out.days[0]!.kind).toBe("leaving");
    for (const i of out.days[0]!.items) expect(mins(i.startTime) + i.durationMin!).toBeLessThanOrEqual(14 * 60);
  });

  it("never schedules a closed place, a daylight place after dark, or two things at once", () => {
    const ideas = [
      liked("closed-mon-tue", ["a"], { openingHours: "We-Su 10:00-18:00" }),
      liked("miradouro", ["a", "b"], { category: "viewpoint", bestTime: "evening", indoor: false, ...at(0.5, 0.5) }),
      liked("hike", ["b"], { category: "hike", indoor: false, durationMin: 180, ...at(1, 1) }),
      liked("castle", ["b", "c"], { category: "castle_palace", ...at(0.4, 0.7) }),
      liked("fado", ["c"], { category: "performance", bestTime: "night", durationMin: 120, openingHours: "19:30-23:30", ...at(0.3, 0.9) }),
    ];
    const s = stop({ ideas });
    const d = draftStop(s, { fill: false });
    expect(ids(d).sort()).toEqual(ideas.map((i) => i.id).sort());
    for (const day of d.days) {
      const sun = sunTimes(LIS.lat, LIS.lon, day.date, "Europe/Lisbon")!;
      let free = 0;
      for (const i of day.items) {
        const start = mins(i.startTime);
        expect(start).toBeGreaterThanOrEqual(free);
        free = start + i.durationMin!;
        const windows = visitWindows(ideas.find((x) => x.id === i.activityId)!, day.date, sun).intervals;
        expect(windows.some(([a, b]) => start >= a && free <= b)).toBe(true);
      }
    }
    // January 13 is the only Wednesday.
    expect(d.days[2]!.items.map((i) => i.activityId)).toContain("closed-mon-tue");
  });

  it("explains every liked idea that didn't make it", () => {
    const d = draftStop(
      stop({
        ideas: [
          liked("vetoed", ["a", "b"], { vetoed: true }),
          liked("split", ["a"], { downs: 1 }),
          liked("unpopular", ["a"], { downs: 2 }),
          liked("blossom", ["a"], { when: { from: "2027-03-20", to: "2027-04-10" } }),
          liked("weekend", ["a"], { openingHours: "Sa-Su 10:00-18:00" }),
          liked("sintra", ["a"], at(30, 0)),
          idea("ignored"),
        ],
      }),
      { fill: false },
    );
    expect(Object.fromEntries(d.leftOut.map((l) => [l.activityId, l.reason]))).toEqual({
      vetoed: "veto", split: "voted_down", unpopular: "voted_down", blossom: "date", weekend: "closed", sintra: "day_trip",
    });
    expect(d.leftOut.find((l) => l.activityId === "blossom")!.message).toMatch(/^It's only on .*, and you're in Lisbon /);
    // Who voted is never in it.
    expect(JSON.stringify(d)).not.toMatch(/fans/);
  });

  it("is fair: one person's favourite beats a fourth one others share", () => {
    const shared = Array.from({ length: 8 }, (_, i) => liked(`shared${i}`, ["a", "b"], at(0, 0.1 * i)));
    const d = draftDays([stop({ nights: 1, legsIn: [{ mode: "train", arriveAt: "2027-01-11T08:00+00:00" }], ideas: [...shared, liked("only-c", ["c"])] })], { fill: false });
    expect(ids(d.stops[0]!)).toContain("only-c");
    expect(d.unlucky).toEqual([]);
    // Someone whose only favourite can't happen is named.
    const e = draftDays([stop({ ideas: [liked("x", ["a"]), liked("shut", ["z"], { when: { on: "2027-02-01" } })] })], { fill: false });
    expect(e.unlucky).toEqual(["z"]);
  });

  it("shares a city's ideas between two visits to it", () => {
    const ideas = Array.from({ length: 6 }, (_, i) => liked(`m${i}`, ["a"], at(0, 0.2 * i)));
    const second = stop({ stopId: "s2", arrive: "2027-01-20", nights: 2, legsIn: [], ideas: [...ideas.slice(0, 5), { ...ideas[5]!, plan: { day: 2, startTime: "11:00", durationMin: 60 } }] });
    const { stops } = draftDays([stop({ nights: 1, ideas }), second], { fill: false });
    const all = stops.flatMap(ids);
    expect(new Set(all).size).toBe(all.length);
    expect(all).toHaveLength(6);
    expect(ids(stops[1]!)).toContain("m5");
    expect(stops.flatMap((s) => s.leftOut)).toEqual([]);
  });

  it("puts must dos ahead of more popular ideas", () => {
    const many = Array.from({ length: 10 }, (_, i) => liked(`p${i}`, ["a", "b", "c"], at(0, 0.05 * i)));
    const d = draftStop(stop({ nights: 1, ideas: [...many, liked("must", ["a"], { mustFans: ["a"] })] }), { fill: false }, new Map([["a", 5], ["b", 5], ["c", 5]]));
    expect(ids(d)).toContain("must");
  });

  it("keeps what people planned exactly where it is, and redoes only its own choices", () => {
    const ideas = [
      idea("hand", { plan: { day: 2, startTime: "15:00", durationMin: 60 } }),
      idea("day-only", { plan: { day: 3, startTime: null, durationMin: null } }),
      idea("someday", { plan: { day: null, startTime: null, durationMin: null } }),
      liked("old", ["a"], { downs: 1, plan: { day: 1, startTime: "15:00", durationMin: 90, drafted: "added" } }),
      liked("new", ["a"]),
    ];
    const d = draftStop(stop({ ideas }), { fill: false });
    expect(d.days[1]!.items.find((i) => i.activityId === "hand")).toMatchObject({ startTime: "15:00", durationMin: 60, kept: true, mark: null });
    expect(d.days[2]!.items.find((i) => i.activityId === "day-only")).toMatchObject({ kept: false, mark: "timed" });
    expect(d.days.flatMap((x) => x.items).find((i) => i.activityId === "someday")).toMatchObject({ mark: "scheduled" });
    expect(ids(d)).toContain("new");
    expect(ids(d)).not.toContain("old");
  });

  it("gives the same answer when run again on its own draft", () => {
    const ideas = [liked("a", ["x"], at(0.3, 0)), liked("b", ["y"], at(0.6, 0)), liked("c", ["x", "y"], at(0.9, 0)), idea("d", { plan: { day: 2, startTime: null, durationMin: null } })];
    const first = draftStop(stop({ ideas }));
    const placed = new Map(first.days.flatMap((d) => d.items.map((i) => [i.activityId, { day: d.stopDay, startTime: i.startTime, durationMin: i.durationMin, drafted: i.mark }] as const)));
    const second = draftStop(stop({ ideas: ideas.map((i) => ({ ...i, plan: placed.get(i.id) ?? i.plan })) }));
    expect(second.days).toEqual(first.days);
  });

  it("plans lunch and dinner: voted places first, then good ones close by", () => {
    const ideas = [
      liked("sight1", ["a"], at(0.2, 0)),
      liked("sight2", ["a"], at(0.4, 0)),
      liked("voted-dinner", ["b"], { category: "restaurant", openingHours: "18:00-23:00", ...at(0.5, 0) }),
      idea("near-lunch", { category: "restaurant", popularity: 0.9, ...at(0.3, 0) }),
      idea("far-lunch", { category: "restaurant", popularity: 1, ...at(8, 0) }),
    ];
    const d = draftStop(stop({ nights: 1, legsIn: [{ mode: "train", arriveAt: "2027-01-11T09:00+00:00" }], ideas }));
    const role = Object.fromEntries(d.days[0]!.items.map((i) => [i.activityId, i.role]));
    expect(role).toMatchObject({ "voted-dinner": "dinner", "near-lunch": "lunch" });
    expect(ids(d)).not.toContain("far-lunch");
    expect(d.days[0]!.openMeals).toEqual([]);
    const bare = draftStop(stop({ nights: 2, ideas: [] }), { fill: false });
    expect(bare.days[1]!.openMeals).toEqual(["lunch", "dinner"]);
  });

  it("asks about day trips, and gives one a day of its own on a yes", () => {
    const ideas = [liked("sintra", ["a", "b"], { ...at(28, 0), durationMin: 300, category: "castle_palace" }), liked("m1", ["a"]), liked("m2", ["b"], at(0.5, 0))];
    const asked = draftStop(stop({ ideas }), { fill: false });
    expect(asked.dayTrips).toMatchObject([{ activityId: "sintra", km: 28, ups: 2 }]);
    expect(ids(asked)).not.toContain("sintra");
    const said = draftStop(stop({ ideas }), { fill: false, dayTrips: ["sintra"] });
    const day = said.days.find((d) => d.items.some((i) => i.activityId === "sintra"))!;
    expect(day.kind).toBe("full");
    expect(day.items).toHaveLength(1);
    expect(day.items[0]).toMatchObject({ role: "day_trip" });
    expect(said.dayTrips).toEqual([]);
    const no = draftStop(stop({ ideas }), { fill: false, noDayTrips: ["sintra"] });
    expect(no.dayTrips).toEqual([]);
    expect(no.leftOut).toMatchObject([{ activityId: "sintra", message: "You said no to this day trip." }]);
  });

  it("gives a day trip someone planned its day whatever the votes, and says why when none is free", () => {
    const sintra = idea("sintra", { ...at(28, 0), durationMin: 300, category: "castle_palace", ups: 1, downs: 2, fans: ["a"], plan: { day: null, startTime: null, durationMin: null, drafted: null } });
    expect(ids(draftStop(stop({ ideas: [sintra] }), { fill: false }))).toContain("sintra");
    expect(draftStop(stop({ nights: 1, ideas: [sintra] }), { fill: false }).leftOut).toMatchObject([{ activityId: "sintra", reason: "day_trip" }]);
  });

  it("stays quick with a full city of ideas", () => {
    const ideas = Array.from({ length: 160 }, (_, i) =>
      i < 60 ? liked(`v${i}`, [`m${i % 6}`, `m${(i + 1) % 6}`], { ...at(Math.sin(i) * 3, Math.cos(i * 2) * 3), category: i % 5 ? "museum" : "restaurant" })
        : idea(`f${i}`, { ...at(Math.sin(i) * 3, Math.cos(i * 2) * 3), popularity: (i % 10) / 10, category: i % 3 ? "landmark" : "restaurant" }));
    const t = performance.now();
    draftStop(stop({ nights: 7, ideas }), { pace: "packed" });
    expect(performance.now() - t).toBeLessThan(3000);
  });
});

describe("rain swaps", () => {
  it("offers something indoors, open then and close by", () => {
    const walk = { ...liked("walk", ["a"], { indoor: false, category: "park_garden", ...at(0.5, 0) }), startTime: "14:00" };
    const others = [idea("far", { indoor: true, ...at(20, 0), popularity: 1 }), idea("shut", { indoor: true, openingHours: "Sa 10:00-18:00" }), idea("tiles", { indoor: true, popularity: 0.5, ...at(0.6, 0) })];
    expect(rainSwap({ date: "2027-01-12", sun: null, items: [walk] }, others)).toMatchObject({ outId: "walk", inId: "tiles", startTime: "14:00" });
    expect(rainSwap({ date: "2027-01-12", sun: null, items: [] }, others)).toBeNull();
  });
});

describe("times people choose", () => {
  it("warns about hours and daylight, and only when it knows", () => {
    const sun = { rise: 474, set: 1056 };
    expect(timeProblem({ openingHours: "Tu-Su 10:00-18:00" }, "2027-01-11", "11:00", 60, sun)?.message).toBe("Usually closed on Mondays");
    expect(timeProblem({ openingHours: "10:00-18:00" }, "2027-01-11", "19:00", 60, sun)?.message).toBe("Usually open 10:00 to 18:00");
    expect(timeProblem({ category: "viewpoint" }, "2027-01-11", "19:45", 60, sun)).toEqual({ kind: "dark", message: "The sun sets at 17:36" });
    expect(timeProblem({ category: "museum" }, "2027-01-11", "22:00", 60, sun)).toBeNull();
  });

  it("shows on the itinerary", () => {
    const days = buildItinerary([
      { id: "s", nights: 1, arrive: "2027-01-11", depart: "2027-01-12", arriveMode: "train", city: { code: "LIS", name: "Lisbon", tz: "Europe/Lisbon", ...LIS }, legs: [], stays: [],
        planned: [{ id: "v", title: "Miradouro", day: 1, startTime: "19:45", category: "viewpoint", indoor: false }] },
    ]).days;
    expect(days[0]!.items[0]!.conflicts).toMatchObject([{ kind: "dark" }]);
  });
});

describe("drafting the day the trip ends", () => {
  const ideas = Array.from({ length: 12 }, (_, n) => liked(`p${n}`, ["a", "b"], at(n / 10, 0)));
  const home = (departAt: string) => [{ mode: "flight", departAt }];
  const lastDay = (legsOut: DayDraftStop["legsOut"], over: Partial<DayDraftStop> = {}) => draftStop(stop({ last: true, ideas, legsOut, ...over })).days.at(-1)!;

  it("uses the hours before an evening flight, and stops in time for it", () => {
    const day = lastDay(home("2027-01-14T20:00+00:00"));
    expect(day).toMatchObject({ stopDay: 4, date: "2027-01-14", kind: "leaving" });
    expect(day.items.length).toBeGreaterThan(0);
    for (const i of day.items) expect(mins(i.startTime) + i.durationMin!).toBeLessThanOrEqual(17 * 60);
  });

  it("leaves it empty for a morning flight, and keeps to the morning when there is no ticket yet", () => {
    expect(lastDay(home("2027-01-14T09:00+00:00")).items).toEqual([]);
    for (const i of lastDay([]).items) expect(mins(i.startTime) + i.durationMin!).toBeLessThanOrEqual(12 * 60);
    expect(lastDay(home("2027-01-13T22:00+00:00")).kind).toBe("away");
    expect(lastDay(home("2027-01-15T00:30+00:00")).kind).toBe("leaving");
  });

  it("only the last stop has it", () => {
    expect(draftStop(stop({ ideas })).days).toHaveLength(3);
    expect(draftStop(stop({ ideas, last: true, nights: 0 })).days).toHaveLength(1);
  });

  it("keeps what a person put there", () => {
    const mine = liked("mine", ["a"], { plan: { day: 4, startTime: "10:00", durationMin: 60 } });
    expect(lastDay(home("2027-01-14T20:00+00:00"), { ideas: [...ideas, mine] }).items.find((i) => i.activityId === "mine")).toMatchObject({ startTime: "10:00", kept: true });
  });
});
