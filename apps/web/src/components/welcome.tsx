"use client";

import { shortDate } from "@gadaboo/rules";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { usePageTitle } from "@/lib/title";
import {
  clamp,
  distanceKm,
  easeInOutCubic,
  lerp,
  lonDelta,
  range,
  slerp,
  smoothstep,
  toLonLat,
  toVec,
  angleBetween,
  type Vec3,
} from "@/lib/geo/globe";
import type { HomeCity, HomePlace } from "@/lib/home-airports";
import { canAutoPlan, draftShape, draftSummary, EMPTY_DRAFT, loadDraft, saveDraft, type SignupDraft, type SignupShape } from "@/lib/signup-draft";
import { localToday } from "@/lib/local-date";
import { DescribeTrip } from "./public/describe-trip";
import { PublicFooter } from "./public/footer";
import { useHomeContent } from "./public/home-content";
import { RouteGlobe, whenIdle, type GlobeStop } from "./route-globe";
import { AirportField, GroupField, PlacesField, ShapeToggle, SIGNUP_STEPS, useAirportBook, WhenFields } from "./signup-steps";
import { TryIt } from "./try-it";
import { Button } from "./ui";

/** Two places this close together are one stop on the globe. */
const SAME_PLACE_KM = 100;
/** How far an out-and-back trip's flight home swings away from the flight out, so both can be seen. */
const RETURN_BOW = 0.14;

const near = (a: GlobeStop, b: GlobeStop) => distanceKm(toVec(a.lon, a.lat), toVec(b.lon, b.lat)) < SAME_PLACE_KM;

/**
 * Where each picked place is on the globe, in the order picked. A country is drawn at its biggest city that isn't
 * home or picked by name already; until the city list has loaded (`cities` null) it is left out.
 */
export function placeStops(places: HomePlace[], cities: readonly HomeCity[] | null, home: GlobeStop | null): GlobeStop[] {
  const named = places.flatMap((p) => (p.kind === "city" ? [{ code: p.city.code, name: p.city.name, lat: p.city.lat, lon: p.city.lon }] : []));
  const taken = home ? [home, ...named] : named;
  return places.flatMap((p): GlobeStop[] => {
    if (p.kind === "city") return named.filter((s) => s.code === p.city.code);
    const inside = (cities ?? []).filter((c) => c.countryIso === p.country.iso);
    const at = inside.find((c) => !taken.some((t) => near(t, c))) ?? inside[0];
    return at ? [{ code: p.country.name, name: p.country.name, lat: at.lat, lon: at.lon }] : [];
  });
}

/**
 * The stops the globe flies: from home to each place in the order picked, and back home. Without a home it is only
 * the places, with no return to draw; with nothing answered there is no route at all.
 */
export function planRoute(home: GlobeStop | null, places: GlobeStop[]): GlobeStop[] {
  const start = home ? [{ code: home.code, name: home.name, lat: home.lat, lon: home.lon }] : [];
  const stops: GlobeStop[] = [...start];
  for (const p of places) {
    const from = stops.at(-1);
    if (from && near(from, p)) continue;
    stops.push(from ? { ...p, mode: "flight" } : p);
  }
  if (!home || stops.length < 2) return stops;
  return [...stops, { ...start[0]!, mode: "flight", label: false, ...(stops.length === 2 ? { bow: RETURN_BOW } : {}) }];
}

/** A route with what the scene needs worked out once: where each stop is on the sphere, and where the way out ends. */
export interface FlightPlan {
  stops: GlobeStop[];
  vecs: Vec3[];
  legs: number;
  /** Legs flown by the last place picked: all of them but the flight home. */
  outbound: number;
  /** The route starts and ends where the person is based. */
  fromHome: boolean;
}
export function flightPlan(home: GlobeStop | null, places: GlobeStop[]): FlightPlan {
  const stops = planRoute(home, places);
  const legs = Math.max(0, stops.length - 1);
  return { stops, vecs: stops.map((s) => toVec(s.lon, s.lat)), legs, outbound: home ? Math.max(0, legs - 1) : legs, fromHome: Boolean(home) };
}

/** How many legs, from the start, two routes fly the same: a place added at the end leaves the flight so far alone. */
export function sharedLegs(a: FlightPlan, b: FlightPlan): number {
  let i = 0;
  const same = (x?: GlobeStop, y?: GlobeStop) => Boolean(x && y && x.lat === y.lat && x.lon === y.lon);
  while (same(a.stops[i], b.stops[i])) i++;
  return Math.max(0, i - 1);
}

/*
 * The timeline the scene runs along, from the opening globe (0) to the pulled-back loop (1). Every beat is a window
 * of it, measured in the units it was first laid out in: screens of a scroll, in svh. The sign-up steps sit on it
 * (stepProgress) and the globe flies along it from one to the next.
 */
const SVH = { hero: 100, dive: 50, chapter: 120, final: 150 };
/** The sign-up steps asked while the route draws: where to, when, and who. */
const CHAPTERS = 3;
const TOTAL_SVH = SVH.hero + SVH.dive + CHAPTERS * SVH.chapter + SVH.final;
/** The point on the timeline `svh` in. */
const at = (svh: number) => svh / (TOTAL_SVH - 100);
// 0–30svh      the hero: the globe turns on its own behind the pitch
// 30–140svh    the camera dives onto the first stop: home, once someone has said where that is
// 120–480svh   the route draws itself stop by stop, the camera riding the traveller
// 480–560svh   the camera pulls back, and the globe sways slowly with the whole trip in view
const ROUTE_END = SVH.hero + SVH.dive + CHAPTERS * SVH.chapter - 30;
const BEATS = { dive: [at(30), at(140)], light: [at(100), at(135)], route: [at(120), at(ROUTE_END)], pull: [at(ROUTE_END), 1] } as const;

type Cam = { lon: number; lat: number; roll: number; cx: number; cy: number; radius: number };
const SHOTS = {
  hero: { wide: { cx: 0.71, cy: 0.53, radius: 0.4, roll: -16 }, narrow: { cx: 0.62, cy: 0.12, radius: 0.5, roll: -12 } },
  route: { wide: { cx: 0.62, cy: 0.5, radius: 1.15, roll: -6 }, narrow: { cx: 0.5, cy: 0.36, radius: 1.2, roll: -6 } },
  final: { wide: { cx: 0.68, cy: 0.47, radius: 0.5, roll: -12 }, narrow: { cx: 0.5, cy: 0.3, radius: 0.5, roll: -12 } },
};
/** How far, in degrees, the pulled-back globe sways to either side of the trip. */
const SWAY = 22;

/** The middle of the route, for the pulled-back camera to face. Null with no route, or one spread evenly all round. */
function middle(vecs: Vec3[]): { lon: number; lat: number } | null {
  const sum = vecs.reduce<Vec3>((s, v) => [s[0] + v[0], s[1] + v[1], s[2] + v[2]], [0, 0, 0]);
  const len = Math.hypot(...sum);
  return len > 0.05 ? toLonLat([sum[0] / len, sum[1] / len, sum[2] / len]) : null;
}

const mixCam = (a: Cam, b: Cam, t: number): Cam => ({
  lon: a.lon + lonDelta(a.lon, b.lon) * t,
  lat: lerp(a.lat, b.lat, t),
  roll: lerp(a.roll, b.roll, t),
  cx: lerp(a.cx, b.cx, t),
  cy: lerp(a.cy, b.cy, t),
  radius: lerp(a.radius, b.radius, t),
});

type Scene = Cam & { drawn: number; lit: number[]; dim: number };

/**
 * Where everything should be at progress p (before smoothing). `spin` is how far, in degrees, the finished globe has
 * swayed from the middle of the trip. `homeMix` runs from 0 to 1 after someone picks where they are based:
 * the opening globe stops turning by itself, comes round to face their city and lights it.
 */
function scene(p: number, time: number, wide: boolean, plan: FlightPlan, spin = 0, homeMix = 0): Scene {
  const shot = (k: keyof typeof SHOTS) => SHOTS[k][wide ? "wide" : "narrow"];
  const { vecs, legs } = plan;
  const turning: Cam = { ...shot("hero"), lon: 112 + time * 6, lat: 14 };
  const first = plan.stops[0];
  const route = range(p, ...BEATS.route) * legs;
  let drawn = 0;
  let routeCam: Cam;
  if (legs > 0) {
    const leg = Math.min(legs - 1, Math.floor(route));
    const t = easeInOutCubic(clamp(route - leg));
    drawn = route >= legs ? legs : leg + t;
    // The camera rides the traveller, a little south of it so the arc above has room.
    const rider = toLonLat(slerp(vecs[leg]!, vecs[leg + 1]!, t));
    // Long hauls pull the camera back mid-air, so both ends of an ocean crossing come into view.
    const span = Math.min(1, angleBetween(vecs[leg]!, vecs[leg + 1]!) / 0.9);
    routeCam = { ...shot("route"), lon: rider.lon, lat: rider.lat - 6, radius: shot("route").radius * (1 - 0.5 * Math.sin(Math.PI * t) * span) };
  } else {
    // Nowhere to fly yet: over the one place known, or the globe still turning by itself.
    routeCam = first ? { ...shot("route"), lon: first.lon, lat: first.lat - 6 } : { ...shot("route"), lon: turning.lon, lat: turning.lat, radius: shot("route").radius * 0.6 };
  }
  // Facing home, a little closer, swaying slowly so the globe is never quite still.
  const facingHome: Cam = first
    ? { ...shot("hero"), lon: first.lon + 5 * Math.sin(time * 0.22), lat: clamp(first.lat - 8, -55, 55), radius: shot("hero").radius * (wide ? 1.3 : 1.1) }
    : turning;
  const heroCam = plan.fromHome ? mixCam(turning, facingHome, homeMix) : turning;
  const centre = middle(vecs) ?? first ?? turning;
  const finalCam: Cam = { ...shot("final"), lon: centre.lon + spin, lat: clamp(centre.lat, -45, 45) };
  const dive = easeInOutCubic(range(p, ...BEATS.dive));
  const pull = easeInOutCubic(range(p, ...BEATS.pull));
  const cam = mixCam(mixCam(heroCam, routeCam, dive), finalCam, pull);
  const firstLit = Math.max(plan.fromHome ? homeMix : 0, smoothstep(range(p, ...BEATS.light)));
  const lit = plan.stops.map((_, i) => (i === 0 ? firstLit : clamp((drawn - i + 0.25) * 4)));
  return {
    ...cam,
    drawn,
    lit,
    // On a phone the globe rises over the top of the pitch, a little dimmed until the page moves on.
    dim: wide ? 1 : lerp(0.8, 1, dive),
  };
}

/**
 * Where on the timeline each sign-up step stands. "Where from" is the opening globe, turned to face home; "where to"
 * is the last place picked, so each pick flies there; "when" is back home, the return flown; "who" is halfway to the
 * pulled-back globe, and the account all the way, with the whole trip in view.
 */
export function stepProgress(step: number, plan: Pick<FlightPlan, "legs" | "outbound">): number {
  if (step <= 0) return 0;
  if (step >= SIGNUP_STEPS - 1) return 1;
  if (step === 1) return onRoute(plan.legs ? plan.outbound / plan.legs : 0);
  return step === 2 ? BEATS.route[1] : (BEATS.pull[0] + BEATS.pull[1]) / 2;
}
/** The point on the timeline `share` of the way along the route. */
const onRoute = (share: number) => lerp(BEATS.route[0], BEATS.route[1], share);

/** Where the scene stands after the route changes under it: the legs both routes share stay flown, the rest are not. */
export function rebase(p: number, was: FlightPlan, now: FlightPlan): number {
  if (p <= BEATS.route[0] || p > BEATS.route[1]) return p;
  const flown = Math.min(range(p, ...BEATS.route) * was.legs, sharedLegs(was, now));
  return onRoute(now.legs ? flown / now.legs : 0);
}

/**
 * The globe and the loop that drives it. The step sets where on the timeline the scene should be; moving to another
 * step flies there over a second or a few, longer for more legs, the camera riding the plane from stop to stop. One
 * animation frame per screen refresh eases the camera towards the scene and draws the globe, without going through React. The route
 * can change under it (someone picks a place): the loop takes the new one on its next frame.
 */
function useGlobeStage(plan: FlightPlan, step: number) {
  const pin = useRef<HTMLDivElement>(null);
  const back = useRef<HTMLCanvasElement>(null);
  const land = useRef<HTMLCanvasElement>(null);
  const front = useRef<HTMLCanvasElement>(null);
  const planRef = useRef(plan);
  planRef.current = plan;
  const stepRef = useRef(step);
  stepRef.current = step;

  // The globe starts once the page has painted and the browser has an idle moment, and only once the stage is on
  // screen (it is hidden while the app checks whether someone is signed in, and may never be shown).
  useEffect(() => {
    function startGlobe(): (() => void) | undefined {
      const box = pin.current;
      if (!box || !back.current || !land.current || !front.current) return;
      let flying = planRef.current;
      let globe: RouteGlobe;
      try {
        globe = new RouteGlobe(back.current, land.current, front.current, flying.stops);
      } catch {
        return;
      }
      globe.loadLand({ light: true });
      const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
      // The same test as the stylesheet's lg breakpoint, so the camera and the layout always agree.
      const wideQuery = window.matchMedia?.("(min-width: 1024px)");
      let wide = wideQuery?.matches ?? true;
      const onWide = (e: MediaQueryListEvent) => (wide = e.matches);
      wideQuery?.addEventListener("change", onWide);
      const fit = () => {
        const r = box.getBoundingClientRect();
        globe.resize(r.width, r.height);
      };
      fit();
      const sizes = new ResizeObserver(fit);
      sizes.observe(box);
      // Off screen or in a background tab the loop sleeps (no frames at all), and wakes when the stage comes back.
      let onScreen = true;
      const seen = new IntersectionObserver(([e]) => {
        onScreen = e?.isIntersecting ?? true;
        wake();
      });
      seen.observe(box);
      document.addEventListener("visibilitychange", wake);
      // While someone types in a field, or for a moment after they press a link or a button, the globe's own slow
      // motion holds still, so their keys and taps aren't queued behind its frames. A flight to the next stop still
      // flies.
      let typing = false;
      let quietUntil = 0;
      const onFocusIn = (e: FocusEvent) => {
        typing = e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement;
      };
      const onFocusOut = () => (typing = false);
      const onPress = (e: PointerEvent) => {
        if (e.target instanceof Element && e.target.closest("a, button")) quietUntil = performance.now() + 2000;
      };
      document.addEventListener("focusin", onFocusIn);
      document.addEventListener("focusout", onFocusOut);
      document.addEventListener("pointerdown", onPress, true);

      let cam: Scene | null = null;
      let last = performance.now();
      // When the route last came to start from someone's home; the globe takes a moment to come round to it.
      let homeSince = flying.fromHome ? last : 0;
      // How far the finished globe is through its sway; it sways only once the camera has pulled back.
      let sway = 0;
      // The flight between steps: where it set off from on the timeline, where it is going, when it left and for how long.
      let p = stepProgress(stepRef.current, flying);
      let flight = { from: p, to: p, since: last, ms: 1 };
      let drawnFrom = { p: Number.NaN, revision: -1, wide };
      let tick = 0;
      let shownDim = -1;
      let raf = 0;
      let clock = reduced ? 0 : last / 1000;
      function wake() {
        if (!raf && onScreen && !document.hidden) raf = requestAnimationFrame(frame);
      }
      const frame = (now: number) => {
        raf = 0;
        if (!onScreen || document.hidden) return;
        raf = requestAnimationFrame(frame);
        const dt = Math.min(0.1, (now - last) / 1000);
        last = now;
        // A new route: hand it to the globe, and draw this frame whatever else is true.
        let changed = false;
        if (planRef.current !== flying) {
          const was = flying;
          flying = planRef.current;
          globe.setStops(flying.stops);
          const moved = flying.stops[0]?.lat !== was.stops[0]?.lat || flying.stops[0]?.lon !== was.stops[0]?.lon;
          if (flying.fromHome && (moved || !was.fromHome)) homeSince = now;
          // Keep the legs already flown that are still on the route, and fly on from there.
          p = rebase(p, was, flying);
          flight = { from: p, to: Number.NaN, since: now, ms: 1 };
          if (cam) cam = { ...cam, drawn: Math.min(cam.drawn, sharedLegs(was, flying)) };
          changed = true;
        }
        // A new step (or the same step on a new route): fly from wherever the scene is now.
        const goal = stepProgress(stepRef.current, flying);
        if (goal !== flight.to) {
          const legsAway = Math.abs(goal - p) / ((BEATS.route[1] - BEATS.route[0]) / Math.max(1, flying.legs));
          flight = { from: p, to: goal, since: now, ms: reduced ? 1 : clamp(900 + legsAway * 650, 1400, 4200) };
        }
        p = lerp(flight.from, flight.to, easeInOutCubic(clamp((now - flight.since) / flight.ms)));

        const still = reduced || typing || now < quietUntil;
        if (!still) clock = now / 1000;
        const time = clock;
        if (!still) sway += dt * 0.25 * easeInOutCubic(range(p, ...BEATS.pull));
        const homeMix = !flying.fromHome ? 0 : reduced ? 1 : easeInOutCubic(clamp((now - homeSince) / 1800));
        const target = scene(p, time, wide, flying, SWAY * Math.sin(sway), homeMix);
        if (!cam || reduced) cam = target;
        else {
          const k = 1 - Math.exp(-dt * 5.5);
          const prev: Scene = cam;
          cam = {
            ...mixCam(prev, target, k),
            drawn: lerp(prev.drawn, target.drawn, k),
            lit: target.lit.map((v, i) => lerp(prev.lit[i] ?? 0, v, k)),
            dim: lerp(prev.dim, target.dim, k),
          };
        }
        // Nothing moved: with reduced motion or while held still the frame would be the same as the last, so skip it;
        // otherwise only the slow ambient motion is left, which needs half the frames.
        const same = !changed && p === drawnFrom.p && globe.revision === drawnFrom.revision && wide === drawnFrom.wide;
        const settled =
          Math.abs(lonDelta(cam.lon, target.lon)) < 0.05 && Math.abs(cam.lat - target.lat) < 0.05 && Math.abs(cam.radius - target.radius) < 0.001 && Math.abs(cam.drawn - target.drawn) < 0.001;
        const moving = !settled || homeMix < 1;
        if (same && (still ? !moving : settled && tick++ % 2)) return;
        drawnFrom = { p, revision: globe.revision, wide };
        globe.draw({ ...cam, ghost: 1, time });

        const dimA = Math.round(cam.dim * 100) / 100;
        if (shownDim !== dimA) box.style.setProperty("--globe-dim", String((shownDim = dimA)));
      };
      wake();
      return () => {
        cancelAnimationFrame(raf);
        wideQuery?.removeEventListener("change", onWide);
        document.removeEventListener("visibilitychange", wake);
        document.removeEventListener("focusin", onFocusIn);
        document.removeEventListener("focusout", onFocusOut);
        document.removeEventListener("pointerdown", onPress, true);
        sizes.disconnect();
        seen.disconnect();
        globe.dispose();
      };
    }

    const box = pin.current;
    if (!box) return;
    let stop: (() => void) | undefined;
    // A browser that can't say what is on screen starts it at once.
    if (typeof IntersectionObserver === "undefined") {
      stop = startGlobe();
      return () => stop?.();
    }
    let cancelIdle: (() => void) | undefined;
    const shown = new IntersectionObserver(([e]) => {
      if (!e?.isIntersecting || stop || cancelIdle) return;
      cancelIdle = whenIdle(() => {
        shown.disconnect();
        stop = startGlobe();
      });
    });
    shown.observe(box);
    return () => {
      shown.disconnect();
      cancelIdle?.();
      stop?.();
    };
  }, []);

  return { pin, back, land, front };
}

/** The sign-up answers, kept on this device as they are given, and read back when the page opens again. */
function useSignupDraft(): [SignupDraft, (patch: Partial<SignupDraft>) => void] {
  const [draft, setDraft] = useState<SignupDraft>(EMPTY_DRAFT);
  const changed = useRef(false);
  useEffect(() => {
    const kept = loadDraft();
    if (kept) setDraft(kept);
  }, []);
  useEffect(() => {
    if (changed.current) saveDraft(draft);
  }, [draft]);
  const update = (patch: Partial<SignupDraft>) => {
    changed.current = true;
    setDraft((d) => ({ ...d, ...patch }));
  };
  return [draft, update];
}


/** Whether the screen is driven by touch, where moving the cursor into a field would pull the keyboard over the globe. */
const touchScreen = () => window.matchMedia?.("(pointer: coarse)").matches ?? false;

/** The questions, one to a stop. The first asks where home is; the last makes the account. */
const QUESTIONS = [
  { title: "Where are you flying from?", deck: "" },
  { title: "Where does the group want to go?", deck: "Cities, whole countries, or both." },
  { title: "When are you going?", deck: "The route is fitted to these dates." },
  { title: "Who's coming?", deck: "The budget and bookings are worked out for this many." },
  { title: "Save your trip.", deck: "" },
] as const;
const NEXT = ["Next: where to", "Next: dates", "Next: who's coming", "Last: your account"];

/** The one thing to press, at the top of the page and again at its foot. It opens the first question. */
const START = "Draft our route";

/** The first screen: what Gadaboo does, what it costs, one button, and the app itself showing a sample trip. */
function Hero({ onStart, guests, product }: { onStart: () => void; guests?: boolean; product: ReactNode }) {
  return (
    <section className="flex flex-col bg-[#ffc71f] text-[#0a0a0a] lg:min-h-[calc(100svh-3.25rem)]" aria-label="Gadaboo">
      <div className="mx-auto w-full max-w-[96rem] px-4 pb-8 pt-6 sm:px-6 lg:pb-8 lg:pt-8">
        {/* One line right across the page on a wide screen; as big as the longest word allows on a phone. */}
        <h1 className="text-[clamp(3.25rem,17vw,7rem)] font-bold leading-[0.96] tracking-[-0.04em] lg:whitespace-nowrap lg:text-[min(calc((100vw-3rem)/11.05),8.4rem)]">
          Plan a group trip together
        </h1>
        <div className="mt-6 flex flex-col gap-6 lg:mt-5 lg:flex-row lg:items-center lg:justify-between lg:gap-12">
          <p className="max-w-md text-lg leading-snug lg:text-xl lg:leading-snug">Gadaboo drafts the route. Your group votes on what to do and splits the costs.</p>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-3 lg:shrink-0 lg:flex-row-reverse">
            <button
              type="button"
              onClick={onStart}
              className="h-14 rounded-lg bg-[#0a0a0a] px-7 text-lg font-semibold text-white transition-[background-color,transform] duration-150 hover:bg-[#2a2a2a] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0a0a0a] active:scale-[0.98]"
              data-testid="welcome-start"
            >
              {START}
            </button>
            <p className="text-base leading-snug lg:text-right" data-testid="welcome-price">
              <b className="font-semibold">Free for the whole group</b>
              <br />
              {guests ? "Four questions, no account needed" : guests === false ? "Four questions, then an account" : "Four questions, then your trip"}
            </p>
          </div>
        </div>
      </div>
      {product ? <div className="lg:flex lg:min-h-[26rem] lg:flex-1">{product}</div> : null}
    </section>
  );
}

/**
 * The welcome page for someone signed out. It opens on a plain pitch with one button; the button starts a sign-up in
 * five questions, asked over a globe in a starfield. The first asks where they are based, and the globe
 * comes round to that city. The route it flies is the group's own: each place picked is flown to, the camera riding the
 * plane, then the flight home while the dates are asked. At the end the camera pulls back to show the whole trip, and
 * the last step makes the account (the card passed
 * in as `children`). The answers wait on this device; once they are in, Gadaboo makes the first trip from them and
 * starts planning it (or, with too little to plan from, the new-trip form opens with them filled in).
 *
 * Where the server takes guests (`guests`), the last step starts the trip at once and an account is the second choice;
 * `finish` is that way in. A link to #sign-in (the menu's, where there is no sign-in service to open) goes straight to
 * the account, and one to #start (a city's page) to the first question.
 */
export function Welcome({
  children,
  guest,
  guests,
  finish,
  onRead,
}: {
  children: ReactNode;
  /** A way in without an account, offered under the first question. */
  guest?: ReactNode;
  /** Whether this server takes guests; undefined until it has said. */
  guests?: boolean;
  /** Starts the trip as a guest, at the last step. */
  finish?: ReactNode;
  /** Reads a described trip, where Gadaboo can do that before there is an account (POST /seed for guests). */
  onRead?: (text: string) => void;
}) {
  usePageTitle("Plan a group trip together");
  const content = useHomeContent();
  /** Goes up when the draft was changed outside the questions, so they open on the new one. */
  const [draftRound, setDraftRound] = useState(0);
  /** The question being asked, or null on the opening pitch. */
  const [step, setStep] = useState<number | null>(null);
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const open = () => {
      const { hash } = window.location;
      if (hash !== "#sign-in" && hash !== "#start") return;
      // Dropped from the address, so pressing the same link again still counts.
      window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
      setStep(hash === "#start" ? 0 : SIGNUP_STEPS - 1);
    };
    open();
    window.addEventListener("hashchange", open);
    return () => window.removeEventListener("hashchange", open);
  }, []);
  // Starting from the foot of the page: bring the question into view.
  const start = (at = 0) => {
    setDraftRound((n) => n + 1);
    setStep(at);
    const y = top.current?.getBoundingClientRect().top ?? 0;
    if (y < 0) window.scrollBy({ top: y, behavior: "auto" });
  };
  return (
    <main>
      <div ref={top}>
        {step === null ? (
          <Hero onStart={() => start()} guests={guests} product={content?.product} />
        ) : (
          <Questions key={draftRound} step={step} onStep={(to) => setStep(to < 0 ? null : Math.min(SIGNUP_STEPS - 1, to))} guest={guest} finish={guests ? finish : undefined}>
            {children}
          </Questions>
        )}
      </div>

      <DescribeTrip onRead={onRead} onStart={() => start()} />
      <TryIt startLabel={START} onStart={() => start()} onPlan={() => start(SIGNUP_STEPS - 1)} />
      {content?.route}
      {content?.faq}
      <PublicFooter />
    </main>
  );
}

/** The sign-up questions over the globe. Stepping back from the first (`onStep(-1)`) returns to the pitch. */
function Questions({ step, onStep, guest, finish, children }: { step: number; onStep: (to: number) => void; guest?: ReactNode; finish?: ReactNode; children: ReactNode }) {
  const [draft, update] = useSignupDraft();
  const home = draft.home;
  const homeStop = useMemo<GlobeStop | null>(
    () => (home ? { code: home.airport.code, name: home.city.name, lat: home.city.lat, lon: home.city.lon } : null),
    [home],
  );
  // A country needs the city list to be put on the globe; a city brings its own place.
  const book = useAirportBook(draft.places.some((p) => p.kind === "country"));
  const plan = useMemo(() => flightPlan(homeStop, placeStops(draft.places, book?.cities ?? null, homeStop)), [homeStop, draft.places, book]);
  const shape = draftShape(draft);
  // The places "One stop" set aside, put back if they switch to "Multi-city" again without picking another.
  const aside = useRef<HomePlace[]>([]);
  const pickShape = (next: SignupShape) => {
    if (next === "stay") {
      if (draft.places.length > 1) aside.current = draft.places;
      update({ shape: next, places: draft.places.slice(0, 1) });
    } else {
      const kept = aside.current.length && aside.current[0] === draft.places[0] ? aside.current : draft.places;
      aside.current = [];
      update({ shape: next, places: kept });
    }
  };
  const g = useGlobeStage(plan, step);
  const panel = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLElement>(null);
  // A new question takes the cursor, except on a touch screen, where the keyboard would cover the flight.
  useEffect(() => {
    // On a phone the last question can leave the page scrolled down; bring the top of the globe back into view.
    const top = stage.current?.getBoundingClientRect().top ?? 0;
    if (top < 0) window.scrollBy({ top, behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    if (touchScreen()) panel.current?.focus({ preventScroll: true });
    else (panel.current?.querySelector<HTMLElement>("input") ?? panel.current?.querySelector<HTMLElement>("button:not([data-back])"))?.focus({ preventScroll: true });
  }, [step]);
  const summary = draftSummary(draft, shortDate);
  const q = QUESTIONS[step]!;
  const back = (
    <button type="button" data-back className="text-sm text-[#d4d4d4] underline underline-offset-4 hover:text-white" onClick={() => onStep(step - 1)}>
      Back
    </button>
  );
  return (
    <section ref={stage} className="night relative isolate flex min-h-[calc(100svh-3.25rem)] flex-col !bg-black text-[#a3a3a3]" aria-label="Start your trip">
      <p className="sr-only">
        {plan.legs
          ? `A globe draws your route: ${plan.stops.map((s) => s.name).join(", ")}.`
          : "A globe, which draws your route as you pick places."}
      </p>
      {/* The globe: decorative, behind the questions. */}
      <div ref={g.pin} className="absolute inset-0 -z-10 overflow-hidden bg-black" aria-hidden>
        <div className="globe-in absolute inset-0 opacity-[var(--globe-dim,1)]">
          <canvas ref={g.back} className="absolute inset-0 h-full w-full" />
          <canvas ref={g.land} className="absolute inset-0 h-full w-full" />
          <canvas ref={g.front} className="absolute inset-0 h-full w-full" />
        </div>
        {/* Shade behind the questions, so they read over any part of the globe. */}
        <div className="absolute inset-0 bg-[linear-gradient(to_top,rgb(0_0_0/0.92)_0%,rgb(0_0_0/0.6)_45%,transparent_75%)] lg:bg-[linear-gradient(to_right,rgb(0_0_0/0.9)_0%,rgb(0_0_0/0.55)_38%,transparent_62%)]" />
      </div>

      <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-end px-4 pb-10 pt-[34svh] sm:px-6 lg:justify-center lg:pt-10">
        <div ref={panel} key={step} tabIndex={-1} data-step-panel className="rise w-full max-w-md outline-none" aria-live="polite" data-testid={`signup-step-${step + 1}`}>
          {step < SIGNUP_STEPS - 1 ? (
            <form
              aria-labelledby="signup-question"
              data-testid={step === 0 ? "welcome-sign-up" : undefined}
              onSubmit={(e) => {
                e.preventDefault();
                onStep(step + 1);
              }}
            >
              <h1 id="signup-question" className="text-5xl leading-[0.96] text-white sm:text-6xl">
                {q.title}
              </h1>
              {q.deck ? <p className="mt-3 text-base text-[#d4d4d4]">{step === 1 && draft.shape === "stay" ? "One city, or a country to pick it from." : q.deck}</p> : null}
              <div className="mt-6">
                {step === 0 ? <AirportField id="signup-home" value={home} onChange={(h) => update({ home: h })} /> : null}
                {step === 1 ? (
                  <div className="space-y-5">
                    <ShapeToggle value={shape} onChange={pickShape} />
                    <PlacesField id="signup-places" value={draft.places} single={draft.shape === "stay"} onChange={(places) => update({ places })} />
                  </div>
                ) : null}
                {step === 2 ? <WhenFields id="signup-when" startDate={draft.startDate} latestReturn={draft.latestReturn} onChange={update} /> : null}
                {step === 3 ? <GroupField id="signup-group" value={draft.travellers} onChange={(travellers) => update({ travellers })} /> : null}
              </div>
              <div className="mt-7 flex items-center gap-5">
                <Button type="submit" variant="primary" className="h-12 px-6 !text-base">
                  {finish && step === SIGNUP_STEPS - 2 ? "Last: your trip" : NEXT[step]}
                </Button>
                {back}
              </div>
              {step === 0 && guest ? (
                <div className="mt-6 max-w-[16rem]" data-testid="welcome-guest">
                  {guest}
                </div>
              ) : null}
            </form>
          ) : (
            <div>
              <h1 className="text-5xl leading-[0.96] text-white sm:text-6xl">{finish ? "Ready to go." : q.title}</h1>
              <p className="mt-3 text-base text-[#d4d4d4]">
                {finish
                  ? canAutoPlan(draft, localToday())
                    ? "Gadaboo drafts the route from this, and you can change all of it:"
                    : "Start your trip now and fill in the rest as you go."
                  : canAutoPlan(draft, localToday())
                  ? "Create a free account and Gadaboo starts drafting the route:"
                  : summary.length
                    ? "Create a free account and your first trip opens with this filled in:"
                    : "Create a free account to start your first trip."}
              </p>
              {summary.length ? (
                <p className="mt-3 text-base font-semibold text-white" data-testid="signup-summary">
                  {summary.join(" · ")}
                </p>
              ) : null}
              {finish ? <div className="mt-6">{finish}</div> : null}
              <div id="sign-in" className="mt-6" data-testid="welcome-sign-in">
                {children}
              </div>
              <div className="mt-5">{back}</div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
