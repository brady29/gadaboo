import { describe, expect, it } from "vitest";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import { CHANGELOG } from "@/content/changelog";
import { COMPARE, PRIVACY, SUPPORT, TERMS } from "@/content/site-pages";
import { FAQ, homeMarkdown, showcase } from "./home";
import { breadcrumbLd, faqLd, ldJson } from "./json-ld";
import { liveMarkdown, popularMarkdown } from "./live-pages";
import { publicMetadata } from "./metadata";
import { copyKey, llmsTxt, markdownCopies, markdownCopy, planningGuides, publicPages } from "./pages";
import { allPlaces, areasOf, dayCosts, entryFacts, placeBySlug, uniqueSlugs } from "./places";
import { absoluteLinks, parseProse, proseHref } from "./prose";
import { supportContact } from "./site";

const pages = publicPages();
const paths = new Set(pages.map((p) => p.path));

describe("the public pages", () => {
  it("each have one address, and a title and description of their own", () => {
    expect(paths.size).toBe(pages.length);
    expect(new Set(pages.map((p) => p.title)).size).toBe(pages.length);
    expect(new Set(pages.map((p) => p.description)).size).toBe(pages.length);
    for (const p of pages) expect(p.description.length, p.path).toBeGreaterThan(20);
  });

  it("only link to pages that exist", () => {
    const known = new Set([...paths, "/sample", "/me"]);
    for (const p of pages) {
      for (const [, href] of (p.markdown?.() ?? "").matchAll(/\]\((\/[^)\s]*)\)/g)) expect(known.has(href!.split("#")[0]!), `${p.path} links to ${href}`).toBe(true);
    }
  });

  it("use plain punctuation: no em dashes in what we wrote", () => {
    for (const p of pages.filter((p) => p.section !== "Places")) expect(`${p.title}${p.description}${p.markdown?.() ?? ""}`, p.path).not.toContain("—");
  });

  it("never name a private address", () => {
    const text = [PRIVACY, TERMS, SUPPORT].map((p) => p.markdown).join("\n");
    expect(text).not.toMatch(/[\w.]+@[\w.]+/);
    expect(supportContact(undefined)).toMatchObject({ email: false });
    expect(supportContact(" help@example.com ")).toEqual({ href: "mailto:help@example.com", label: "help@example.com", email: true });
  });

  it("are all in the sitemap, and robots keeps the app out", () => {
    expect(sitemap()).toHaveLength(pages.length);
    const { rules } = robots();
    const rule = Array.isArray(rules) ? rules[0]! : rules;
    expect(rule.disallow).toEqual(expect.arrayContaining(["/trips/", "/invite/", "/me", "/admin", "/inbox"]));
    expect(rule.allow).toContain("/trips/popular");
    // Nothing public sits under a closed path, bar the one opened by name.
    for (const path of paths) for (const no of rule.disallow as string[]) if (path !== "/trips/popular") expect(path.startsWith(no.replace("$", "")), `${path} under ${no}`).toBe(false);
  });

  it("have Markdown copies with whole links, listed in llms.txt", () => {
    expect(copyKey("/")).toBe("index");
    expect(copyKey("/guides/x")).toBe("guides/x");
    expect(markdownCopy("nope")).toBeNull();
    for (const p of markdownCopies()) {
      const text = markdownCopy(copyKey(p.path))!;
      expect(text.startsWith("# "), p.path).toBe(true);
      expect(text).not.toMatch(/\]\(\//);
      expect(text).not.toMatch(/undefined|\[object/);
    }
    expect(llmsTxt()).toContain("/places/lisbon.md");
    expect(llmsTxt()).toContain("/trips/popular.md)");
  });

  it("say their canonical address", () => {
    expect(publicMetadata({ title: "T", description: "D", path: "/data", markdown: false }).alternates).toEqual({ canonical: "/data" });
    expect(publicMetadata({ title: "T", description: "D", path: "/" })).toMatchObject({ title: { absolute: "T · Gadaboo" }, alternates: { types: { "text/markdown": "/index.md" } } });
  });
});

describe("the copies written on request", () => {
  it("list trips as plain words, and say so when the API is away", () => {
    const item = { slug: "abcdefghij", title: "[x](javascript:1) *hi*", byGadaboo: true, days: 4, nights: 3, cities: ["Lisbon"], countries: [], cover: null, recentCopies: 0, copies: 0 };
    const text = popularMarkdown({ items: [item], countries: [] })!;
    expect(text).toContain("A sample trip by Gadaboo.");
    expect(text).not.toContain("](javascript");
    expect(liveMarkdown(popularMarkdown(null)).status).toBe(503);
  });
});

describe("places", () => {
  it("cover every city with picks, each at its own address", () => {
    expect(allPlaces().length).toBeGreaterThan(300);
    expect(new Set(allPlaces().map((p) => p.slug)).size).toBe(allPlaces().length);
    const lisbon = placeBySlug("lisbon")!;
    expect(lisbon).toMatchObject({ code: "LIS", countryIso: "PT" });
    expect(areasOf("LIS").length).toBeGreaterThan(0);
    expect(dayCosts(lisbon).rows.length).toBeGreaterThan(0);
  });

  it("tell cities with the same name apart", () => {
    const slugs = uniqueSlugs([{ code: "A", name: "Córdoba", countryName: "Spain" }, { code: "B", name: "Cordoba", countryName: "Argentina" }, { code: "C", name: "Rome", countryName: "Italy" }]);
    expect([...slugs.values()]).toEqual(["cordoba-spain", "cordoba-argentina", "rome"]);
  });

  it("give an entry rule only with its source and date", () => {
    expect(entryFacts("JP")).toMatchObject({ days: 90, sourceUrl: expect.stringContaining("https://travel.gc.ca"), checkedOn: expect.stringMatching(/^\d{4}-/) });
    expect(entryFacts("CN")!.note).toContain("until Dec 31, 2026");
    expect(entryFacts("XX")).toBeNull();
  });
});

describe("guides", () => {
  it("are 12 on planning and 4 on borders, and the border ones source every rule", () => {
    const guides = planningGuides();
    expect(guides.filter((g) => g.topic === "Planning together")).toHaveLength(12);
    const visas = guides.filter((g) => g.topic === "Visas and borders");
    expect(visas).toHaveLength(4);
    for (const g of visas) {
      expect(g.markdown).toContain("Canadian passports");
      for (const row of g.markdown.split("\n").filter((l) => l.startsWith("| ") && !l.startsWith("| Country"))) expect(row, g.slug).toMatch(/\]\(https:\/\/travel\.gc\.ca/);
    }
  });
});

describe("the homepage's own words", () => {
  it("run the sample trip through the real checks", () => {
    const trip = showcase();
    expect(trip.stops.map((s) => s.name)).toEqual(["Osaka", "Kyoto", "Hiroshima", "Fukuoka", "Busan", "Seoul"]);
    expect(trip.nights).toBe(17);
    expect(trip.visas.map((v) => [v.country, v.ok])).toEqual([["Japan", true], ["South Korea", true]]);
    expect(trip.toBook).toHaveLength(3);
    expect(homeMarkdown()).toContain("Osaka, Japan: 3 nights");
  });

  it("put the same answers in the structured data", () => {
    expect((faqLd(FAQ).mainEntity as unknown[]).length).toBe(FAQ.length);
    expect(ldJson({ x: "</script>" })).not.toContain("</script>");
    expect((breadcrumbLd([{ name: "Places", path: "/places" }]).itemListElement as unknown[]).length).toBe(2);
  });
});

describe("the site's Markdown", () => {
  it("reads tables, links within the site and mail links", () => {
    const [text, table] = parseProse("See [guides](/guides).\n\n| A | B |\n|---|---|\n| 1 | [x](https://example.com) |");
    expect(text!.kind).not.toBe("table");
    expect(table).toMatchObject({ kind: "table", rows: [[expect.anything(), expect.anything()]] });
    expect(proseHref("https://site.invalid/guides")).toEqual({ href: "/guides", internal: true });
    expect(proseHref("https://mail.invalid/help@example.com").href).toBe("mailto:help@example.com");
    expect(absoluteLinks("[a](/b) [c](https://d.e)")).toMatch(/\[a\]\(https?:\/\/[^)]+\/b\) \[c\]\(https:\/\/d\.e\)/);
  });

  it("dates the comparison and the changelog", () => {
    expect(COMPARE.markdown).toContain("December 25, 2026");
    const dates = CHANGELOG.map((e) => e.date);
    expect(dates).toEqual([...dates].sort().reverse());
  });
});
