import { computeSchedule, entryKindLabel, longDate, nextToBook, runChecks, shortDate, visaSummaries, type VisaRule } from "@gadaboo/rules";
import demoTrip from "../../../../../seed/demo-trip.json";
import { MODE_LABEL, seedCity, seedCountries } from "./places";
import { SITE_DESCRIPTION } from "./site";

/*
 * What the homepage shows without asking the API: the questions people ask, and one real route (the made-up group's
 * sample trip) run through the same rules a trip's own pages use.
 */

/** Answers say only what the app does today; the page and its structured data (FAQPage) share them. */
export const FAQ: readonly { q: string; a: string }[] = [
  {
    q: "Does everyone need an account?",
    a: "To join a trip, yes: each person signs up free and opens the invite link. You don't need one to look around. Where guest planning is on, you can draft a trip first and sign up when you want to invite people.",
  },
  {
    q: "Is it really free?",
    a: "Yes. There is no paid plan, and no limit on how many people join a trip. The planner works out rooms and costs for groups of up to 20. The AI features have a daily allowance for each person.",
  },
  {
    q: "Can we book flights and hotels here?",
    a: "You book on the airline's or booking site's own page. Gadaboo lists what to book next and opens searches with your cities, dates and group size filled in. Forward the confirmation or upload it, and it goes on the trip.",
  },
  {
    q: "How do we work out who owes whom?",
    a: "Add what each person paid, in any currency, and who it was for. Gadaboo keeps everyone's balance and shows the fewest payments that settle the group. It doesn't move money: you pay each other the way you usually do.",
  },
  {
    q: "What happens if we change the route?",
    a: "Every date after the change moves with it. Gadaboo then flags what no longer fits: visa days, events on a set date, bookings on the wrong day, and getting home too late.",
  },
  {
    q: "Which passports do the visa checks cover?",
    a: "Canadian passports, for now. Each rule shows the government page it came from and the day it was checked. Check it again before you book.",
  },
];

export interface ShowcaseStop {
  code: string;
  name: string;
  country: string;
  lat: number;
  lon: number;
  nights: number;
  mode: string;
  modeLabel: string;
  /** "Oct 4 to Oct 7". */
  dates: string;
}

export interface Showcase {
  title: string;
  dates: string;
  nights: number;
  travellers: number;
  home: string;
  stops: ShowcaseStop[];
  visas: { country: string; label: string; days: number; limit: number; ok: boolean; form: string | null; sourceUrl: string; checked: string }[];
  /** Any warnings the checks raise about the route. */
  warnings: { title: string; detail: string }[];
  toBook: { title: string; date: string; why: string }[];
}

export function showcase(): Showcase {
  const route = demoTrip.routes[0]!;
  const stops = route.stops.map((s, i) => {
    const city = seedCity(s.city);
    if (!city) throw new Error(`The sample trip goes to ${s.city}, which isn't in the seed`);
    return {
      id: `s${i}`,
      code: s.city,
      nights: s.nights,
      cityName: city.name,
      lat: city.lat,
      lon: city.lon,
      countryIso: city.country,
      countryName: city.countryName,
      visaRule: (seedCountries().get(city.country)?.visaRule ?? null) as VisaRule | null,
      arriveMode: s.arriveMode,
    };
  });
  const schedule = computeSchedule(demoTrip.startDate, stops);
  return {
    title: demoTrip.name.replace(/^Sample trip: /, ""),
    dates: `${shortDate(schedule.startDate)} to ${longDate(schedule.returnDate)}`,
    nights: schedule.totalNights,
    travellers: demoTrip.travellers,
    home: demoTrip.homeCity,
    stops: schedule.stops.map(({ stop, arrive, depart }) => ({
      code: stop.code,
      name: stop.cityName,
      country: stop.countryName,
      lat: stop.lat,
      lon: stop.lon,
      nights: stop.nights,
      mode: stop.arriveMode,
      modeLabel: MODE_LABEL[stop.arriveMode] ?? "Travel",
      dates: `${shortDate(arrive)} to ${shortDate(depart)}`,
    })),
    visas: visaSummaries(schedule).flatMap((v) =>
      v.sourceUrl && v.checkedOn
        ? v.entries.map((e) => ({ country: v.countryName, label: entryKindLabel(v.kind), days: e.usedDays, limit: v.limitDays, ok: !e.overLimit, form: v.arrivalForm ?? null, sourceUrl: v.sourceUrl!, checked: longDate(v.checkedOn!) }))
        : [],
    ),
    warnings: runChecks(demoTrip.startDate, stops)
      .checks.filter((c) => c.level === "warn" || c.level === "error")
      .map(({ title, detail }) => ({ title, detail })),
    toBook: nextToBook({ startDate: demoTrip.startDate, stops })
      .slice(0, 3)
      .map((b) => ({ title: b.title, date: shortDate(b.date), why: b.reasons[0] ?? "" })),
  };
}

export function homeMarkdown(): string {
  const s = showcase();
  return [
    "# Gadaboo: plan a group trip together",
    SITE_DESCRIPTION,
    "Free for the whole group. Draft the route, vote on what to do, keep the bookings together and split the costs.",
    `## A sample route: ${s.title}`,
    `${s.dates}, ${s.nights} nights, ${s.travellers} people from ${s.home}. The group is made up.`,
    s.stops.map((x) => `- ${x.name}, ${x.country}: ${x.nights} nights, ${x.dates} (${x.modeLabel.toLowerCase()} in)`).join("\n"),
    `Entry checks for Canadian passports:\n\n${s.visas.map((v) => `- ${v.country}: ${v.label}, ${v.days} of ${v.limit} days used ([source](${v.sourceUrl}), checked ${v.checked})`).join("\n")}`,
    `Next to book:\n\n${s.toBook.map((b) => `- ${b.title}, ${b.date}. ${b.why}`).join("\n")}`,
    "## Questions people ask",
    ...FAQ.map(({ q, a }) => `### ${q}\n\n${a}`),
    "[Start a trip](/), or read the [planning guides](/guides) and the [city pages](/places).",
  ].join("\n\n");
}
