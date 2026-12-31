/**
 * The day draft: turns a group's votes into days with times. Pure, so the API can preview it, apply it, and test it
 * without a graph.
 *
 * What it promises:
 * - Anything a person put on a day or gave a time stays exactly there. Only empty time is filled.
 * - A vetoed idea, and one with no more yes than no votes, is never put in.
 * - It is fair as well as popular: someone with nothing in yet gets their next favourite before a third idea two other
 *   people share.
 * - Every idea with a yes vote that didn't make it comes back with the reason.
 */
import { addDays, shortDate, weekday } from "./dates";
import { stopDayCount } from "./draft";
import { hopBetween, type Hop, type Pinned } from "./hop";
import type { TripPace } from "./setup";
import { sunTimes, type SunTimes } from "./sun";
import { distanceKm } from "./travel";
import { isFood, LATE, needsDaylight, onItsDate, visitWindows, type VisitPlace } from "./visit-window";

/**
 * What the draft did to a plan, kept with it so a later draft (or clearing this one) touches only that: it added the
 * idea, gave a planned idea its day and time, or only its time. A person's own change to the plan takes the mark off.
 */
export const DRAFT_MARKS = ["added", "scheduled", "timed"] as const;
export type DraftMark = (typeof DRAFT_MARKS)[number];

export interface DraftIdea extends VisitPlace, Pinned {
  id: string;
  title: string;
  durationMin?: number | null;
  /** The starter list marks it as out of town. */
  dayTrip?: boolean;
  /** 0 to 1: how well known it is, for filling a gap nobody voted on. */
  popularity?: number;
  ups: number;
  downs: number;
  vetoed: boolean;
  /** Members who voted yes, and those of them who made it one of their must dos. */
  fans: readonly string[];
  mustFans: readonly string[];
  plan?: { day: number | null; startTime: string | null; durationMin: number | null; drafted?: DraftMark | null } | null;
}

export interface DraftLeg {
  mode: string;
  departAt?: string | null;
  arriveAt?: string | null;
}

export interface DayDraftStop {
  stopId: string;
  cityName: string;
  lat: number;
  lon: number;
  tz: string | null;
  arrive: string;
  nights: number;
  /** The route's last stop, whose departure day is planned too. */
  last?: boolean;
  arriveMode: string;
  /** The tickets into this stop, and the ones out of it (to the next stop, or home). */
  legsIn: readonly DraftLeg[];
  legsOut: readonly DraftLeg[];
  ideas: readonly DraftIdea[];
}

export interface DraftOptions {
  pace?: TripPace;
  /** Fill what the votes leave empty with well-known places. On unless turned off. */
  fill?: boolean;
  /** Day trips the group said yes and no to. */
  dayTrips?: readonly string[];
  noDayTrips?: readonly string[];
}

export type DraftRole = "sight" | "lunch" | "dinner" | "day_trip";

export interface DraftItem {
  activityId: string;
  title: string;
  startTime: string | null;
  durationMin: number | null;
  role: DraftRole;
  /** Why it is here, for people: "3 yes votes". */
  why: string;
  /** From the place before it that day; null for the first, or when either has no pin. */
  travel: Hop | null;
  /** A person had already put it here at this time, so the draft writes nothing. */
  kept: boolean;
  mark: DraftMark | null;
}

export interface DraftDay {
  stopDay: number;
  date: string;
  kind: "arrival" | "leaving" | "full" | "away";
  items: DraftItem[];
  /** Meals with no place yet. */
  openMeals: ("lunch" | "dinner")[];
}

export type LeftOutReason = "veto" | "voted_down" | "date" | "closed" | "dark" | "full" | "meals" | "day_trip" | "no_stop";

export interface LeftOut {
  activityId: string;
  title: string;
  reason: LeftOutReason;
  message: string;
  ups: number;
}

export interface DayTripChoice {
  activityId: string;
  title: string;
  km: number;
  ups: number;
  /** The day it would take. */
  stopDay: number;
  date: string;
}

export interface StopDraft {
  stopId: string;
  cityName: string;
  days: DraftDay[];
  leftOut: LeftOut[];
  dayTrips: DayTripChoice[];
}

/** Further from the middle of the city than this and it takes a day of its own. */
export const DAY_TRIP_KM = 20;
const MAX_DAY_TRIP_CHOICES = 3;

const h = (hours: number) => Math.round(hours * 60);
/** At most this many sights in a day, taking at most this many minutes between them; three short stops aren't a full day. */
const PACE: Record<TripPace, { sights: number; minutes: number; start: number; end: number }> = {
  relaxed: { sights: 3, minutes: 210, start: h(10), end: h(21.5) },
  balanced: { sights: 5, minutes: 330, start: h(9.5), end: h(22) },
  packed: { sights: 7, minutes: 450, start: h(8.5), end: h(22.5) },
};
const LUNCH = { from: h(11.75), to: h(14), minutes: 60 };
const DINNER = { from: h(18), to: h(20.5), minutes: 90 };
/** With no pin on one of them, leave this long to get from one place to the next. */
const UNKNOWN_HOP = 15;
const MISMATCH = 35;
const FILL_POOL = 40;
/** A place to eat nobody voted on has to be this close (km) to something else that day. */
const MEAL_KM = 2.5;

const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const toTime = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const quarter = (m: number) => Math.ceil(m / 15) * 15;
const localDate = (t: string | null | undefined) => (t && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(t) ? t.slice(0, 10) : null);
const localMin = (t: string) => toMin(t.slice(11, 16));

const USUAL_MINUTES: Record<string, number> = {
  museum: 120, gallery: 90, castle_palace: 120, hike: 180, theme_park: 360, aquarium_zoo: 150, beach: 150, cafe: 45,
  dessert_bakery: 30, bar: 90, nightlife: 120, performance: 120, tour: 150, monument: 30, landmark: 60, viewpoint: 60,
};
const minutesFor = (i: DraftIdea) => Math.min(480, Math.max(15, i.plan?.durationMin ?? i.durationMin ?? USUAL_MINUTES[i.category ?? ""] ?? 75));

interface Frame {
  stopDay: number;
  date: string;
  kind: DraftDay["kind"];
  start: number;
  end: number;
  sun: SunTimes | null;
  /** Sights it holds, and the minutes for them. */
  cap: number;
  minutes: number;
}

interface Slot {
  idea: DraftIdea;
  /** A time a person chose; the day is built around it. */
  pinned: number | null;
}

interface Visit {
  idea: DraftIdea;
  start: number;
  minutes: number;
  role: DraftRole;
  travel: Hop | null;
}

interface Timeline {
  visits: Visit[];
  openMeals: ("lunch" | "dinner")[];
  cost: number;
}

interface DayState {
  frame: Frame;
  slots: Slot[];
  timeline: Timeline;
  lunch: DraftIdea | null;
  dinner: DraftIdea | null;
  /** Put on this day by a person at a time that can't work (closed, a clash): left as they are. */
  loose: DraftIdea[];
  dayTrip: DraftIdea | null;
}

function frameFor(stop: DayDraftStop, stopDay: number, pace: TripPace): Frame {
  const date = addDays(stop.arrive, stopDay - 1);
  const p = PACE[pace];
  let start = p.start;
  let end = p.end;
  let kind: Frame["kind"] = "full";
  const landings = stop.legsIn.map((l) => l.arriveAt).filter((t): t is string => localDate(t) != null).sort();
  const lands = landings.at(-1);
  const landMode = stop.legsIn.find((l) => l.arriveAt === lands)?.mode ?? stop.arriveMode;
  if (lands && localDate(lands)! > date) return { stopDay, date, kind: "away", start: 0, end: 0, sun: null, cap: 0, minutes: 0 };
  if (lands && localDate(lands) === date) {
    // Off the plane, through the airport, and bags to the hotel.
    start = Math.max(start, localMin(lands) + (landMode === "flight" ? 105 : 45));
    kind = "arrival";
  } else if (stopDay === 1 && !lands) {
    // No ticket yet: assume the afternoon is left. A day stop is the day itself.
    start = Math.max(start, stop.nights === 0 ? h(10) : h(14));
    kind = "arrival";
  }
  const leaves = stop.legsOut.map((l) => l.departAt).filter((t): t is string => localDate(t) != null).sort()[0];
  if (leaves && localDate(leaves)! < date) return { stopDay, date, kind: "away", start: 0, end: 0, sun: null, cap: 0, minutes: 0 };
  if (leaves && localDate(leaves) === date) {
    const mode = stop.legsOut.find((l) => l.departAt === leaves)?.mode ?? "train";
    end = Math.min(end, localMin(leaves) - (mode === "flight" ? 180 : 75));
    kind = "leaving";
  } else if (stopDay > stop.nights && stop.nights > 0) {
    // The day home with no ticket yet: assume the morning is left. A ticket for after midnight leaves the evening short.
    const mode = stop.legsOut.find((l) => l.departAt === leaves)?.mode ?? "train";
    end = Math.min(end, leaves && localDate(leaves) === addDays(date, 1) ? 24 * 60 + localMin(leaves) - (mode === "flight" ? 180 : 75) : h(12));
    kind = "leaving";
  } else if (stop.nights === 0) {
    end = Math.min(end, h(18));
    kind = "leaving";
  }
  const hours = (end - start) / 60;
  const cap = kind === "full" ? p.sights : Math.max(0, Math.min(p.sights, 2, Math.floor(hours / 2.5)));
  // A day cut short by travel holds what is left of it, and never more than half a day of sights.
  const minutes = kind === "full" ? p.minutes : Math.max(0, Math.min(p.minutes, 210, (end - start) * 0.5));
  return { stopDay, date, kind, start, end, sun: sunTimes(stop.lat, stop.lon, date, stop.tz), cap, minutes };
}

/** How far a start is from the time of day the place is best at. */
function mismatch(i: DraftIdea, start: number, sun: SunTimes | null): number {
  const best = i.bestTime;
  if (!best || best === "any" || isFood(i)) return 0;
  if (best === "evening" && i.category === "viewpoint" && sun) return start >= sun.set - 90 && start <= sun.set + 90 ? 0 : MISMATCH;
  const [from, to] = best === "morning" ? [h(6), h(12)] : best === "afternoon" ? [h(12), h(17)] : best === "evening" ? [h(16.5), h(22)] : [h(18.5), h(26)];
  return start >= from && start < to ? 0 : MISMATCH;
}

/** One order of a day's places, with times and meals; null when something in it can't be open or doesn't fit. */
function timelineOf(slots: readonly Slot[], frame: Frame, lunch: DraftIdea | null, dinner: DraftIdea | null): Timeline | null {
  const visits: Visit[] = [];
  let t = frame.start;
  let at: DraftIdea | null = null;
  let cost = 0;
  // A place to eat that a person timed is that meal.
  const pinnedMeal = (from: number, to: number) => slots.some((s) => s.pinned != null && isFood(s.idea) && s.pinned >= from && s.pinned <= to);
  let lunchDone = frame.start > h(13.5) || frame.end < h(13) || pinnedMeal(h(11), h(15));
  let dinnerDone = frame.end < h(19.25) || frame.start > h(21) || pinnedMeal(h(17), h(22));
  const openMeals: Timeline["openMeals"] = [];

  const travelTo = (to: DraftIdea) => (at ? hopBetween(at, to) : null);
  const eat = (which: "lunch" | "dinner"): boolean => {
    const slot = which === "lunch" ? LUNCH : DINNER;
    const place = which === "lunch" ? lunch : dinner;
    if (which === "lunch") lunchDone = true;
    else dinnerDone = true;
    if (!place) {
      openMeals.push(which);
      t = Math.max(t, slot.from) + slot.minutes;
      return true;
    }
    const hop = travelTo(place);
    let start = quarter(Math.max(t + (at ? (hop?.minutes ?? UNKNOWN_HOP) : 0), slot.from));
    const open = visitWindows(place, frame.date, frame.sun).intervals.find(([a, b]) => Math.max(a, start) + 45 <= b && Math.max(a, start) <= slot.to + 30);
    if (!open) return false;
    start = Math.max(start, open[0]);
    visits.push({ idea: place, start, minutes: slot.minutes, role: which, travel: hop });
    cost += hop?.minutes ?? 0;
    t = start + slot.minutes;
    at = place;
    return true;
  };

  for (const { idea, pinned } of slots) {
    const minutes = minutesFor(idea);
    if (pinned != null) {
      if (!lunchDone && pinned >= LUNCH.from + 60 && t <= pinned - LUNCH.minutes && !eat("lunch")) return null;
      if (!dinnerDone && pinned >= DINNER.from + 90 && t <= pinned - DINNER.minutes && !eat("dinner")) return null;
      const hop = travelTo(idea);
      const last = visits.at(-1);
      // Two times people chose may clash with each other; that is theirs to settle. A drafted one may not.
      if (last && t + (hop?.minutes ?? 0) > pinned && !slots.some((s) => s.idea.id === last.idea.id && s.pinned != null)) return null;
      visits.push({ idea, start: pinned, minutes, role: "sight", travel: hop });
      cost += hop?.minutes ?? 0;
      t = Math.max(t, pinned + minutes);
      at = idea;
      continue;
    }
    const windows = visitWindows(idea, frame.date, frame.sun).intervals;
    const fit = (): { start: number; hop: Hop | null } | null => {
      const hop = travelTo(idea);
      const ready = quarter(t + (at ? (hop?.minutes ?? UNKNOWN_HOP) : 0));
      const limit = LATE.has(idea.category ?? "") ? frame.end + 90 : frame.end;
      for (const [a, b] of windows) {
        let start = Math.max(ready, quarter(a));
        // A sunset view waits for the sunset, when the wait is a short one.
        if (idea.category === "viewpoint" && idea.bestTime === "evening" && frame.sun && !isFood(idea)) {
          const golden = quarter(frame.sun.set - 45);
          if (golden > start && golden - start <= 90) start = golden;
        }
        if (start + minutes <= Math.min(b, limit) && start < 1440) return { start, hop };
      }
      return null;
    };
    let placed = fit();
    if (!lunchDone && t <= LUNCH.to + 30 && (!placed || placed.start >= h(12.75) || placed.start + minutes > LUNCH.to)) {
      if (!eat("lunch")) return null;
      placed = fit();
    }
    if (!dinnerDone && (!placed || placed.start >= h(19) || placed.start + minutes > DINNER.to)) {
      if (!eat("dinner")) return null;
      placed = fit();
    }
    if (!placed) return null;
    cost += (placed.hop?.minutes ?? 0) + Math.max(0, placed.start - t - (placed.hop?.minutes ?? 0) - 15) * 0.25 + mismatch(idea, placed.start, frame.sun);
    visits.push({ idea, start: placed.start, minutes, role: "sight", travel: placed.hop });
    t = placed.start + minutes;
    at = idea;
  }
  if (!lunchDone && t <= LUNCH.to + 30 && !eat("lunch")) return null;
  if (!dinnerDone && t <= DINNER.to + 30 && !eat("dinner")) return null;
  // A meal somebody picked a place for has to be in the day.
  if ((lunch && !visits.some((v) => v.idea.id === lunch.id)) || (dinner && !visits.some((v) => v.idea.id === dinner.id))) return null;
  return { visits, openMeals, cost };
}

function* orders(slots: readonly Slot[], added: Slot | null): Generator<Slot[]> {
  const all = added ? [...slots, added] : [...slots];
  if (all.length <= 5) {
    const walk = function* (left: Slot[], done: Slot[]): Generator<Slot[]> {
      if (!left.length) yield done;
      for (const s of left) {
        // Times people chose stay in time order.
        if (s.pinned != null && left.some((o) => o.pinned != null && o.pinned < s.pinned!)) continue;
        yield* walk(left.filter((o) => o !== s), [...done, s]);
      }
    };
    yield* walk(all, []);
    return;
  }
  // A long day keeps its order; the new place goes wherever it fits best.
  if (!added) yield all;
  else for (let i = 0; i <= slots.length; i++) yield [...slots.slice(0, i), added, ...slots.slice(i)];
}

function bestOf(slots: readonly Slot[], added: Slot | null, frame: Frame, lunch: DraftIdea | null, dinner: DraftIdea | null): { slots: Slot[]; timeline: Timeline } | null {
  let best: { slots: Slot[]; timeline: Timeline } | null = null;
  for (const order of orders(slots, added)) {
    const timeline = timelineOf(order, frame, lunch, dinner);
    if (timeline && (!best || timeline.cost < best.timeline.cost)) best = { slots: order, timeline };
  }
  return best;
}

const net = (i: DraftIdea) => i.ups - i.downs;
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

function whyFor(i: DraftIdea): string {
  if (i.mustFans.length) return i.mustFans.length === 1 ? `A must do for one of you, ${plural(i.ups, "yes vote")}` : `A must do for ${i.mustFans.length} of you, ${plural(i.ups, "yes vote")}`;
  if (i.ups) return plural(i.ups, "yes vote");
  if (i.plan && i.plan.drafted !== "added") return "Already on your plan";
  return "Popular here; nobody has voted on it yet";
}

const kmFrom = (stop: DayDraftStop, i: DraftIdea) => (i.lat != null && i.lon != null ? distanceKm({ lat: stop.lat, lon: stop.lon }, { lat: i.lat, lon: i.lon }) : 0);

/** Drafts one stop's days. `served` counts how many of each member's favourites are in so far, across the whole route. */
export function draftStop(stop: DayDraftStop, options: DraftOptions = {}, served: Map<string, number> = new Map()): StopDraft {
  const pace = options.pace ?? "balanced";
  const fill = options.fill ?? true;
  const yes = new Set(options.dayTrips ?? []);
  const no = new Set(options.noDayTrips ?? []);
  const count = stopDayCount(stop.nights, stop.last ?? false);
  const days = Array.from({ length: count }, (_, i): DayState => {
    const frame = frameFor(stop, i + 1, pace);
    return { frame, slots: [], timeline: { visits: [], openMeals: [], cost: 0 }, lunch: null, dinner: null, loose: [], dayTrip: null };
  });
  const placed = new Set<string>();
  const serve = (i: DraftIdea) => {
    placed.add(i.id);
    for (const f of i.fans) served.set(f, (served.get(f) ?? 0) + 1);
  };
  const isDayTrip = (i: DraftIdea) => i.dayTrip === true || kmFrom(stop, i) > DAY_TRIP_KM;
  /** On a day because a person said so. The draft's own earlier choices are open again. */
  const byHand = (i: DraftIdea) => Boolean(i.plan) && i.plan!.drafted !== "added";
  const dayByHand = (i: DraftIdea) => (byHand(i) && i.plan!.drafted !== "scheduled" ? i.plan!.day : null);
  const timeByHand = (i: DraftIdea) => (byHand(i) && !i.plan!.drafted && i.plan!.startTime ? toMin(i.plan!.startTime) : null);

  // 1. What people placed themselves. Timed first, then the ones with only a day.
  const fixed = stop.ideas.filter((i) => dayByHand(i) != null && dayByHand(i)! <= count);
  for (const i of [...fixed].sort((a, b) => (timeByHand(a) ?? 9999) - (timeByHand(b) ?? 9999))) {
    const day = days[dayByHand(i)! - 1]!;
    const pinned = timeByHand(i);
    serve(i);
    if (pinned != null) day.slots.push({ idea: i, pinned });
    else {
      const best = isFood(i) || day.frame.kind === "away" ? null : bestOf(day.slots, { idea: i, pinned: null }, day.frame, null, null);
      if (best) Object.assign(day, best);
      else day.loose.push(i);
    }
  }
  for (const d of days) {
    const best = bestOf(d.slots, null, d.frame, null, null);
    if (best) Object.assign(d, best);
  }

  // 2. Everything that could still go in.
  const planned = (i: DraftIdea) => byHand(i) && !placed.has(i.id);
  const wanted = stop.ideas.filter((i) => !placed.has(i.id) && !i.vetoed && (planned(i) || net(i) > 0));
  const leftOut: LeftOut[] = [];
  const leave = (i: DraftIdea, reason: LeftOutReason, message: string) => leftOut.push({ activityId: i.id, title: i.title, reason, message, ups: i.ups });
  const stay = `${shortDate(stop.arrive)}${count > 1 ? ` to ${shortDate(addDays(stop.arrive, count - 1))}` : ""}`;
  for (const i of stop.ideas) {
    if (placed.has(i.id) || !i.ups) continue;
    if (i.vetoed) leave(i, "veto", "Someone used their veto on it.");
    else if (net(i) <= 0 && !planned(i)) leave(i, "voted_down", net(i) < 0 ? "More of you said no than yes." : "As many of you said no as yes.");
  }

  const worth = (i: DraftIdea) => {
    if (planned(i)) return 100 + net(i);
    const fair = Math.max(0, ...i.fans.map((f) => ((served.get(f) ?? 0) === 0 ? 1.5 : served.get(f) === 1 ? 0.5 : 0)));
    return net(i) + 2 * i.mustFans.length + fair + (i.popularity ?? 0) * 0.1;
  };
  const sights = (d: DayState) => d.slots.filter((s) => !LATE.has(s.idea.category ?? "") && !isFood(s.idea));
  const sightsOn = (d: DayState) => sights(d).length;
  /** Whether the day has room for one more; `extra` lets in one a person already planned. */
  const room = (d: DayState, i: DraftIdea, extra = 0) => {
    const used = sights(d).reduce((n, s) => n + minutesFor(s.idea), 0);
    return sightsOn(d) < d.frame.cap + extra && (used === 0 ? d.frame.cap > 0 : used + minutesFor(i) <= d.frame.minutes + extra * 120);
  };

  const reasonFor = (i: DraftIdea): [LeftOutReason, string] => {
    const seen = days.filter((d) => d.frame.kind !== "away").map((d) => visitWindows(i, d.frame.date, d.frame.sun).why);
    if (seen.length && seen.every((w) => w === "date")) return ["date", whenText(i, stop.cityName, stay)];
    if (seen.length && seen.every((w) => w != null)) return seen.includes("dark") ? ["dark", "It needs daylight, and there is none to spare then."] : ["closed", `It's closed on the days you're in ${stop.cityName}.`];
    return ["full", `The days in ${stop.cityName} are full.`];
  };

  /** Puts an idea on whichever day it costs least; false when it fits on none. */
  const place = (i: DraftIdea, extra = 0): boolean => {
    let best: { day: DayState; slots: Slot[]; timeline: Timeline; score: number } | null = null;
    const late = LATE.has(i.category ?? "");
    for (const d of days) {
      if (d.frame.kind === "away" || d.dayTrip) continue;
      if (late ? d.slots.some((s) => LATE.has(s.idea.category ?? "")) : !room(d, i, extra)) continue;
      // A time a person gave it without a day holds on whichever day it gets.
      const pinned = timeByHand(i);
      if (pinned != null && (pinned < d.frame.start || pinned + minutesFor(i) > d.frame.end)) continue;
      const fit = bestOf(d.slots, { idea: i, pinned }, d.frame, d.lunch, d.dinner);
      if (!fit) continue;
      // Spread the trip out: a busier day has to save real travel to win.
      const score = fit.timeline.cost - d.timeline.cost + sightsOn(d) * 12;
      if (!best || score < best.score) best = { day: d, ...fit, score };
    }
    if (!best) return false;
    best.day.slots = best.slots;
    best.day.timeline = best.timeline;
    serve(i);
    return true;
  };

  // 3. Day trips the group said yes to, each on a full day with nothing on it yet.
  const freeDay = (i: DraftIdea) =>
    days.find((d) => d.frame.kind === "full" && !d.dayTrip && !d.slots.length && !d.loose.length && visitWindows(i, d.frame.date, d.frame.sun).intervals.length > 0);
  const trips = stop.ideas.filter((i) => !placed.has(i.id) && !i.vetoed && !isFood(i) && isDayTrip(i) && (planned(i) || net(i) >= 0));
  for (const i of trips.filter((x) => yes.has(x.id) || planned(x)).sort((a, b) => worth(b) - worth(a))) {
    const d = freeDay(i);
    if (!d) {
      leave(i, "day_trip", `It takes a day of its own, and no day in ${stop.cityName} is free.`);
      continue;
    }
    d.dayTrip = i;
    serve(i);
  }

  // 4. The votes, best first, counting again after each: whoever has nothing in yet moves up.
  const queue = new Set(wanted.filter((i) => !placed.has(i.id) && (!isFood(i) || timeByHand(i) != null) && !isDayTrip(i)));
  while (queue.size) {
    let next: DraftIdea | null = null;
    for (const i of queue) if (!next || worth(i) > worth(next) || (worth(i) === worth(next) && i.id < next.id)) next = i;
    queue.delete(next!);
    if (!place(next!, planned(next!) ? 1 : 0)) leave(next!, ...reasonFor(next!));
  }

  // 5. Well-known places in what is left, only near what is already there.
  const spare = stop.ideas.filter((i) => !placed.has(i.id) && !i.vetoed && !i.ups && !i.downs && !planned(i)).sort((a, b) => (b.popularity ?? 0) - (a.popularity ?? 0) || a.id.localeCompare(b.id));
  if (fill) {
    for (const i of spare.filter((x) => !isFood(x) && !LATE.has(x.category ?? "") && !isDayTrip(x)).slice(0, FILL_POOL)) {
      const open = days.filter((d) => !d.dayTrip && room(d, i));
      let best: { day: DayState; slots: Slot[]; timeline: Timeline; added: number } | null = null;
      for (const d of open) {
        const fit = bestOf(d.slots, { idea: i, pinned: null }, d.frame, null, null);
        const added = fit ? fit.timeline.cost - d.timeline.cost : Infinity;
        if (fit && added <= 45 && (!best || added < best.added)) best = { day: d, ...fit, added };
      }
      if (!best) continue;
      best.day.slots = best.slots;
      best.day.timeline = best.timeline;
      serve(i);
    }
  }

  // 6. Meals: the places people voted for first, then somewhere good close by.
  const seat = (i: DraftIdea, d: DayState, meal: "lunch" | "dinner"): Timeline | null =>
    d.dayTrip || d[meal] ? null : timelineOf(d.slots, d.frame, meal === "lunch" ? i : d.lunch, meal === "dinner" ? i : d.dinner);
  const eatAt = (i: DraftIdea, d: DayState, meal: "lunch" | "dinner", timeline: Timeline) => {
    d[meal] = i;
    d.timeline = timeline;
    serve(i);
  };
  // A place to eat that was given a day but no time goes on that day.
  for (const d of days) {
    for (const i of [...d.loose].filter(isFood)) {
      const fits = (["lunch", "dinner"] as const).map((meal) => ({ meal, t: seat(i, d, meal) })).filter((x): x is { meal: "lunch" | "dinner"; t: Timeline } => x.t != null);
      const best = fits.sort((a, b) => a.t.cost - b.t.cost)[0];
      if (!best) continue;
      d.loose = d.loose.filter((x) => x !== i);
      d[best.meal] = i;
      d.timeline = best.t;
    }
  }
  const tables = new Set(wanted.filter((i) => !placed.has(i.id) && isFood(i) && timeByHand(i) == null));
  while (tables.size) {
    let next: DraftIdea | null = null;
    for (const i of tables) if (!next || worth(i) > worth(next) || (worth(i) === worth(next) && i.id < next.id)) next = i;
    tables.delete(next!);
    let best: { d: DayState; meal: "lunch" | "dinner"; t: Timeline; cost: number } | null = null;
    for (const d of days) {
      if (d.frame.kind === "away") continue;
      for (const meal of ["lunch", "dinner"] as const) {
        const t = seat(next!, d, meal);
        const cost = t ? t.cost - d.timeline.cost : Infinity;
        if (t && cost <= 90 && (!best || cost < best.cost)) best = { d, meal, t, cost };
      }
    }
    if (best) eatAt(next!, best.d, best.meal, best.t);
    else {
      const [reason, message] = reasonFor(next!);
      leave(next!, reason === "full" ? "meals" : reason, reason === "full" ? `No free lunch or dinner in ${stop.cityName} is near enough to it.` : message);
    }
  }
  if (fill) {
    const kitchens = spare.filter((i) => isFood(i) || i.category === "cafe");
    for (const d of days) {
      if (d.frame.kind === "away" || d.dayTrip) continue;
      for (const meal of ["lunch", "dinner"] as const) {
        if (d[meal] || !d.timeline.openMeals.includes(meal)) continue;
        const around = d.slots.map((s) => s.idea);
        const near = (i: DraftIdea) => Math.min(...around.map((s) => hopBetween(s, i)?.km ?? Infinity));
        const options = kitchens
          .filter((i) => !placed.has(i.id) && (meal === "lunch" || isFood(i)) && (!around.length || near(i) <= MEAL_KM))
          .map((i) => ({ i, t: seat(i, d, meal) }))
          .filter((x): x is { i: DraftIdea; t: Timeline } => x.t != null)
          .sort((a, b) => a.t.cost - (a.i.popularity ?? 0) * 20 - (b.t.cost - (b.i.popularity ?? 0) * 20) || a.i.id.localeCompare(b.i.id));
        if (options[0]) eatAt(options[0].i, d, meal, options[0].t);
      }
    }
  }

  // 7. Day trips nobody has answered yet, offered with the day they would take.
  const dayTrips: DayTripChoice[] = [];
  for (const i of trips.filter((x) => !placed.has(x.id) && !leftOut.some((l) => l.activityId === x.id)).sort((a, b) => worth(b) - worth(a) || (b.popularity ?? 0) - (a.popularity ?? 0))) {
    const said = no.has(i.id);
    if (i.ups && !yes.has(i.id)) leave(i, "day_trip", said ? "You said no to this day trip." : `It's a day trip, ${Math.round(kmFrom(stop, i))} km out. Say yes to give it a day.`);
    if (said || dayTrips.length >= MAX_DAY_TRIP_CHOICES || (!i.ups && (!fill || count < 4))) continue;
    // The full day with the fewest favourites on it is the one to give up.
    const day = days
      .filter((d) => d.frame.kind === "full" && !d.dayTrip && !d.slots.some((s) => s.pinned != null || byHand(s.idea)) && !d.loose.length && visitWindows(i, d.frame.date, d.frame.sun).intervals.length)
      .sort((a, b) => a.slots.reduce((n, s) => n + s.idea.ups, 0) - b.slots.reduce((n, s) => n + s.idea.ups, 0))[0];
    if (day) dayTrips.push({ activityId: i.id, title: i.title, km: Math.round(kmFrom(stop, i)), ups: i.ups, stopDay: day.frame.stopDay, date: day.frame.date });
  }

  return {
    stopId: stop.stopId,
    cityName: stop.cityName,
    days: days.map((d) => dayOut(d, stop, { byHand, dayByHand, timeByHand })),
    leftOut: leftOut.sort((a, b) => b.ups - a.ups || a.title.localeCompare(b.title)),
    dayTrips,
  };
}

function dayOut(d: DayState, stop: DayDraftStop, hand: { byHand: (i: DraftIdea) => boolean; dayByHand: (i: DraftIdea) => number | null; timeByHand: (i: DraftIdea) => number | null }): DraftDay {
  const mark = (i: DraftIdea): DraftMark | null => (!hand.byHand(i) ? "added" : hand.dayByHand(i) == null ? "scheduled" : hand.timeByHand(i) == null ? "timed" : null);
  const visits: Visit[] = d.dayTrip ? [tripVisit(d.dayTrip, d.frame, stop)] : d.timeline.visits;
  const items = visits.map((v): DraftItem => {
    const m = mark(v.idea);
    return {
      activityId: v.idea.id,
      title: v.idea.title,
      startTime: m ? toTime(v.start) : v.idea.plan!.startTime,
      durationMin: m ? v.minutes : v.idea.plan!.durationMin,
      role: v.role,
      why: whyFor(v.idea),
      travel: v.travel,
      kept: m == null,
      mark: m,
    };
  });
  const loose = d.loose.map((i): DraftItem => ({ activityId: i.id, title: i.title, startTime: null, durationMin: i.plan?.durationMin ?? null, role: "sight", why: whyFor(i), travel: null, kept: true, mark: null }));
  return { stopDay: d.frame.stopDay, date: d.frame.date, kind: d.frame.kind, items: [...items, ...loose], openMeals: d.frame.kind === "away" ? [] : d.dayTrip ? ["dinner"] : d.timeline.openMeals };
}

function tripVisit(i: DraftIdea, frame: Frame, stop: DayDraftStop): Visit {
  const there = hopBetween(stop, i);
  const open = visitWindows(i, frame.date, frame.sun).intervals[0] ?? [frame.start, frame.end];
  const start = quarter(Math.max(h(8.5) + (there?.minutes ?? 60), open[0]));
  return { idea: i, start, minutes: Math.max(60, Math.min(Math.max(minutesFor(i), 180), open[1] - start, h(18) - start)), role: "day_trip", travel: there };
}

function whenText(i: DraftIdea, city: string, stay: string): string {
  const w = i.when!;
  const days = `you're in ${city} ${stay}`;
  if ("on" in w) return `It's on ${shortDate(w.on)}, and ${days}.`;
  if ("from" in w) return `It's only on ${shortDate(w.from)} to ${shortDate(w.to)}, and ${days}.`;
  return `It isn't on any of the days ${days}.`;
}

/** Drafts a route's stops in order, sharing out the group's favourites across all of them. */
export function draftDays(stops: readonly DayDraftStop[], options: DraftOptions = {}): { stops: StopDraft[]; unlucky: string[] } {
  const served = new Map<string, number>();
  // A city visited twice shares its ideas: one goes where a person planned it, else to the first stop with room.
  const handAt = new Map<string, string>();
  for (const s of stops) for (const i of s.ideas) if (i.plan && i.plan.drafted !== "added" && !handAt.has(i.id)) handAt.set(i.id, s.stopId);
  const used = new Set<string>();
  const drafts = stops.map((s) => {
    const mine = s.ideas.filter((i) => (i.plan && i.plan.drafted !== "added") || (!used.has(i.id) && !handAt.has(i.id)));
    const draft = draftStop({ ...s, ideas: mine }, options, served);
    for (const d of draft.days) for (const i of d.items) used.add(i.activityId);
    return draft;
  });
  const told = new Set<string>();
  for (const d of [...drafts].reverse()) {
    d.leftOut = d.leftOut.filter((l) => !used.has(l.activityId) && !told.has(l.activityId) && Boolean(told.add(l.activityId)));
    d.dayTrips = d.dayTrips.filter((t) => !used.has(t.activityId));
  }
  const fans = new Set(stops.flatMap((s) => s.ideas.flatMap((i) => [...i.fans])));
  return { stops: drafts, unlucky: [...fans].filter((f) => !served.get(f)).sort() };
}

// --- one day at a time --------------------------------------------------------------------------------------------

export interface RainSwap {
  outId: string;
  outTitle: string;
  inId: string;
  inTitle: string;
  /** For the plan it takes over. */
  startTime: string | null;
  durationMin: number;
}

/**
 * If it rains: the day's outdoor place that matters least to the group, and somewhere indoors to go instead, open at
 * that time and close by. Null when the day has nothing outdoors or nothing suits.
 */
export function rainSwap(day: { date: string; sun: SunTimes | null; items: readonly (DraftIdea & { startTime: string | null })[] }, others: readonly DraftIdea[]): RainSwap | null {
  const outdoors = day.items.filter((i) => i.indoor === false && !isFood(i) && !(i.when && "on" in i.when)).sort((a, b) => net(a) - net(b));
  for (const out of outdoors) {
    const start = out.startTime ? toMin(out.startTime) : null;
    const best = others
      .filter((i) => i.indoor === true && !i.vetoed && net(i) >= 0 && !isFood(i) && !LATE.has(i.category ?? "") && onItsDate(i.when, day.date))
      .flatMap((i) => {
        const minutes = minutesFor(i);
        const open = visitWindows(i, day.date, day.sun).intervals.some(([a, b]) => (start == null ? b - a >= minutes : start >= a && start + minutes <= b));
        const hop = hopBetween(out, i);
        return open && (!hop || hop.minutes <= 30) ? [{ i, minutes, score: net(i) * 2 + (i.popularity ?? 0) - (hop?.minutes ?? 20) / 20 }] : [];
      })
      .sort((a, b) => b.score - a.score || a.i.id.localeCompare(b.i.id))[0];
    if (best) return { outId: out.id, outTitle: out.title, inId: best.i.id, inTitle: best.i.title, startTime: out.startTime, durationMin: best.minutes };
  }
  return null;
}

/** What is wrong with a time someone chose: shut, or after dark for somewhere that needs daylight. Null when nothing is known to be. */
export function timeProblem(p: VisitPlace, date: string, startTime: string, minutes: number, sun: SunTimes | null): { kind: "closed" | "dark"; message: string } | null {
  if (!onItsDate(p.when, date)) return null;
  const start = toMin(startTime);
  const end = start + Math.min(minutes, 30);
  if (needsDaylight(p) && sun && (end <= sun.rise || start >= sun.set)) {
    return { kind: "dark", message: start >= sun.set ? `The sun sets at ${toTime(sun.set)}` : `The sun rises at ${toTime(sun.rise)}` };
  }
  if (!p.openingHours) return null;
  const hours = visitWindows({ openingHours: p.openingHours, indoor: true }, date, null);
  if (!hours.known) return null;
  if (!hours.intervals.length) return { kind: "closed", message: `Usually closed on ${DAY_NAMES[weekday(date)]}` };
  if (hours.intervals.some(([a, b]) => start >= a && end <= b)) return null;
  // Late opening from the night before isn't checked: say nothing rather than something wrong.
  if (start < h(5)) return null;
  return { kind: "closed", message: `Usually open ${hours.intervals.map(([a, b]) => `${toTime(a)} to ${toTime(b)}`).join(" and ")}` };
}

const DAY_NAMES = ["Sundays", "Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays"];

export interface TimedPlace extends Pinned {
  id: string;
  startTime: string;
  durationMin: number | null;
  /** Stays at its time: a meal, or something on a date of its own. */
  fixed: boolean;
}

/**
 * The day's timed places in the order with the least getting about. Fixed ones keep their time, the others trade
 * places with each other, and nothing starts before the group can be there. `fits` turns down a time that doesn't
 * suit a place (closed, or dark). Null when no order saves at least five minutes.
 */
export function shortestDay(items: readonly TimedPlace[], fits: (id: string, startTime: string, minutes: number) => boolean = () => true): { times: { id: string; startTime: string }[]; savedMinutes: number } | null {
  const day = [...items].sort((a, b) => a.startTime.localeCompare(b.startTime));
  const free = day.filter((i) => !i.fixed && i.lat != null && i.lon != null);
  if (free.length < 2 || free.length > 7) return null;
  const movable = new Set(free);
  const cost = (list: readonly TimedPlace[]) => list.slice(1).reduce((n, x, i) => n + (hopBetween(list[i], x)?.minutes ?? 0), 0);
  const was = cost(day);
  let best: { times: { id: string; startTime: string }[]; cost: number } | null = null;
  const settle = (list: TimedPlace[]) => {
    const total = cost(list);
    if (total > was - 5 || (best && total >= best.cost)) return;
    const times: { id: string; startTime: string }[] = [];
    let ready = 0;
    for (const [n, place] of list.entries()) {
      const slot = toMin(day[n]!.startTime);
      const there = n ? ready + (hopBetween(list[n - 1], place)?.minutes ?? 0) : slot;
      const start = movable.has(place) ? Math.ceil(Math.max(slot, there) / 5) * 5 : toMin(place.startTime);
      const minutes = place.durationMin ?? 60;
      if (start < there || start + minutes > 24 * 60) return;
      if (movable.has(place) && !fits(place.id, toTime(start), minutes)) return;
      if (toTime(start) !== place.startTime) times.push({ id: place.id, startTime: toTime(start) });
      ready = start + minutes;
    }
    best = { times, cost: total };
  };
  const place = (n: number, left: readonly TimedPlace[], done: TimedPlace[]) => {
    if (n === day.length) return settle(done);
    const here = day[n]!;
    if (!movable.has(here)) return place(n + 1, left, [...done, here]);
    for (const x of left) place(n + 1, left.filter((o) => o !== x), [...done, x]);
  };
  place(0, free, []);
  const found = best as { times: { id: string; startTime: string }[]; cost: number } | null;
  return found && found.times.length ? { times: found.times, savedMinutes: was - found.cost } : null;
}
