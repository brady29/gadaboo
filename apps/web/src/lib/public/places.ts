import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { DEFAULT_BUDGET_STYLE, dailyEstimateCad, entryKindLabel, longDate, priceLevel, type BudgetStyle, type EntryKind } from "@gadaboo/rules";
import { kmBetween } from "../home-airports";
import { slugify } from "./slug";
import type { DemoCity, DemoPick } from "../city-demo";

/*
 * The public city pages (/places) and the homepage demo's cities, from the repository's seed files: the picks for
 * each city, its areas, airports, links to other cities and country. Read while the site is built, from ../../seed
 * next to this app; every page and file made from it is static, so a deployed server never looks for the folder.
 */

const SEED = path.join(/* turbopackIgnore: true */ process.cwd(), "../../seed");
const readSeed = <T,>(file: string): T => JSON.parse(readFileSync(path.join(/* turbopackIgnore: true */ SEED, file), "utf8")) as T;

/** Made once per process, the first time it is asked for. */
function once<T>(make: () => T): () => T {
  let made: { value: T } | null = null;
  return () => (made ??= { value: make() }).value;
}

export interface SeedPick {
  id: string;
  title: string;
  nameLocal?: string;
  category: string;
  summary: string;
  durationMin: number;
  bestTime: "morning" | "afternoon" | "evening" | "night" | "any";
  indoor: boolean;
  priceLevel: "free" | "$" | "$$" | "$$$";
  goodFor: string[];
  costCad?: number;
  mapsQuery: string;
  lat: number;
  lon: number;
  dayTrip?: boolean;
  verified?: { source: string } | null;
}

export interface VisaRule {
  visaFreeDays?: number | null;
  kind: EntryKind;
  passport: string;
  note: string;
  arrivalForm?: string | null;
  entriesUntil?: string | null;
  untilNote?: string | null;
  sourceUrl?: string | null;
  checkedOn?: string | null;
}

export interface SeedCountry {
  iso: string;
  name: string;
  visaRule?: VisaRule | null;
}

interface CityRow {
  code: string;
  name: string;
  country: string;
  lat: number;
  lon: number;
}

export interface PlaceArea {
  id: string;
  name: string;
  vibes: string[];
  note?: string;
}

export interface PlaceLink {
  code: string;
  slug: string;
  name: string;
  country: string;
  mode: string;
  minutes: number;
  costCad: number | null;
  asOf: string;
}

export interface Place {
  code: string;
  slug: string;
  name: string;
  countryIso: string;
  countryName: string;
  lat: number;
  lon: number;
  writtenOn: string;
  picks: SeedPick[];
}

/** One address per city: its name, with the country added where two cities share it, and the code if that isn't enough. */
export function uniqueSlugs(cities: readonly { code: string; name: string; countryName: string }[]): Map<string, string> {
  const shared = (key: (c: (typeof cities)[number]) => string) => {
    const seen = new Map<string, number>();
    for (const c of cities) seen.set(key(c), (seen.get(key(c)) ?? 0) + 1);
    return (c: (typeof cities)[number]) => (seen.get(key(c)) ?? 0) > 1;
  };
  const byName = (c: (typeof cities)[number]) => slugify(c.name);
  const byCountry = (c: (typeof cities)[number]) => slugify(`${c.name} ${c.countryName}`);
  const nameShared = shared(byName);
  const countryShared = shared(byCountry);
  return new Map(cities.map((c) => [c.code, !nameShared(c) ? byName(c) : !countryShared(c) ? byCountry(c) : `${byCountry(c)}-${c.code.toLowerCase()}`]));
}

export const seedCountries = once(() => new Map(readSeed<SeedCountry[]>("countries.json").map((c) => [c.iso, c])));

const countryNames = once(() => {
  const names = new Map(readSeed<{ countries: { iso: string; name: string }[] }>("world/countries.json").countries.map((c) => [c.iso, c.name]));
  for (const c of seedCountries().values()) names.set(c.iso, c.name);
  return names;
});

const cityRows = once(() => {
  const rows = new Map(readSeed<{ cities: CityRow[] }>("world/cities.json").cities.map((c) => [c.code, c]));
  for (const c of readSeed<CityRow[]>("cities.json")) rows.set(c.code, c);
  return rows;
});

/** A city's row from the seed lists, whether or not it has picks. */
export function seedCity(code: string): (CityRow & { countryName: string }) | null {
  const c = cityRows().get(code);
  return c ? { ...c, countryName: countryNames().get(c.country) ?? c.country } : null;
}

/** Every city with picks, by name. */
export const allPlaces = once((): Place[] => {
  const found = readdirSync(path.join(/* turbopackIgnore: true */ SEED, "picks"))
    .filter((f) => f.endsWith(".json"))
    .flatMap((f) => {
      const file = readSeed<{ city: string; writtenOn: string; picks: SeedPick[] }>(`picks/${f}`);
      const city = seedCity(file.city);
      return city && file.picks.length ? [{ city, file }] : [];
    });
  const slugs = uniqueSlugs(found.map(({ city }) => city));
  return found
    .map(({ city, file }) => ({
      code: city.code,
      slug: slugs.get(city.code)!,
      name: city.name,
      countryIso: city.country,
      countryName: city.countryName,
      lat: city.lat,
      lon: city.lon,
      writtenOn: file.writtenOn,
      picks: file.picks,
    }))
    .sort((a, b) => a.name.localeCompare(b.name, "en"));
});

const bySlug = once(() => new Map(allPlaces().map((p) => [p.slug, p])));
const byCode = once(() => new Map(allPlaces().map((p) => [p.code, p])));
export const placeBySlug = (slug: string) => bySlug().get(slug) ?? null;
export const placeByCode = (code: string) => byCode().get(code) ?? null;

/** Countries with their cities, both by name. */
export function placesByCountry(): { iso: string; name: string; places: Place[] }[] {
  const groups = new Map<string, { iso: string; name: string; places: Place[] }>();
  for (const p of allPlaces()) {
    const g = groups.get(p.countryIso) ?? { iso: p.countryIso, name: p.countryName, places: [] };
    g.places.push(p);
    groups.set(p.countryIso, g);
  }
  return [...groups.values()].sort((a, b) => a.name.localeCompare(b.name, "en"));
}

// --- ideas by category --------------------------------------------------------------------------------------

/** The seed's categories in the headings a reader looks for, in the order a page shows them. */
export const PICK_GROUPS: readonly { title: string; categories: readonly string[] }[] = [
  { title: "Landmarks and history", categories: ["historic_site", "landmark", "monument", "castle_palace", "temple_shrine", "place_of_worship"] },
  { title: "Museums and galleries", categories: ["museum", "gallery", "cultural_centre", "science_tech"] },
  { title: "Food, markets and cafes", categories: ["market", "street_food", "restaurant", "cafe", "dessert_bakery"] },
  { title: "Outdoors and views", categories: ["park_garden", "viewpoint", "nature_spot", "hike", "beach"] },
  { title: "Evenings out", categories: ["bar", "nightlife", "performance", "cinema"] },
  { title: "Things to do", categories: ["tour", "sport_activity", "sports_venue", "theme_park", "aquarium_zoo", "onsen_spa", "arcade_gaming"] },
  { title: "Shopping", categories: ["shopping", "electronics"] },
];

export function picksByGroup(picks: readonly SeedPick[]): { title: string; picks: SeedPick[] }[] {
  const known = new Set(PICK_GROUPS.flatMap((g) => g.categories));
  const groups = PICK_GROUPS.map((g) => ({ title: g.title, picks: picks.filter((p) => g.categories.includes(p.category)) }));
  const rest = picks.filter((p) => !known.has(p.category));
  return [...groups, { title: "More ideas", picks: rest }].filter((g) => g.picks.length);
}

// --- areas, costs, getting there ----------------------------------------------------------------------------

const areasByCity = once(() => {
  const out = new Map<string, PlaceArea[]>();
  for (const { city, ...a } of readSeed<{ areas: (PlaceArea & { city: string })[] }>("areas.json").areas) out.set(city, [...(out.get(city) ?? []), a]);
  // Cities added with the picks keep their areas in the picks file.
  for (const p of allPlaces()) {
    if (out.has(p.code)) continue;
    const own = readSeed<{ areas?: PlaceArea[] }>(`picks/${p.code}.json`).areas;
    if (own?.length) out.set(p.code, own);
  }
  return out;
});
export const areasOf = (code: string) => areasByCity().get(code) ?? [];

export interface DayCost {
  label: string;
  stay: number;
  food: number;
  activities: number;
  local: number;
  total: number;
}

const STYLES: readonly { label: string; style: BudgetStyle }[] = [
  { label: "Keeping it cheap", style: { stay: 1, food: 1, activities: 1, flight: 1 } },
  { label: "In the middle", style: DEFAULT_BUDGET_STYLE },
  { label: "Treating yourselves", style: { stay: 4, food: 4, activities: 4, flight: 1 } },
];

/** One person's day in a city at three comfort styles, CAD to the nearest five dollars: the app's own estimate. */
export function dayCosts(place: Pick<Place, "countryIso" | "code">): { rows: DayCost[]; assumed: boolean } {
  const near5 = (n: number) => Math.round(n / 5) * 5;
  return {
    rows: STYLES.map(({ label, style }) => {
      const day = dailyEstimateCad(place.countryIso, style, place.code);
      return { label, stay: near5(day.stay), food: near5(day.food), activities: near5(day.activities), local: near5(day.local), total: near5(day.stay + day.food + day.activities + day.local) };
    }),
    assumed: priceLevel(place.countryIso).assumed,
  };
}

const airports = once(() => {
  const out = new Map<string, { code: string; name: string; large: boolean }[]>();
  for (const a of readSeed<{ airports: { code: string; name: string; cityCode: string; large: boolean }[] }>("world/airports.json").airports) {
    out.set(a.cityCode, [...(out.get(a.cityCode) ?? []), { code: a.code, name: a.name, large: a.large }]);
  }
  return out;
});
/** The city's own airports, large ones first. */
export const airportsOf = (code: string) => [...(airports().get(code) ?? [])].sort((a, b) => Number(b.large) - Number(a.large)).slice(0, 4);

const links = once(() => readSeed<{ links: { from: string; to: string; mode: string; minutes: number; costCad?: number | null; asOf: string; bothWays?: boolean }[] }>("links.json").links);

/** Known ways into a city from other cities with a page, quickest first. */
export function linksTo(code: string): PlaceLink[] {
  const best = new Map<string, PlaceLink>();
  for (const l of links()) {
    const other = l.to === code ? l.from : l.bothWays && l.from === code ? l.to : null;
    const place = other ? placeByCode(other) : null;
    if (!place) continue;
    const row = { code: place.code, slug: place.slug, name: place.name, country: place.countryName, mode: l.mode, minutes: l.minutes, costCad: l.costCad ?? null, asOf: l.asOf };
    const key = `${place.code} ${l.mode}`;
    if (!best.has(key) || best.get(key)!.minutes > row.minutes) best.set(key, row);
  }
  return [...best.values()].sort((a, b) => a.minutes - b.minutes).slice(0, 8);
}

/** The nearest other cities with a page, by straight line. */
export function nearbyPlaces(place: Place, count = 6): { place: Place; km: number }[] {
  return allPlaces()
    .filter((p) => p.code !== place.code)
    .map((p) => ({ place: p, km: Math.round(kmBetween(place, p)) }))
    .sort((a, b) => a.km - b.km)
    .slice(0, count);
}

export const MODE_LABEL: Record<string, string> = { flight: "Flight", hsr: "High-speed train", train: "Train", road: "By road", boat: "Boat", maglev: "Maglev", bus: "Bus", car: "Car" };

// --- entry rules --------------------------------------------------------------------------------------------

export interface EntryFacts {
  iso: string;
  country: string;
  label: string;
  days: number | null;
  note: string;
  arrivalForm: string | null;
  sourceUrl: string;
  checkedOn: string;
}

/** The checked entry rule for Canadian passports, or null when this country has none with a source and a date. */
export function entryFacts(iso: string): EntryFacts | null {
  const c = seedCountries().get(iso);
  const v = c?.visaRule;
  if (!c || !v?.sourceUrl || !v.checkedOn || v.passport !== "CA") return null;
  return { iso, country: c.name, label: entryKindLabel(v.kind), days: v.visaFreeDays ?? null, note: [v.note, v.entriesUntil ? `This rule covers entries until ${longDate(v.entriesUntil)}.` : "", v.untilNote ?? ""].filter(Boolean).join(" "), arrivalForm: v.arrivalForm ?? null, sourceUrl: v.sourceUrl, checkedOn: v.checkedOn };
}

// --- the words shared by the page, its metadata and its Markdown ----------------------------------------------

export const placePath = (slug: string) => `/places/${slug}`;

export const placeTitle = (p: Place) => `${p.name} group trip ideas`;

export function placeDescription(p: Place): string {
  const names = p.picks.slice(0, 3).map((x) => x.title);
  return `${p.picks.length} ideas for a group trip to ${p.name}, ${p.countryName}: ${names.join(", ")} and more, with where to stay and a rough daily cost.`;
}

export const durationLabel = (min: number) => (min < 60 ? `${min} min` : `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ""}`);

export const PRICE_WORDS: Record<SeedPick["priceLevel"], string> = { free: "Free", $: "$", $$: "$$", $$$: "$$$" };

export function pickFacts(p: SeedPick): string {
  return [p.dayTrip ? "Day trip" : `About ${durationLabel(p.durationMin)}`, p.bestTime === "any" ? null : `best in the ${p.bestTime === "night" ? "late evening" : p.bestTime}`, PRICE_WORDS[p.priceLevel]].filter(Boolean).join(" · ");
}

// --- the homepage demo --------------------------------------------------------------------------------------

export const demoCities = (): DemoCity[] => allPlaces().map((p) => ({ code: p.code, name: p.name, country: p.countryName, iso: p.countryIso, slug: p.slug, lat: p.lat, lon: p.lon }));

export const demoPicks = (p: Place): DemoPick[] =>
  p.picks.map((x) => ({
    id: x.id,
    title: x.title,
    summary: x.summary,
    category: x.category,
    durationMin: x.durationMin,
    bestTime: x.bestTime,
    priceLevel: x.priceLevel,
    lat: x.lat,
    lon: x.lon,
    ...(x.dayTrip ? { dayTrip: true } : {}),
  }));

// --- the page as Markdown -----------------------------------------------------------------------------------

export const PICKS_LABEL = "Picked and written by AI for Gadaboo's starter list; check details before you go.";
export const COST_NOTE = "Canadian dollars per person per day, a stay being one person's share of a room for two. Rough figures from Gadaboo's own model and World Bank price levels, not quotes.";

export const placeCredits = [
  "Ideas and their descriptions: Gadaboo's starter list (MIT), with map pins checked against [Overture Maps places](https://overturemaps.org/) (CDLA-Permissive-2.0) where the place was found.",
  "Cities: [GeoNames](https://www.geonames.org/) (CC BY 4.0). Airports: [OurAirports](https://ourairports.com/data/) (public domain). Price levels: [World Bank Open Data](https://data.worldbank.org/) (CC BY 4.0).",
];

export function placeMarkdown(p: Place): string {
  const areas = areasOf(p.code);
  const { rows, assumed } = dayCosts(p);
  const entry = entryFacts(p.countryIso);
  const ways = linksTo(p.code);
  const ports = airportsOf(p.code);
  return [
    `# ${p.name}, ${p.countryName}: ideas for a group trip`,
    placeDescription(p),
    `*${PICKS_LABEL} Written ${longDate(p.writtenOn)}.*`,
    ...picksByGroup(p.picks).map((g) => `## ${g.title}\n\n${g.picks.map((x) => `- **${x.title}**: ${x.summary} (${pickFacts(x)})`).join("\n")}`),
    ...(areas.length ? [`## Where to stay\n\nSuggestions for the group to vote on.\n\n${areas.map((a) => `- **${a.name}**: ${a.vibes.join(", ")}${a.note ? `. ${a.note}` : ""}`).join("\n")}`] : []),
    `## What a day costs\n\n${COST_NOTE}${assumed ? " This country's price level is a guess." : ""}\n\n| Style | Stay | Food | Activities | Around town | Total |\n|---|---|---|---|---|---|\n${rows.map((r) => `| ${r.label} | $${r.stay} | $${r.food} | $${r.activities} | $${r.local} | $${r.total} |`).join("\n")}`,
    `## Getting there\n\n${[
      ...(ports.length ? [`- Airports: ${ports.map((a) => `${a.name} (${a.code})`).join(", ")}`] : ["- No airport of its own in our list: look at the nearest big city."]),
      ...ways.map((w) => `- [${w.name}](${placePath(w.slug)}): ${(MODE_LABEL[w.mode] ?? w.mode).toLowerCase()}, about ${durationLabel(w.minutes)} (estimate from ${longDate(w.asOf)}, check before booking)`),
    ].join("\n")}`,
    ...(entry ? [`## Entry for Canadian passports\n\n${entry.label}. ${entry.note}${entry.arrivalForm ? ` Arrival form: ${entry.arrivalForm}` : ""} [Government of Canada page](${entry.sourceUrl}), checked ${longDate(entry.checkedOn)}. Rules change and differ by passport, so check yours.`] : []),
    `## Nearby\n\n${nearbyPlaces(p).map((n) => `- [${n.place.name}](${placePath(n.place.slug)}), ${n.km} km in a straight line`).join("\n")}`,
    `## Sources\n\n${placeCredits.map((c) => `- ${c}`).join("\n")}`,
  ].join("\n\n");
}

export const PLACES_TITLE = "Places for a group trip";
export const placesDescription = () => `Ideas, neighbourhoods and rough daily costs for ${allPlaces().length} cities in ${placesByCountry().length} countries and territories, to start a group trip from.`;
export const placesMarkdown = () =>
  [`# ${PLACES_TITLE}`, placesDescription(), `*${PICKS_LABEL}*`, ...placesByCountry().map((c) => `## ${c.name}\n\n${c.places.map((p) => `- [${p.name}](${placePath(p.slug)})`).join("\n")}`)].join("\n\n");
