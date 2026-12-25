/** "Good to know": what seed/country-facts.json holds about each country. Null or empty means there is no source. */
export interface CountryFacts {
  /** ISO 4217. */
  currency: string | null;
  drives: "left" | "right" | null;
  /** Plug types by letter. */
  plugs: string[];
  volts: number | null;
  hertz: number | null;
  /** Numbers the phone networks put through as emergency calls. Which service answers isn't in the data. */
  emergency: string[];
}

export interface CountryFactsFile {
  checkedOn: string;
  sources: { covers: string; name: string; licence: string; url: string }[];
  countries: Record<string, CountryFacts>;
}

/** How far a time zone is from UTC at an instant, in minutes; null for a zone this runtime doesn't know. */
export function zoneOffset(tz: string, at: Date): number | null {
  try {
    const parts = Object.fromEntries(
      new Intl.DateTimeFormat("en-CA", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(at).map((p) => [p.type, Number(p.value)]),
    ) as Record<string, number>;
    const local = Date.UTC(parts.year!, parts.month! - 1, parts.day!, parts.hour!, parts.minute!);
    return Math.round((local - Math.floor(at.getTime() / 60_000) * 60_000) / 60_000);
  } catch {
    return null;
  }
}

/** How far ahead of home a place is on a date, in minutes (summer time counted); null when either zone is unknown. */
export function hoursFromHome(home: string | null | undefined, there: string | null | undefined, date: string): number | null {
  if (!home || !there) return null;
  const noon = new Date(`${date}T12:00:00Z`);
  const a = zoneOffset(home, noon);
  const b = zoneOffset(there, noon);
  return a === null || b === null ? null : b - a;
}

/** "13 hours ahead of home", "5 hours 30 minutes behind home", "Same time as home". */
export function timeDifferenceText(minutes: number): string {
  if (minutes === 0) return "Same time as home";
  const n = Math.abs(minutes);
  const h = Math.floor(n / 60);
  const m = n % 60;
  const words = [h ? `${h} hour${h === 1 ? "" : "s"}` : "", m ? `${m} minutes` : ""].filter(Boolean).join(" ");
  return `${words} ${minutes > 0 ? "ahead of" : "behind"} home`;
}
