import { parseGuide, parseInline, type GuideBlock, type GuideInline } from "@gadaboo/rules";
import { absolute } from "./site";

/*
 * The public pages' own Markdown: what a member's guide can hold (packages/rules guide-markdown), plus tables and
 * links to other pages of the site. The same source is drawn on the page and served as the page's .md copy.
 */

export type ProseBlock = GuideBlock | { kind: "table"; head: GuideInline[][]; rows: GuideInline[][][] };

// The guide parser keeps only http links, so links within the site and mail addresses pass through it in disguise.
const INTERNAL = "https://site.invalid";
const MAIL = "https://mail.invalid/";

/** A link as a page should write it: "/guides" for this site, "mailto:…", or the outside address. */
export function proseHref(href: string): { href: string; internal: boolean } {
  if (href.startsWith(MAIL)) return { href: `mailto:${href.slice(MAIL.length)}`, internal: false };
  if (href.startsWith(`${INTERNAL}/`)) return { href: href.slice(INTERNAL.length), internal: true };
  return { href, internal: false };
}

const disguise = (md: string) => md.replace(/\]\(\//g, `](${INTERNAL}/`).replace(/\]\(mailto:/g, `](${MAIL}`);

const cells = (line: string) =>
  line
    .trim()
    .replace(/^\||\|$/g, "")
    .split("|")
    .map((c) => parseInline(c.trim()));

export function parseProse(markdown: string): ProseBlock[] {
  const out: ProseBlock[] = [];
  let text: string[] = [];
  let table: string[] = [];
  const flushText = () => {
    out.push(...parseGuide(text.join("\n")));
    text = [];
  };
  const flushTable = () => {
    const [head, , ...rows] = table;
    if (head) out.push({ kind: "table", head: cells(head), rows: rows.map(cells) });
    table = [];
  };
  for (const line of disguise(markdown).split("\n")) {
    if (line.trimStart().startsWith("|")) {
      if (text.length) flushText();
      table.push(line);
    } else {
      if (table.length) flushTable();
      text.push(line);
    }
  }
  flushTable();
  flushText();
  return out;
}

/** The Markdown copy: links within the site become whole addresses, so the file reads on its own. */
export const absoluteLinks = (markdown: string) => markdown.replace(/\]\((\/[^)\s]*)\)/g, (_, path: string) => `](${absolute(path)})`);
