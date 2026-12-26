import type { City, SeedResult, Taste, TripSetupInput } from "@gadaboo/contracts";
import { addDays, DEFAULT_BUDGET_STYLE, dailyEstimateCad, guessTripShape, type BudgetStyle, type Interest, type TripPace, type TripShape } from "@gadaboo/rules";
import type { HomePlace } from "./home-airports";
import { seedNights, seedPrefill } from "./seed";
import { autoPlanDates, draftTripName, type SignupDraft, type SignupShape } from "./signup-draft";

/**
 * A new trip: what the questions' answers (lib/signup-draft) become when it is made, which is the Trip and its Trip
 * setup answers. Nothing here knows about the screen.
 */

export interface NewTripDraft {
  name: string;
  startDate: string;
  latestReturn: string;
  home: City | null;
  places: HomePlace[];
  /** One stop or several, when the toggle said; null guesses from the places. */
  shape: SignupShape | null;
  notes: string;
  interests: Interest[];
  pace: TripPace;
  travellers: number;
  style: BudgetStyle;
}

/**
 * The trip the answers make. A start left empty is pencilled in (autoPlanDates; `today` is the person's own date).
 * Interests and pace aren't asked: they come from the person's taste quiz when there is one. A trip started from a
 * link or a screenshot takes its notes from that, its length when "home by" was left empty, and its title while every
 * city it named is still picked.
 */
export function signupTripDraft(
  signup: SignupDraft,
  today: string,
  from: { taste?: Pick<Taste, "tags" | "pace"> | null; seed?: SeedResult | null } = {},
): NewTripDraft {
  const { startDate, latestReturn: homeBy } = autoPlanDates(signup, today);
  const nights = seedNights(from.seed);
  const latestReturn = homeBy || (nights ? addDays(startDate, nights) : "");
  const seeded = from.seed ? seedPrefill(from.seed) : null;
  const picked = new Set(cityPlaces(signup.places).map((c) => c.code));
  const title = seeded?.cities.every((c) => picked.has(c.code)) ? seeded.title : "";
  return {
    name: title || draftTripName(signup) || "My first trip",
    startDate,
    latestReturn,
    home: signup.home?.city ?? null,
    places: signup.places,
    shape: signup.shape,
    notes: seeded?.notes ?? "",
    interests: from.taste?.tags ?? [],
    pace: from.taste?.pace ?? "balanced",
    travellers: signup.travellers ?? 2,
    style: signup.style ?? DEFAULT_BUDGET_STYLE,
  };
}

const cityPlaces = (places: HomePlace[]): City[] => places.flatMap((p) => (p.kind === "city" ? [p.city] : []));
const countryPlaces = (places: HomePlace[]) => places.flatMap((p) => (p.kind === "country" ? [p.country] : []));

/** One person's day on the ground at these comfort levels (CAD), in the first city's country, else the first country picked. */
export function dailyCost(places: HomePlace[], style: BudgetStyle): { total: number; countryName: string } | null {
  const city = cityPlaces(places)[0];
  const country = countryPlaces(places)[0];
  const at = city ? { iso: city.countryIso, name: city.countryName } : country;
  if (!at) return null;
  const day = dailyEstimateCad(at.iso, style);
  return { total: day.stay + day.food + day.activities + day.local, countryName: at.name };
}

/** The body of POST /trips: the Trip, its Comfort style and the Trip setup answers. */
export interface NewTripBody {
  name: string;
  startDate: string;
  shape: TripShape;
  travellers: number;
  homeCity?: string;
  homeCityCode?: string;
  latestReturn?: string;
  styleStay: number;
  styleFood: number;
  styleActivities: number;
  styleFlight: number;
  setup: TripSetupInput;
}

/**
 * The kind of trip: a day trip when it is home the same day, else what the toggle said, else a guess, where a country
 * counts as two places.
 */
export function draftTripShape(draft: Pick<NewTripDraft, "startDate" | "latestReturn" | "places" | "shape">): TripShape {
  const dayTrip = Boolean(draft.startDate && draft.latestReturn === draft.startDate);
  if (!dayTrip && draft.shape) return draft.shape;
  const places = cityPlaces(draft.places).length + countryPlaces(draft.places).length * 2;
  return guessTripShape({ startDate: draft.startDate, latestReturn: draft.latestReturn, places });
}

export function tripBody(draft: NewTripDraft): NewTripBody {
  return {
    name: draft.name.trim(),
    startDate: draft.startDate,
    shape: draftTripShape(draft),
    travellers: draft.travellers,
    ...(draft.home ? { homeCity: draft.home.name, homeCityCode: draft.home.code } : {}),
    ...(draft.latestReturn ? { latestReturn: draft.latestReturn } : {}),
    styleStay: draft.style.stay,
    styleFood: draft.style.food,
    styleActivities: draft.style.activities,
    styleFlight: draft.style.flight,
    setup: {
      cityCodes: cityPlaces(draft.places).map((c) => c.code),
      countries: countryPlaces(draft.places).map((c) => c.iso),
      notes: draft.notes.trim(),
      interests: draft.interests,
      pace: draft.pace,
      // Not asked: the group sets one on the route's cost panel.
      budget: { mode: "unknown", amountCad: null, per: "person" },
      plan: true,
    },
  };
}
