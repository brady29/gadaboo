import { daysBetween } from "./dates";
import { tzOffsetMinutes } from "./itinerary";

/** Sunrise and sunset in local minutes after midnight. Where the sun never sets it is 0 to 1440; where it never rises, null. */
export interface SunTimes {
  rise: number;
  set: number;
}

/**
 * When the sun rises and sets at a place on a date, good to a couple of minutes away from the poles (NOAA's short
 * equations). Null in a polar night, or when the time zone isn't known.
 */
export function sunTimes(lat: number, lon: number, date: string, tz: string | null | undefined): SunTimes | null {
  const offset = tz ? tzOffsetMinutes(tz, date) : null;
  if (offset == null) return null;
  const rad = Math.PI / 180;
  const g = ((2 * Math.PI) / 365) * daysBetween(`${date.slice(0, 4)}-01-01`, date);
  const eqTime = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const decl =
    0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const cosHour = Math.cos(90.833 * rad) / (Math.cos(lat * rad) * Math.cos(decl)) - Math.tan(lat * rad) * Math.tan(decl);
  if (cosHour > 1) return null;
  if (cosHour < -1) return { rise: 0, set: 1440 };
  const half = (Math.acos(cosHour) / rad) * 4;
  const noon = 720 - 4 * lon - eqTime + offset;
  return { rise: Math.round(noon - half), set: Math.round(noon + half) };
}
