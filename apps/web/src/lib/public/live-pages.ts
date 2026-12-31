import type { DataSourcesResponse, GalleryPage } from "@gadaboo/contracts";
import { DATA_PAGE, POPULAR_PAGE } from "./pages";
import { absolute } from "./site";

/* The Markdown copies of the two public pages that show what is in the database now. Null data: the API is away. */

/** Trip titles are other people's words: nothing in them may read as Markdown. */
export const plain = (s: string) => s.replace(/\s+/g, " ").replace(/[\\`*_[\]()<>#|]/g, "\\$&").trim();

export function popularMarkdown(page: GalleryPage | null): string | null {
  if (!page) return null;
  const items = page.items.map((i) => `- [${plain(i.title)}](${absolute(`/t/${i.slug}`)}): ${i.nights} nights, ${plain(i.cities.join(", "))}.${i.byGadaboo ? " A sample trip by Gadaboo." : ""}`);
  return [`# ${POPULAR_PAGE.title}`, POPULAR_PAGE.description, items.join("\n") || "No trips are listed right now.", `Page: ${absolute(POPULAR_PAGE.path)}`].join("\n\n");
}

export function dataMarkdown(data: DataSourcesResponse | null): string | null {
  if (!data) return null;
  const sources = data.sources.filter((s) => s.enabled).map((s) => `- [${plain(s.name)}](${s.url}): ${plain(s.licence)}. ${plain(s.attribution)}`);
  return [`# ${DATA_PAGE.title}`, DATA_PAGE.description, sources.join("\n"), ...data.notes.map(plain), `Page: ${absolute(DATA_PAGE.path)}`].join("\n\n");
}

export const liveMarkdown = (text: string | null) =>
  new Response(text ? `${text}\n` : "This page can't be read right now. Try again in a few minutes.\n", {
    status: text ? 200 : 503,
    headers: { "content-type": "text/markdown; charset=utf-8", "x-robots-tag": "noindex" },
  });
