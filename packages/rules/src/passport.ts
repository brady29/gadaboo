import type { EntryKind, VisaRule } from "./types";

/**
 * Entry rules for passports other than the hand-checked Canadian ones, read from an open dataset (seed/passports.json).
 * They are less certain than the rules in seed/countries.json and the app says so: `source: "dataset"` marks them.
 */

/** seed/passports.json as it is stored: one comma-separated row of codes per passport, in the order of `destinations`. */
export interface PassportFile {
  name: string;
  licence: string;
  url: string;
  /** The day the dataset was last updated, by its own account. */
  updatedOn: string;
  destinations: string;
  passports: Record<string, string>;
}

export interface PassportTable {
  name: string;
  url: string;
  updatedOn: string;
  /** Passport countries in the dataset (ISO codes). */
  passports: string[];
  /** The code for a passport at a destination; null when the dataset doesn't have the pair. */
  code(passport: string, destination: string): string | null;
}

export function passportTable(file: PassportFile): PassportTable {
  const index = new Map(file.destinations.split(",").map((iso, i) => [iso, i]));
  const rows = new Map<string, string[]>();
  return {
    name: file.name,
    url: file.url,
    updatedOn: file.updatedOn,
    passports: Object.keys(file.passports),
    code(passport, destination) {
      const at = index.get(destination);
      const row = file.passports[passport];
      if (at === undefined || row === undefined) return null;
      if (!rows.has(passport)) rows.set(passport, row.split(","));
      return rows.get(passport)![at] || null;
    },
  };
}

/** The countries whose days count together, 90 in any 180, for visitors from outside (Schengen area, 2025 on). */
const SCHENGEN = new Set("AT BE BG HR CZ DK EE FI FR DE GR HU IS IT LV LI LT LU MT NL NO PL PT RO SK SI ES SE CH".split(" "));

/** Where to check, by passport: that country's own travel advice, else IATA's (what airlines check at the desk). */
const ADVICE: Record<string, string> = {
  US: "https://travel.state.gov/",
  GB: "https://www.gov.uk/foreign-travel-advice",
  AU: "https://www.smartraveller.gov.au/",
  NZ: "https://www.safetravel.govt.nz/",
  CA: "https://travel.gc.ca/travelling/advisories",
};
const IATA = "https://www.iata.org/en/travel-centre/";

const KINDS: Record<string, EntryKind> = { f: "visa-free", "-": "visa-free", a: "visa-on-arrival", t: "eta", e: "e-visa", v: "visa-required", n: "no-admission" };

/** What the dataset says one passport needs at one destination; null when it says nothing. */
export function datasetRule(table: PassportTable, passport: string, destination: string): VisaRule | null {
  const code = table.code(passport, destination);
  if (!code) return null;
  const days = /^\d+$/.test(code) ? Number(code) : null;
  const own = passport === destination;
  const schengen = SCHENGEN.has(destination) && !SCHENGEN.has(passport);
  return {
    visaFreeDays: days ?? 0,
    ...(days === null ? { daysUnknown: true } : {}),
    kind: days === null ? (KINDS[code] ?? "visa-required") : "visa-free",
    passport,
    source: "dataset",
    ...(own ? { note: "This is your own passport's country." } : {}),
    sourceUrl: ADVICE[passport] ?? IATA,
    checkedOn: table.updatedOn,
    // A stay counted over a rolling window only means something when the number of days is known.
    ...(schengen ? { zone: "schengen", zoneName: "Schengen area", ...(days === null ? {} : { windowDays: 180 }) } : {}),
  };
}

/** Easier first. */
const EASE: Record<EntryKind, number> = { "visa-free": 0, eta: 1, "visa-on-arrival": 2, "e-visa": 3, "visa-required": 4, "no-admission": 5 };

/** The rule that is easier to travel on: less to arrange, then more days, then the one checked by hand. */
function easier(a: VisaRule, b: VisaRule): VisaRule {
  const ease = EASE[a.kind ?? "visa-free"] - EASE[b.kind ?? "visa-free"];
  if (ease) return ease < 0 ? a : b;
  const days = (r: VisaRule) => (r.daysUnknown ? 0 : r.visaFreeDays);
  if (days(a) !== days(b)) return days(a) > days(b) ? a : b;
  return b.source === undefined && a.source === "dataset" ? b : a;
}

/**
 * The rule to show someone at a destination, for the passports they hold. The hand-checked rule is used for its own
 * passport only (Canadian today), the dataset for any other. Someone who has set no passport gets the hand-checked
 * rule as it is, which says whose passport it is for.
 */
export function ruleForPassports(checked: VisaRule | null | undefined, destination: string, passports: readonly string[], table: PassportTable): VisaRule | null {
  if (!passports.length) return checked ?? null;
  const rules = passports.flatMap((p) => {
    const rule = checked && (checked.passport ?? "CA") === p ? checked : datasetRule(table, p, destination);
    return rule ? [rule] : [];
  });
  return rules.length ? rules.reduce(easier) : null;
}
