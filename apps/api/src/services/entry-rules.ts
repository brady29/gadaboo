import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { passportTable, ruleForPassports, type CountryFacts, type CountryFactsFile, type PassportFile, type PassportTable, type VisaRule } from "@gadaboo/rules";
import type { Repositories, StoredRoute } from "../repositories";

/** Whose passports to use. An `AuthUser` fits. */
export interface Viewer {
  id: string;
  isDemo?: boolean;
  inProcess?: boolean;
}

/**
 * Entry rules for the person looking (seed/passports.json for passports other than the hand-checked Canadian ones) and
 * "Good to know" (seed/country-facts.json). Both files are built by seed/build-country-data.mjs.
 *
 * A passport is personal: a route worked out for someone's passport goes to that person only. Everything the API asks
 * itself on someone's behalf (the agent, which also answers in the group's chat, and what it saves) and everything
 * meant for several people gets the plain, hand-checked rules, which say whose passport they are for.
 */
export interface CountryData {
  /** The stored route with each country's entry rule swapped for the viewer's own passports. */
  forViewer(stored: StoredRoute, viewer: Viewer): Promise<StoredRoute>;
  passports(viewer: Viewer): Promise<string[]>;
  facts(iso: string): CountryFacts;
  source: Pick<CountryFactsFile, "checkedOn" | "sources">;
  /** Passport countries the rules know. */
  passportCountries: string[];
}

const NOTHING: CountryFacts = { currency: null, drives: null, plugs: [], volts: null, hertz: null, emergency: [] };

export function createCountryData(repos: Pick<Repositories, "profiles">, seedDir: string): CountryData {
  // A build without these files (or a test's own seed folder) offers no other passports and has every fact blank.
  const read = <T>(name: string, none: T) => (existsSync(join(seedDir, name)) ? (JSON.parse(readFileSync(join(seedDir, name), "utf8")) as T) : none);
  const table: PassportTable = passportTable(read<PassportFile>("passports.json", { name: "", licence: "", url: "", updatedOn: "", destinations: "", passports: {} }));
  const file = read<CountryFactsFile>("country-facts.json", { checkedOn: "", sources: [], countries: {} });

  const passports = async (viewer: Viewer) => (viewer.isDemo || viewer.inProcess ? [] : (await repos.profiles.get(viewer.id)).passports);

  return {
    passports,
    async forViewer(stored, viewer) {
      const held = await passports(viewer);
      if (!held.length) return stored;
      const rule = (iso: string, checked: VisaRule | null | undefined) => ruleForPassports(checked, iso, held, table);
      return { ...stored, stops: stored.stops.map((s) => ({ ...s, country: { ...s.country, visaRule: rule(s.country.iso, s.country.visaRule) } })) };
    },
    facts: (iso) => file.countries[iso] ?? NOTHING,
    source: { checkedOn: file.checkedOn, sources: file.sources },
    passportCountries: table.passports,
  };
}
