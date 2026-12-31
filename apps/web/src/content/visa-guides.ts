import { longDate } from "@gadaboo/rules";
import { entryFacts, type EntryFacts } from "@/lib/public/places";
import type { PlanningGuide } from "./types";

/*
 * Planning guides about visas and multi-country routes. Every rule comes from seed/countries.json, with the page it was
 * read from and the day it was checked, so a guide can't drift from what the app itself checks a route against. The
 * words around the facts say nothing about any country that the file doesn't.
 */

const facts = (isos: readonly string[]): EntryFacts[] => isos.flatMap((iso) => entryFacts(iso) ?? []);

const table = (rows: readonly EntryFacts[]) =>
  [
    "| Country | What you need | Days | Checked |",
    "|---|---|---|---|",
    ...rows.map((f) => `| ${f.country} | ${f.label} | ${f.days ?? "See the page"} | [${longDate(f.checkedOn)}](${f.sourceUrl}) |`),
  ].join("\n");

const notes = (rows: readonly EntryFacts[]) => rows.map((f) => `- **${f.country}**: ${f.note}${f.arrivalForm ? ` Arrival form: ${f.arrivalForm}` : ""} ([source](${f.sourceUrl}), checked ${longDate(f.checkedOn)})`).join("\n");

const CAVEAT =
  "**These rules are for Canadian passports**, read from the Government of Canada's travel pages on the dates shown. Rules differ by passport and change without much notice, so open the linked page, and the destination's own, before you book. If people in your group hold different passports, check each one.";

const g = (slug: string, title: string, description: string, markdown: string): PlanningGuide => ({
  slug,
  path: `/guides/${slug}`,
  topic: "Visas and borders",
  title,
  description,
  published: "2026-12-25",
  updated: "2026-12-25",
  markdown: markdown.trim(),
});

const EAST_ASIA = ["JP", "KR", "CN", "HK", "MO", "TW", "MN"];
const SOUTHEAST_ASIA = ["TH", "VN", "KH", "LA", "MY", "SG", "ID", "PH"];
const SCHENGEN = ["FR", "IT", "ES", "PT", "NL", "BE", "DE", "AT", "CH", "CZ", "HU", "PL", "GR", "HR", "DK", "SE", "NO", "FI", "IS", "EE", "MT"];
const BESIDE_SCHENGEN = ["GB", "IE", "TR"];
const AMERICAS = ["US", "MX", "CU", "DO", "JM", "BS", "BB", "AW", "CW"];

export function visaGuides(): PlanningGuide[] {
  const schengen = facts(SCHENGEN);
  return [
    g("visas-east-asia-multi-country", "Entry rules for a multi-country trip in East Asia", "Japan, South Korea, China, Hong Kong, Macau, Taiwan and Mongolia for Canadian passports, with sources and dates checked.", `
${CAVEAT}

## At a glance

${table(facts(EAST_ASIA))}

## The details

${notes(facts(EAST_ASIA))}

## Planning a route across them

- Count each entry on its own line. Write down the day you arrive and the day you leave, and count both of them.
- Mainland China, Hong Kong and Macau are separate rows in the table, each with its own rule. A side trip from one to another is a border crossing, so look at what it means for coming back.
- Rules with an end date matter most. If your trip is near one, check the page again just before you book.
- List the arrival forms with their time windows as to-dos for each person. One person can't usually do it for the group from memory: they need passport details.

Gadaboo counts these days for you on a route and flags an entry that runs over. The [Japan and Korea sample trip](/sample) shows what that looks like.
`),
    g("visas-southeast-asia-multi-country", "Entry rules for a multi-country trip in Southeast Asia", "Thailand, Vietnam, Cambodia, Laos, Malaysia, Singapore, Indonesia and the Philippines for Canadian passports.", `
${CAVEAT}

## At a glance

${table(facts(SOUTHEAST_ASIA))}

## The details

${notes(facts(SOUTHEAST_ASIA))}

## Planning a route across them

- Put the countries that need something before you fly at the top of the to-do list, however late in the trip they come.
- Where a visa is given on arrival, allow time for the whole group to queue, and don't book a tight connection behind it.
- If the route goes back into a country, count it as a second entry and check that the rule allows for it.
- Digital arrival cards have windows, often just before you arrive. Give the job to one person who reminds everyone on the right day.
`),
    g("schengen-90-180-days-group-trip", "The 90/180-day rule for a Europe trip", "How days add up across the Schengen area, which countries count together, and which don't, for Canadian passports.", `
${CAVEAT}

## One allowance for the whole area

The countries below share one count. Days in one are days used in all of them, and moving between them doesn't start a new count. The limit is 90 days in any 180.

${schengen.map((f) => f.country).join(", ")}.

These are the members Gadaboo has a checked rule for, not the full list of the area.

What the source page says, using ${schengen[0]?.country ?? "one member"} as the example: ${schengen[0]?.note ?? ""} ([source](${schengen[0]?.sourceUrl ?? "https://travel.gc.ca"}), checked ${longDate(schengen[0]?.checkedOn ?? "2026-12-15")})

## Counting "any 180 days"

Take each day you will be inside, look back over the 180 days ending that day, and count how many you spent inside. That number must never pass 90. The window moves with you, so there is no date when the count resets.

An example with made-up dates. Someone spends 60 days inside, goes home for 30, and comes back. On the first day back, the last 180 days still hold all 60, so 30 more are left before the limit, until the oldest days start to drop out of the window.

For a group this means asking everyone about earlier trips. Two people on the same route can have different days left.

## Nearby countries that count separately

${table(facts(BESIDE_SCHENGEN))}

${notes(facts(BESIDE_SCHENGEN))}

## Check every member's page

${schengen.map((f) => `- [${f.country}](${f.sourceUrl}), checked ${longDate(f.checkedOn)}`).join("\n")}

On a Gadaboo route the days in these countries are added up together. It only knows about the trip in front of it, so add earlier trips yourself.
`),
    g("visas-north-america-caribbean", "Entry rules for the US, Mexico and the Caribbean", "What Canadian passport holders need for the United States, Mexico and seven Caribbean destinations.", `
${CAVEAT}

## At a glance

${table(facts(AMERICAS))}

## The details

${notes(facts(AMERICAS))}

## Planning a route across them

- A connection can be a border crossing. If you change planes in another country, check that country's page as well as the one you are visiting.
- Islands that look like one region have their own rules and their own forms. Give each island its own line in your list.
- Where the officer decides how long you get, ask for the whole trip at the desk and look at what was granted before you walk away.
- Write down the last day each person may stay, not just the number of days.
- For a group on mixed passports, look up every passport for every stop. One person needing a visa can change the order of the whole route.
`),
  ];
}
