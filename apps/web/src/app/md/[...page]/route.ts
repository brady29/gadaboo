import { copyKey, markdownCopies, markdownCopy } from "@/lib/public/pages";

/** The Markdown copies: next.config.ts sends "/guides/x.md" here as "/md/guides/x". All made when the site is built. */
export const dynamic = "force-static";
export const dynamicParams = false;
export const generateStaticParams = () => markdownCopies().map((p) => ({ page: copyKey(p.path).split("/") }));

export async function GET(_req: Request, { params }: { params: Promise<{ page: string[] }> }) {
  const text = markdownCopy((await params).page.join("/"));
  // The page itself is the one for search results.
  return text ? new Response(text, { headers: { "content-type": "text/markdown; charset=utf-8", "x-robots-tag": "noindex" } }) : new Response("Not found", { status: 404 });
}
