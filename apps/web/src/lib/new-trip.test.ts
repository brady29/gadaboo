import type { City, SeedResult } from "@gadaboo/contracts";
import { createTripBody } from "@gadaboo/contracts";
import { DEFAULT_BUDGET_STYLE, dailyEstimateCad } from "@gadaboo/rules";
import { describe, expect, it } from "vitest";
import type { HomePlace } from "./home-airports";
import { dailyCost, signupTripDraft, tripBody } from "./new-trip";
import { EMPTY_DRAFT, type SignupDraft } from "./signup-draft";

const city = (code: string, name: string, countryIso = "JP", countryName = "Japan"): City => ({ code, name, lat: 0, lon: 0, countryIso, countryName });
const kyoto = city("UKY", "Kyoto");
const toronto = city("YTO", "Toronto", "CA", "Canada");
const inCity = (c: City): HomePlace => ({ kind: "city", city: c });
const vietnam: HomePlace = { kind: "country", country: { iso: "VN", name: "Vietnam", cities: 9 } };
const TODAY = "2027-01-10";
const signup = (over: Partial<SignupDraft> = {}): SignupDraft => ({
  ...EMPTY_DRAFT,
  home: { airport: { code: "YYZ", name: "Toronto Pearson" }, city: toronto },
  places: [inCity(kyoto), vietnam],
  startDate: "2027-05-03",
  latestReturn: "2027-05-17",
  travellers: 4,
  style: { stay: 4, food: 2, activities: 5, flight: 2 },
  savedAt: 1,
  ...over,
});
const seed: SeedResult = {
  title: "Kyoto temples",
  country: { iso: "JP", name: "Japan" },
  cities: [kyoto],
  suggestedDays: 4,
  notes: "Go early.",
  places: [],
  more: [],
  url: "https://www.tiktok.com/@a/video/1",
  message: null,
};

describe("the trip the questions make", () => {
  it("sends every answer, in a shape the API takes", () => {
    const body = tripBody(signupTripDraft(signup(), TODAY));
    expect(body).toEqual({
      name: "Kyoto and Vietnam trip",
      startDate: "2027-05-03",
      shape: "tour",
      travellers: 4,
      homeCity: "Toronto",
      homeCityCode: "YTO",
      latestReturn: "2027-05-17",
      styleStay: 4,
      styleFood: 2,
      styleActivities: 5,
      styleFlight: 2,
      setup: { cityCodes: ["UKY"], countries: ["VN"], notes: "", interests: [], pace: "balanced", budget: { mode: "unknown", amountCad: null, per: "person" }, plan: true },
    });
    expect(createTripBody.safeParse(body).success).toBe(true);
  });

  it("fills in what wasn't answered: a start about two months out, two people, middling comfort", () => {
    const made = signupTripDraft({ ...EMPTY_DRAFT, places: [vietnam] }, TODAY);
    expect(made).toMatchObject({ startDate: "2027-03-07", latestReturn: "", home: null, travellers: 2, style: DEFAULT_BUDGET_STYLE });
    const body = tripBody(made);
    expect(body).not.toHaveProperty("latestReturn");
    expect(body).not.toHaveProperty("homeCity");
    expect(createTripBody.safeParse(body).success).toBe(true);
  });

  it("is the kind of trip the toggle said, or a guess from the places", () => {
    const shapeOf = (over: Partial<SignupDraft>) => tripBody(signupTripDraft(signup(over), TODAY)).shape;
    expect(shapeOf({ shape: "stay", places: [vietnam] })).toBe("stay");
    expect(shapeOf({ shape: "tour", places: [inCity(kyoto)] })).toBe("tour");
    expect(shapeOf({ shape: null, places: [inCity(kyoto)] })).toBe("stay");
    expect(shapeOf({ shape: "stay", places: [vietnam], latestReturn: "2027-05-03" })).toBe("day");
  });

  it("takes interests and pace from the person's taste", () => {
    expect(signupTripDraft(signup(), TODAY, { taste: { tags: ["food", "nature"], pace: "relaxed" } })).toMatchObject({ interests: ["food", "nature"], pace: "relaxed" });
    expect(signupTripDraft(signup(), TODAY, { taste: { tags: [], pace: null } })).toMatchObject({ interests: [], pace: "balanced" });
  });

  it("takes its title and notes from the link it started from", () => {
    expect(signupTripDraft(signup(), TODAY, { seed })).toMatchObject({ name: "Kyoto temples", notes: "Go early. About 4 days." });
    expect(signupTripDraft(signup(), TODAY, { seed: { ...seed, title: null, cities: [], country: null } }).name).toBe("Kyoto and Vietnam trip");
  });

  it("is as long as the link said when nobody picked a day to be home by", () => {
    const home = (over: Partial<SignupDraft>, days: number | null = 4) => signupTripDraft(signup(over), TODAY, { seed: { ...seed, suggestedDays: days } }).latestReturn;
    expect(home({ latestReturn: "" })).toBe("2027-05-06");
    expect(home({ startDate: "", latestReturn: "" })).toBe("2027-03-10");
    expect(home({})).toBe("2027-05-17");
    expect(home({ latestReturn: "" }, null)).toBe("");
    // One day there is still a night away, not a day trip.
    expect(home({ latestReturn: "" }, 1)).toBe("2027-05-04");
  });

  it("is named after its own places once a city the link named is taken off", () => {
    const osaka = inCity(city("OSA", "Osaka"));
    const named = (places: HomePlace[]) => signupTripDraft(signup({ places }), TODAY, { seed }).name;
    expect(named([osaka])).toBe("Osaka trip");
    // Adding to what the link named keeps its title.
    expect(named([inCity(kyoto), osaka])).toBe("Kyoto temples");
    // A link with no title never names a trip after cities that are gone.
    expect(signupTripDraft(signup({ places: [osaka] }), TODAY, { seed: { ...seed, title: null } }).name).toBe("Osaka trip");
  });
});

describe("what a day costs", () => {
  it("has nothing to say until a place is picked", () => {
    expect(dailyCost([], DEFAULT_BUDGET_STYLE)).toBeNull();
  });

  it("prices the first city's country, else the first country, and follows the comfort levels", () => {
    const day = dailyEstimateCad("JP", DEFAULT_BUDGET_STYLE);
    expect(dailyCost([vietnam, inCity(kyoto)], DEFAULT_BUDGET_STYLE)).toEqual({ total: day.stay + day.food + day.activities + day.local, countryName: "Japan" });
    expect(dailyCost([vietnam], DEFAULT_BUDGET_STYLE)?.countryName).toBe("Vietnam");
    expect(dailyCost([vietnam], { ...DEFAULT_BUDGET_STYLE, stay: 5, food: 5 })!.total).toBeGreaterThan(dailyCost([vietnam], DEFAULT_BUDGET_STYLE)!.total);
  });
});
