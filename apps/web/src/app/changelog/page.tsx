import { longDate } from "@gadaboo/rules";
import { PublicPage } from "@/components/public/page";
import { CHANGELOG } from "@/content/changelog";
import { publicMetadata } from "@/lib/public/metadata";
import { CHANGELOG_PAGE } from "@/lib/public/pages";

export const dynamic = "force-static";
export const metadata = publicMetadata(CHANGELOG_PAGE);

export default function ChangelogPage() {
  return (
    <PublicPage title={CHANGELOG_PAGE.title} intro={CHANGELOG_PAGE.description} trail={[{ name: CHANGELOG_PAGE.title, path: CHANGELOG_PAGE.path }]}>
      <ol className="space-y-10">
        {CHANGELOG.map((e) => (
          <li key={e.date} className="grid gap-x-8 gap-y-1 sm:grid-cols-[8.5rem_1fr]">
            <time dateTime={e.date} className="pt-1 text-sm text-ink-faint">{longDate(e.date)}</time>
            <div>
              <h2 className="title text-xl leading-tight">{e.title}</h2>
              <ul className="mt-2 list-disc space-y-1.5 pl-5 leading-relaxed text-ink-soft marker:text-ink-faint">
                {e.items.map((i) => <li key={i}>{i}</li>)}
              </ul>
            </div>
          </li>
        ))}
      </ol>
    </PublicPage>
  );
}
