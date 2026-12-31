import { longDate } from "@gadaboo/rules";
import type { ContentPage } from "@/content/types";
import { PublicPage } from "./page";
import { Prose } from "./prose";

/** One of the site's own written pages (content/site-pages.ts). */
export function WrittenPage({ page }: { page: ContentPage }) {
  return (
    <PublicPage title={page.title} trail={[{ name: page.title, path: page.path }]}>
      <Prose markdown={page.markdown} />
      <p className="mt-10 border-t border-line pt-4 text-sm text-ink-faint">Updated {longDate(page.updated)}</p>
    </PublicPage>
  );
}
