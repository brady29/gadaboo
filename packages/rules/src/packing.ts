import type { StayClimate } from "./climate";

/** Packing suggestions from the route itself: how long, how warm or wet, which sockets, and what is planned. */

export interface PackingInput {
  nights: number;
  /** What each stay is usually like; stays without figures are left out. */
  climates: readonly Pick<StayClimate, "highC" | "lowC" | "wet">[];
  /** Countries on the route with their plug types (letters); an unknown country has none. */
  countries: readonly { name: string; plugs: readonly string[] }[];
  /** The plug types at home; empty when they aren't known. */
  homePlugs: readonly string[];
  /** Categories, tags and titles of what's planned, in any case. */
  plans: readonly string[];
  hasFlights: boolean;
  /** Whether everyone crosses a border. */
  abroad: boolean;
}

export interface PackingSuggestion {
  label: string;
  quantity: number | null;
  /** Which list it belongs on: one for the group, or everyone their own. */
  list: "shared" | "mine";
  /** Why it is suggested, in a few words. */
  why: string;
}

const BEACH = /\b(beach(es)?|snorkel\w*|swim\w*|surf\w*|div(e|ing)|island|water ?park|hot springs?|onsen|pool)\b/i;
const HIKE = /\b(hik(e|es|ing)|trek\w*|trail|mountain|summit|national park|volcano|nature[_ ]reserve)\b/i;
const TEMPLE = /\b(temple|mosque|shrine|cathedral|church|monastery|pagoda)\b/i;

/** The plugs you would need an adapter for: sockets on the route that take none of the plugs from home. */
export function adapterCountries(input: Pick<PackingInput, "countries" | "homePlugs">): { name: string; plugs: readonly string[] }[] {
  if (!input.homePlugs.length) return [];
  // A type A plug also fits a type B socket, and a type C plug fits the round-pin ones (E, F, J, K, L, N).
  const fits = new Set(input.homePlugs);
  if (fits.has("A")) fits.add("B");
  if (fits.has("C")) for (const p of ["E", "F", "J", "K", "L", "N"]) fits.add(p);
  return input.countries.filter((c) => c.plugs.length > 0 && !c.plugs.some((p) => fits.has(p)));
}

export function suggestedPacking(input: PackingInput): PackingSuggestion[] {
  const out: PackingSuggestion[] = [];
  const add = (label: string, list: "shared" | "mine", why: string, quantity: number | null = null) => out.push({ label, quantity, list, why });
  const highs = input.climates.map((c) => c.highC);
  const lows = input.climates.map((c) => c.lowC);
  const plans = input.plans.join(" \n ");

  if (input.abroad) add("Passport", "mine", "You cross a border");
  // A week's clothes and a wash: nobody packs for a month.
  const days = input.nights + 1;
  const sets = Math.min(days, 7);
  add("Underwear and socks", "mine", days > 7 ? `${days} days, with washing on the way` : `${days} day${days === 1 ? "" : "s"}`, sets);
  add("Tops", "mine", days > 7 ? `${days} days, with washing on the way` : `${days} day${days === 1 ? "" : "s"}`, sets);
  if (days > 7) add("Laundry soap", "shared", `${days} days is longer than your clothes will last`);
  add("Phone charger", "mine", "Every trip");
  add("Medicine you take", "mine", "In your hand luggage, in its own box");
  add("First aid kit", "shared", "One for the group is enough");

  const adapters = adapterCountries(input);
  if (adapters.length) {
    const names = adapters.map((c) => c.name);
    add("Plug adapter", "mine", `Sockets are different in ${names.length > 3 ? `${names.slice(0, 3).join(", ")} and ${names.length - 3} more` : names.join(", ")} (type ${[...new Set(adapters.flatMap((c) => c.plugs))].sort().join(", ")})`);
    add("Power strip", "shared", "One adapter then charges everything");
  }

  if (highs.some((h) => h >= 26)) {
    add("Sunscreen", "shared", `Highs of about ${Math.max(...highs)}°`);
    add("Sun hat", "mine", `Highs of about ${Math.max(...highs)}°`);
  }
  if (lows.some((l) => l <= 12)) add("Warm layer", "mine", `Nights of about ${Math.min(...lows)}°`);
  if (lows.some((l) => l <= 2)) add("Winter coat, hat and gloves", "mine", `Nights of about ${Math.min(...lows)}°`);
  if (input.climates.some((c) => c.wet)) add("Rain jacket or umbrella", "mine", "Rain on about half the days at one of your stops");

  if (BEACH.test(plans)) {
    add("Swimsuit", "mine", "There's water in your plans");
    add("Quick-dry towel", "mine", "There's water in your plans");
  }
  if (HIKE.test(plans)) {
    add("Walking shoes", "mine", "There's a hike in your plans");
    add("Refillable water bottle", "mine", "There's a hike in your plans");
  }
  if (TEMPLE.test(plans)) add("Something that covers shoulders and knees", "mine", "Temples and churches often ask for it");
  if (input.hasFlights) add("Power bank", "mine", "In hand luggage only on a flight");
  return out;
}
