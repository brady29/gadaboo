import type { Metadata } from "next";
import { markdownPath } from "./site";

/**
 * A public page's title, description, canonical address, link preview and Markdown copy. The layout's template adds
 * " · Gadaboo" to the title, the same words usePageTitle writes in the browser, so the two agree.
 */
export function publicMetadata(page: { title: string; description: string; path: string; type?: "website" | "article"; markdown?: unknown }): Metadata {
  return {
    title: page.path === "/" ? { absolute: `${page.title} · Gadaboo` } : page.title,
    description: page.description,
    alternates: { canonical: page.path, ...(page.markdown === false ? {} : { types: { "text/markdown": markdownPath(page.path) } }) },
    openGraph: { type: page.type ?? "website", siteName: "Gadaboo", title: page.title, description: page.description, url: page.path },
    twitter: { card: "summary_large_image", title: page.title, description: page.description },
  };
}
