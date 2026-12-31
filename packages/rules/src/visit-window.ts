import { weekday, withinRange } from "./dates";
import { parseOpeningHours, type OpenInterval } from "./opening-hours";
import type { SunTimes } from "./sun";
import type { When } from "./types";

/**
 * When in a day a place can be visited: its own dates, its opening hours where OpenStreetMap has them, usual hours for
 * its kind where it doesn't, and daylight for places that need it. The day draft and the itinerary's warnings share it.
 */
export interface VisitPlace {
  category?: string | null;
  tags?: readonly string[];
  when?: When | null;
  openingHours?: string | null;
  bestTime?: string | null;
  indoor?: boolean | null;
}

export interface VisitWindows {
  /** Local minutes after midnight; an end above 1440 runs past midnight. None: it can't be visited that day. */
  intervals: OpenInterval[];
  /** Why there are none: not its date, closed that day, or no daylight. */
  why: "date" | "closed" | "dark" | null;
  /** False when the hours are only what is usual for its kind. */
  known: boolean;
}

const h = (hours: number) => Math.round(hours * 60);

export const FOOD: ReadonlySet<string> = new Set(["restaurant", "street_food"]);
export const LATE: ReadonlySet<string> = new Set(["bar", "nightlife"]);
/** Outdoors and little to see after dark. A viewpoint or park the enrichment calls best in the evening is let off. */
const NEEDS_DAYLIGHT: ReadonlySet<string> = new Set(["hike", "nature_spot", "beach", "park_garden", "viewpoint"]);

const USUAL: Record<string, OpenInterval[]> = {
  museum: [[h(10), h(17.5)]],
  gallery: [[h(10), h(17.5)]],
  castle_palace: [[h(9.5), h(17)]],
  science_tech: [[h(10), h(17)]],
  cultural_centre: [[h(10), h(17.5)]],
  aquarium_zoo: [[h(9.5), h(17)]],
  temple_shrine: [[h(8.5), h(17)]],
  place_of_worship: [[h(9), h(17.5)]],
  historic_site: [[h(9), h(17.5)]],
  theme_park: [[h(10), h(20)]],
  shopping: [[h(10), h(20.5)]],
  electronics: [[h(10), h(20)]],
  arcade_gaming: [[h(10), h(23)]],
  landmark: [[h(8), h(22)]],
  monument: [[h(8), h(22)]],
  restaurant: [[h(11.5), h(14.5)], [h(17.5), h(22)]],
  street_food: [[h(11), h(22)]],
  cafe: [[h(8), h(18)]],
  dessert_bakery: [[h(9), h(19)]],
  bar: [[h(17), h(25)]],
  nightlife: [[h(20), h(27)]],
  performance: [[h(14), h(22.5)]],
  cinema: [[h(12), h(24)]],
  sports_venue: [[h(10), h(22)]],
  tour: [[h(9), h(19)]],
  sport_activity: [[h(9), h(18)]],
  onsen_spa: [[h(10), h(22)]],
};
const ANY: OpenInterval[] = [[h(9), h(21)]];
const NIGHT_MARKET: OpenInterval[] = [[h(17), h(23)]];
const DAY_MARKET: OpenInterval[] = [[h(8), h(17)]];
const OUTDOORS: OpenInterval[] = [[h(6), h(23)]];

const isEvening = (p: VisitPlace) => p.bestTime === "evening" || p.bestTime === "night";

/** Whether the place is only worth going to in daylight. */
export const needsDaylight = (p: VisitPlace) =>
  p.indoor !== true && NEEDS_DAYLIGHT.has(p.category ?? "") && !(isEvening(p) && (p.category === "viewpoint" || p.category === "park_garden"));

export const isFood = (p: VisitPlace) => FOOD.has(p.category ?? "") || (!p.category && Boolean(p.tags?.includes("food")));

/** Its fixed dates allow this day (a match on May 13, cherry blossom from March 25, a Saturday market). */
export function onItsDate(when: When | null | undefined, date: string): boolean {
  if (!when) return true;
  if ("on" in when) return when.on === date;
  if ("from" in when) return withinRange(date, when.from, when.to);
  return when.weekdays.includes(weekday(date));
}

export function visitWindows(p: VisitPlace, date: string, sun: SunTimes | null): VisitWindows {
  if (!onItsDate(p.when, date)) return { intervals: [], why: "date", known: true };
  const hours = parseOpeningHours(p.openingHours);
  let intervals: OpenInterval[];
  if (hours) {
    intervals = hours.always ? [...OUTDOORS] : [...(hours.days[weekday(date)] ?? [])];
    if (!intervals.length) return { intervals: [], why: "closed", known: true };
  } else {
    const c = p.category ?? "";
    intervals = c === "market" ? (isEvening(p) ? NIGHT_MARKET : DAY_MARKET) : NEEDS_DAYLIGHT.has(c) ? OUTDOORS : (USUAL[c] ?? (isFood(p) ? USUAL.restaurant! : ANY));
  }
  if (needsDaylight(p) && sun) {
    const lit = intervals.map(([a, b]): OpenInterval => [Math.max(a, sun.rise), Math.min(b, sun.set)]).filter(([a, b]) => b > a);
    if (!lit.length) return { intervals: [], why: "dark", known: Boolean(hours) };
    intervals = lit;
  }
  return { intervals, why: null, known: Boolean(hours) };
}
