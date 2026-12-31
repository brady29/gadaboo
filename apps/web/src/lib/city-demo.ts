import type { City } from "@gadaboo/contracts";
import { addDays } from "@gadaboo/rules";
import { fold, kmBetween } from "./home-airports";
import { hasAnswers, type SignupDraft } from "./signup-draft";

/*
 * "Try it" on the homepage: a few ideas for any city Gadaboo has picks for, dealt for voting, and the liked ones laid
 * out by day. It all runs in the browser on files made when the site was built (/places/data): no account, no model.
 * Going on to plan the trip puts the city, the dates and the liked ideas in the sign-up draft (lib/signup-draft).
 */

export interface DemoPick {
  id: string;
  title: string;
  summary: string;
  category: string;
  durationMin: number;
  bestTime: "morning" | "afternoon" | "evening" | "night" | "any";
  priceLevel: "free" | "$" | "$$" | "$$$";
  lat: number;
  lon: number;
  dayTrip?: boolean;
}

/** One city the demo can deal for: a row of /places/data. */
export interface DemoCity {
  code: string;
  name: string;
  country: string;
  iso: string;
  slug: string;
  lat: number;
  lon: number;
}

export type DemoVote = -1 | 0 | 1;

export const DEAL_SIZE = 10;
export const MIN_DAYS = 1;
export const MAX_DAYS = 7;
/** A day holds this many ideas at most, and about this many minutes of them. */
const PER_DAY = 4;
const DAY_MINUTES = 9 * 60;

/**
 * A hand of ideas: the list's own order (best known first), but no more than two of a kind and one day trip, so the
 * hand has a museum, a market and a walk in it. `round` deals the next hand, starting over when they run out.
 */
export function dealIdeas(picks: readonly DemoPick[], round = 0, size = DEAL_SIZE): DemoPick[] {
  const hands: DemoPick[][] = [];
  let left = [...picks];
  while (left.length) {
    const hand: DemoPick[] = [];
    const kinds = new Map<string, number>();
    let trips = 0;
    for (const p of left) {
      if (hand.length >= size) break;
      if ((kinds.get(p.category) ?? 0) >= 2 || (p.dayTrip && trips >= 1)) continue;
      hand.push(p);
      kinds.set(p.category, (kinds.get(p.category) ?? 0) + 1);
      if (p.dayTrip) trips++;
    }
    hands.push(hand);
    const dealt = new Set(hand.map((p) => p.id));
    left = left.filter((p) => !dealt.has(p.id));
  }
  // A last hand of one or two isn't worth dealing.
  const full = hands.filter((h, i) => i === 0 || h.length >= Math.min(5, size));
  return full.length ? full[((round % full.length) + full.length) % full.length]! : [];
}

export interface DemoDay {
  /** 1 for the first day. */
  day: number;
  picks: DemoPick[];
}

const TIME_ORDER: Record<DemoPick["bestTime"], number> = { morning: 0, any: 1, afternoon: 1, evening: 2, night: 3 };

/** A day's ideas in the order to do them: by the best time for each, and the nearest next within the same time. */
function inOrder(picks: readonly DemoPick[]): DemoPick[] {
  const left = [...picks];
  const out: DemoPick[] = [];
  while (left.length) {
    const time = Math.min(...left.map((p) => TIME_ORDER[p.bestTime]));
    const last = out.at(-1);
    const next = left.filter((p) => TIME_ORDER[p.bestTime] === time).sort((a, b) => (last ? kmBetween(last, a) - kmBetween(last, b) : 0))[0]!;
    out.push(next);
    left.splice(left.indexOf(next), 1);
  }
  return out;
}

/**
 * The liked ideas on their days. A day trip takes a day of its own, from the last day back; the rest go together by
 * how near they are to each other, up to four a day. What doesn't fit is handed back rather than squeezed in.
 */
export function planDays(liked: readonly DemoPick[], days: number): { days: DemoDay[]; left: DemoPick[] } {
  const count = Math.max(MIN_DAYS, Math.min(MAX_DAYS, Math.round(days) || MIN_DAYS));
  const plan: DemoDay[] = Array.from({ length: count }, (_, i) => ({ day: i + 1, picks: [] }));
  const left: DemoPick[] = [];
  const town = liked.filter((p) => !p.dayTrip);
  const trips = liked.filter((p) => p.dayTrip);
  // Keep a day for the city when anything in it was liked.
  const forTrips = Math.min(trips.length, town.length ? count - 1 : count);
  trips.forEach((p, i) => (i < forTrips ? plan[count - 1 - i]!.picks.push(p) : left.push(p)));
  const free = plan.slice(0, count - forTrips);

  const waiting = [...town];
  const target = free.length ? Math.min(PER_DAY, Math.ceil(town.length / free.length)) : 0;
  for (const d of free) {
    // Each day starts from the best-placed idea still waiting and takes the ones nearest to it.
    const first = waiting.shift();
    if (!first) break;
    d.picks.push(first);
    let minutes = first.durationMin;
    for (const p of [...waiting].sort((a, b) => kmBetween(first, a) - kmBetween(first, b))) {
      if (d.picks.length >= target) break;
      if (minutes + p.durationMin > DAY_MINUTES) continue;
      d.picks.push(p);
      minutes += p.durationMin;
      waiting.splice(waiting.indexOf(p), 1);
    }
  }
  // Long ideas can leave some over while a later day still has room.
  for (const p of [...waiting]) {
    const room = free.find((d) => d.picks.length < PER_DAY && d.picks.reduce((n, x) => n + x.durationMin, 0) + p.durationMin <= DAY_MINUTES);
    if (room) room.picks.push(p);
    else left.push(p);
  }
  return { days: plan.map((d) => ({ day: d.day, picks: inOrder(d.picks) })), left };
}

/** The cities for what someone typed, names starting with it first; the country's name finds its cities too. */
export function searchDemoCities(cities: readonly DemoCity[], text: string, limit = 7): DemoCity[] {
  const q = fold(text);
  if (!q) return [];
  const tier = (c: DemoCity) => {
    const name = fold(c.name);
    if (name === q) return 0;
    if (name.startsWith(q)) return 1;
    if (name.split(/[\s(-]+/).some((w) => w.startsWith(q))) return 2;
    return q.length >= 3 && fold(c.country).startsWith(q) ? 3 : 9;
  };
  return cities
    .map((city) => ({ city, tier: tier(city) }))
    .filter((c) => c.tier < 9)
    .sort((a, b) => a.tier - b.tier || a.city.name.localeCompare(b.city.name, "en"))
    .slice(0, limit)
    .map((c) => c.city);
}

/** The first Friday at least eight weeks out: a long weekend to start from. */
export function demoStart(today: string): string {
  const start = addDays(today, 56);
  const weekday = new Date(`${start}T12:00:00Z`).getUTCDay();
  return addDays(start, (5 - weekday + 7) % 7);
}

const asCity = (c: DemoCity): City => ({ code: c.code, name: c.name, lat: c.lat, lon: c.lon, countryIso: c.iso, countryName: c.country });

/**
 * The sign-up draft after going on from the demo: where to is the demo's city, the dates are the demo's, and the
 * liked ideas come along in the order of the plan. Home and the group size, if already answered, stay.
 */
export function draftFromDemo(was: SignupDraft, demo: { city: DemoCity; startDate: string; days: number; plan: ReturnType<typeof planDays> }): SignupDraft {
  const ideas = [...demo.plan.days.flatMap((d) => d.picks), ...demo.plan.left].map((p) => ({ cityCode: demo.city.code, title: p.title }));
  return {
    ...was,
    places: [{ kind: "city", city: asCity(demo.city) }],
    startDate: demo.startDate,
    latestReturn: demo.startDate ? addDays(demo.startDate, demo.days - 1) : "",
    ideas,
  };
}

/** The draft for "Plan a trip to X" on a city's page: the city goes first and other answers stay. */
export function draftWithCity(was: SignupDraft, city: DemoCity): SignupDraft {
  const others = was.places.filter((p) => !(p.kind === "city" && p.city.code === city.code));
  const place = { kind: "city" as const, city: asCity(city) };
  return hasAnswers(was) ? { ...was, places: [place, ...others].slice(0, 8) } : { ...was, places: [place] };
}
