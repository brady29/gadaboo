import type { ActivityRef, DayDraftView, RainSwapView, RouteView } from "@gadaboo/contracts";
import { addDays, draftDays, PACES, rainSwap, stopDayCount, sunTimes, type DayDraftStop, type DraftIdea, type DraftOptions, type TripPace } from "@gadaboo/rules";
import type { Repositories } from "../repositories";
import type { DraftIdeaRow } from "../repositories/votes";
import { versionConflict } from "../errors";
import { buildRouteView } from "./route-view";

type Repos = Pick<Repositories, "routes" | "trips" | "votes">;

/**
 * The day draft on a stored route: reads the group's votes, asks the rules for days, and writes them. Who voted what
 * stays in here; what comes out has counts, reasons and how many members have nothing in the plan yet.
 */
export function createDayDrafts(repos: Repos) {
  const toIdea = (i: DraftIdeaRow, plan: ActivityRef | undefined, days: number): DraftIdea => {
    // What a person chose, whatever an earlier draft made of it. A day the stop no longer has is no day.
    const own = plan?.own ?? plan;
    const day = own?.day != null && own.day <= days ? own.day : null;
    const yes = i.votes.filter((v) => v.value > 0);
    return {
      id: i.id,
      title: i.title,
      category: i.category,
      tags: i.tags,
      when: i.when,
      openingHours: i.openingHours,
      bestTime: i.bestTime,
      indoor: i.indoor,
      lat: i.lat,
      lon: i.lon,
      durationMin: i.durationMin,
      popularity: Math.max(0, Math.min(1, i.score)),
      ups: yes.length,
      downs: i.votes.filter((v) => v.value < 0).length,
      vetoed: i.votes.some((v) => v.value < 0 && v.strong),
      fans: yes.map((v) => v.userId),
      mustFans: yes.filter((v) => v.strong).map((v) => v.userId),
      plan: plan ? { day, startTime: own?.startTime ?? null, durationMin: own?.durationMin ?? null, drafted: plan.drafted === "added" ? "added" : null } : null,
    };
  };

  async function read(routeId: string): Promise<{ view: RouteView; stops: DayDraftStop[] } | null> {
    const stored = await repos.routes.load(routeId);
    if (!stored) return null;
    const view = buildRouteView(stored, "owner");
    const tripId = view.route.tripId;
    const codes = [...new Set(view.stops.map((s) => s.city.code))];
    const [voted, ...spare] = await Promise.all([repos.votes.draftVoted(tripId, routeId), ...codes.flatMap((c) => [false, true].map((food) => repos.votes.draftSpare(tripId, routeId, c, food)))]);
    const byCity = new Map<string, DraftIdeaRow[]>(codes.map((c) => [c, []]));
    for (const i of [...voted, ...spare.flat()]) byCity.get(i.cityCode)?.push(i);
    const stops = view.stops.map((s, n): DayDraftStop => {
      const planned = new Map(s.planned.map((p) => [p.id, p]));
      return {
        stopId: s.id,
        cityName: s.city.name,
        lat: s.city.lat,
        lon: s.city.lon,
        tz: s.city.tz ?? null,
        arrive: s.arrive,
        nights: s.nights,
        last: n === view.stops.length - 1,
        arriveMode: s.arriveMode,
        legsIn: s.legs,
        legsOut: view.stops[n + 1]?.legs ?? view.homeLegs,
        ideas: (byCity.get(s.city.code) ?? []).map((i) => toIdea(i, planned.get(i.id), stopDayCount(s.nights, n === view.stops.length - 1))),
      };
    });
    return { view, stops };
  }

  /** The trip's pace from its setup quiz, else balanced. */
  async function paceOf(tripId: string): Promise<TripPace> {
    const round = await repos.votes.round(tripId);
    try {
      const pace = (JSON.parse(round?.setupAnswers ?? "{}") as { pace?: TripPace }).pace;
      return pace && PACES.includes(pace) ? pace : "balanced";
    } catch {
      return "balanced";
    }
  }

  async function preview(routeId: string, options: DraftOptions = {}, userId: string | null = null): Promise<{ draft: DayDraftView; view: RouteView } | null> {
    const found = await read(routeId);
    if (!found) return null;
    const { view, stops } = found;
    const tripId = view.route.tripId;
    const pace = options.pace ?? (await paceOf(tripId));
    const { stops: days, unlucky } = draftDays(stops, { ...options, pace });
    const [members, elsewhere] = await Promise.all([repos.trips.members(tripId), repos.votes.likedElsewhere(tripId, [...new Set(view.stops.map((s) => s.city.code))])]);
    const stuck = new Set(unlucky);
    return {
      view,
      draft: {
        routeId,
        version: view.route.version,
        pace,
        stops: days,
        elsewhere: elsewhere.map((i) => ({ activityId: i.id, title: i.title, ups: i.ups, cityName: i.cityName, reason: "no_stop", message: `The route doesn't stop in ${i.cityName}.` })),
        unlucky: { you: userId != null && stuck.has(userId), others: members.filter((m) => stuck.has(m.id) && m.id !== userId).length },
        drafted: view.stops.some((s) => s.planned.some((p) => p.drafted)),
      },
    };
  }

  return {
    preview,

    /** Writes the draft if the route is still at `version`; otherwise the usual version conflict. */
    async apply(routeId: string, version: number, options: DraftOptions = {}, userId: string | null = null): Promise<DayDraftView | null> {
      const found = await preview(routeId, options, userId);
      if (!found) return null;
      const { draft, view } = found;
      if (draft.version !== version) throw versionConflict(draft.version);
      const was = new Map(view.stops.flatMap((s) => s.planned.map((p) => [`${s.id} ${p.id}`, { drafted: p.drafted ?? null, day: p.day ?? null, startTime: p.startTime ?? null }] as const)));
      const items = draft.stops.flatMap((s) =>
        s.days.flatMap((d) =>
          d.items.flatMap((i) => (i.mark ? [{ stopId: s.stopId, activityId: i.activityId, day: d.stopDay, startTime: i.startTime, durationMin: i.durationMin, mark: i.mark, was: was.get(`${s.stopId} ${i.activityId}`) ?? null }] : [])),
        ),
      );
      const kept = new Set(items.map((i) => `${i.stopId} ${i.activityId}`));
      const drop = view.stops.flatMap((s) => s.planned.filter((p) => p.drafted && !kept.has(`${s.id} ${p.id}`)).map((p) => p.id));
      const next = await repos.routes.writeDraft(routeId, version, [...new Set(drop)], items);
      if (next == null) throw versionConflict();
      return { ...draft, version: next, drafted: items.length > 0 };
    },

    /** One indoor swap for each day that has something outdoors planned. */
    async rainSwaps(routeId: string): Promise<RainSwapView[] | null> {
      const found = await read(routeId);
      if (!found) return null;
      const out: RainSwapView[] = [];
      for (const [n, stop] of found.stops.entries()) {
        const now = new Map(found.view.stops[n]!.planned.map((p) => [p.id, p]));
        const planned = stop.ideas.flatMap((i) => (now.has(i.id) ? [{ ...i, day: now.get(i.id)!.day ?? null, startTime: now.get(i.id)!.startTime ?? null }] : []));
        const others = stop.ideas.filter((i) => !i.plan);
        const offered = new Set<string>();
        for (const day of new Set(planned.flatMap((i) => (i.day ? [i.day] : [])))) {
          if (day > stopDayCount(stop.nights, stop.last ?? false)) continue;
          const date = addDays(found.view.stops[n]!.arrive, day - 1);
          const items = planned.filter((i) => i.day === day);
          // A different place for each day, so a wet week isn't the same museum every time.
          const swap = rainSwap({ date, sun: sunTimes(stop.lat, stop.lon, date, stop.tz), items }, others.filter((i) => !offered.has(i.id)));
          if (!swap) continue;
          offered.add(swap.inId);
          out.push({ stopId: stop.stopId, stopDay: day, date, ...swap });
        }
      }
      return out;
    },
  };
}

export type DayDrafts = ReturnType<typeof createDayDrafts>;
