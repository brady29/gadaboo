import { CHANGELOG } from "@/content/changelog";
import { PLANNING_GUIDES } from "@/content/planning-guides";
import { ABOUT, COMPARE, PRIVACY, SUPPORT, TERMS } from "@/content/site-pages";
import { GUIDE_AI_LABEL, type ContentPage, type PlanningGuide } from "@/content/types";
import { visaGuides } from "@/content/visa-guides";
import { quickGuideMarkdown } from "@/components/public/quick-guide";
import { longDate } from "@gadaboo/rules";
import { homeMarkdown } from "./home";
import { allPlaces, placeDescription, placeMarkdown, placePath, placesDescription, placesMarkdown, placeTitle, PLACES_TITLE } from "./places";
import { absoluteLinks } from "./prose";
import { absolute, markdownPath, SITE_DESCRIPTION } from "./site";

/** Every public page the site itself writes: the sitemap, /llms.txt and the Markdown copies are made from this list. */
export interface PublicPageEntry {
  path: string;
  title: string;
  description: string;
  section: "Gadaboo" | "Planning guides" | "Places" | "Help and small print";
  updated?: string;
  /** Its Markdown copy, made on demand; null where the page is only a form or is written by the API's data. */
  markdown: (() => string) | null;
}

export const planningGuides = (): readonly PlanningGuide[] => [...PLANNING_GUIDES, ...visaGuides()];
export const planningGuide = (slug: string) => planningGuides().find((g) => g.slug === slug) ?? null;

export const GUIDES_PAGE = {
  path: "/guides",
  title: "Group trip planning guides",
  description: "Short, practical guides to planning a trip with other people: money, dates, votes, beds, bookings, and visas across several countries.",
};
export const CHANGELOG_PAGE = { path: "/changelog", title: "What's new", description: "What changed in Gadaboo, newest first." };
export const START_PAGE = {
  path: "/start",
  title: "Start from a link or a screenshot",
  description: "Paste a TikTok, an Instagram post, a list or an itinerary, and Gadaboo finds the cities and places and starts a trip around them.",
};
export const POPULAR_PAGE = { path: "/trips/popular", title: "Popular trips", description: "Routes to copy into a trip of your own: sample trips by Gadaboo, and trips people planned here and shared." };
export const DATA_PAGE = { path: "/data", title: "Data sources", description: "The open datasets behind Gadaboo's places, stays and maps, with their licences, checks and when each was last loaded." };

const written = (p: ContentPage, note = "") => `# ${p.title}\n\n${p.description}\n\n${note}${p.markdown}\n\nUpdated ${longDate(p.updated)}.`;

const content = (p: ContentPage, section: PublicPageEntry["section"]): PublicPageEntry => ({ path: p.path, title: p.title, description: p.description, section, updated: p.updated, markdown: () => written(p) });

export function publicPages(): PublicPageEntry[] {
  return [
    { path: "/", title: "Plan a group trip together", description: SITE_DESCRIPTION, section: "Gadaboo", markdown: homeMarkdown },
    { path: "/guide", title: "Quick guide", description: "How to use Gadaboo, in about three minutes.", section: "Gadaboo", markdown: quickGuideMarkdown },
    { ...START_PAGE, section: "Gadaboo", markdown: () => `# ${START_PAGE.title}\n\n${START_PAGE.description}\n\nOpen [the page](/start) and paste a link or some text, or add one screenshot or PDF of up to 10 MB. You check the trip before it's planned.` },
    { ...POPULAR_PAGE, section: "Gadaboo", markdown: null },
    content(ABOUT, "Gadaboo"),
    content(COMPARE, "Gadaboo"),
    {
      ...CHANGELOG_PAGE,
      section: "Gadaboo",
      updated: CHANGELOG[0]?.date,
      markdown: () => [`# ${CHANGELOG_PAGE.title}`, CHANGELOG_PAGE.description, ...CHANGELOG.map((e) => `## ${longDate(e.date)}: ${e.title}\n\n${e.items.map((i) => `- ${i}`).join("\n")}`)].join("\n\n"),
    },
    {
      ...GUIDES_PAGE,
      section: "Planning guides",
      updated: "2026-12-25",
      markdown: () => [`# ${GUIDES_PAGE.title}`, GUIDES_PAGE.description, planningGuides().map((g) => `- [${g.title}](${g.path}): ${g.description}`).join("\n")].join("\n\n"),
    },
    ...planningGuides().map((g): PublicPageEntry => ({ path: g.path, title: g.title, description: g.description, section: "Planning guides", updated: g.updated, markdown: () => written(g, `*${GUIDE_AI_LABEL}*\n\n`) })),
    content(SUPPORT, "Help and small print"),
    content(PRIVACY, "Help and small print"),
    content(TERMS, "Help and small print"),
    { ...DATA_PAGE, section: "Help and small print", markdown: null },
    { path: "/places", title: PLACES_TITLE, description: placesDescription(), section: "Places", markdown: placesMarkdown },
    ...allPlaces().map((p): PublicPageEntry => ({ path: placePath(p.slug), title: placeTitle(p), description: placeDescription(p), section: "Places", updated: p.writtenOn, markdown: () => placeMarkdown(p) })),
  ];
}

/** Pages with a Markdown copy, by the copy's path without ".md": "index", "guides/x", "places/lisbon". */
export const markdownCopies = () => publicPages().filter((p) => p.markdown);
export const copyKey = (path: string) => markdownPath(path).slice(1, -3);

export function markdownCopy(key: string): string | null {
  const page = markdownCopies().find((p) => copyKey(p.path) === key);
  return page?.markdown ? `${absoluteLinks(page.markdown())}\n\nPage: ${absolute(page.path)}\n` : null;
}

/** /llms.txt: what the site is and where its pages' Markdown copies are (llmstxt.org). */
export function llmsTxt(): string {
  const pages = publicPages();
  const line = (p: PublicPageEntry) => `- [${p.title}](${absolute(p.markdown ? markdownPath(p.path) : p.path)}): ${p.description}`;
  const section = (name: PublicPageEntry["section"]) => `## ${name}\n\n${pages.filter((p) => p.section === name).map(line).join("\n")}`;
  return `${[
    "# Gadaboo",
    `> ${SITE_DESCRIPTION}`,
    "Gadaboo is a free web app. Every page listed here has a Markdown copy at the same address with .md on the end, except Popular trips and the data page, which change with what is in the database. Trips are private to the people on them and are not listed.",
    section("Gadaboo"),
    section("Planning guides"),
    section("Help and small print"),
    section("Places"),
  ].join("\n\n")}\n`;
}
