import type { CountryFacts } from "@gadaboo/rules";

export interface GoodToKnowCountry extends CountryFacts {
  iso: string;
  name: string;
  /** Minutes ahead of the trip's home city on the day you arrive, one per different answer; empty when it isn't known. */
  fromHome: number[];
  /** Plug types here that the plugs at home don't fit. */
  needsAdapter: boolean | null;
}

export interface GoodToKnowView {
  countries: GoodToKnowCountry[];
  homeCity: string | null;
  checkedOn: string;
  sources: { covers: string; name: string; licence: string; url: string }[];
}
