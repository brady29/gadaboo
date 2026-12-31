import { walkingMinutes } from "./nearby";
import { distanceKm } from "./travel";

/** Getting from one place to the next within a city. */
export interface Hop {
  mode: "walk" | "ride";
  minutes: number;
  km: number;
}

export interface Pinned {
  lat?: number | null;
  lon?: number | null;
}

/** Further than this in a straight line and a ride is assumed (about half an hour on foot). */
export const WALK_MAX_KM = 1.9;
/** Door to door by transit or taxi: a wait, then city streets. */
const RIDE_WAIT_MIN = 10;
const RIDE_KMH = 25;
const RIDE_DETOUR = 1.3;

/** Roughly how long the next place takes to reach; null when either has no pin. */
export function hopBetween(a: Pinned | null | undefined, b: Pinned | null | undefined): Hop | null {
  if (a?.lat == null || a.lon == null || b?.lat == null || b.lon == null) return null;
  const km = distanceKm({ lat: a.lat, lon: a.lon }, { lat: b.lat, lon: b.lon });
  if (km <= WALK_MAX_KM) return { mode: "walk", minutes: walkingMinutes(km), km };
  // Once out of town the roads are faster.
  const kmh = km > 30 ? 55 : RIDE_KMH;
  return { mode: "ride", minutes: Math.ceil((RIDE_WAIT_MIN + (km * RIDE_DETOUR * 60) / kmh) / 5) * 5, km };
}

/** "About 12 min on foot", "About 25 min by transit or taxi". */
export const hopLabel = (hop: Hop) => `About ${hop.minutes} min ${hop.mode === "walk" ? "on foot" : "by transit or taxi"}`;
