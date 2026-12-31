import Link from "next/link";
import { PublicPage } from "@/components/public/page";
import { publicMetadata } from "@/lib/public/metadata";
import { GUIDES_PAGE, planningGuides } from "@/lib/public/pages";

export const dynamic = "force-static";
export const metadata = publicMetadata(GUIDES_PAGE);

export default function GuidesPage() {
  const guides = planningGuides();
  return (
    <PublicPage title={GUIDES_PAGE.title} trail={[{ name: "Guides", path: GUIDES_PAGE.path }]} width="max-w-5xl">
      <p className="max-w-2xl text-ink-soft">
        {GUIDES_PAGE.description} Looking for how the app works? That&apos;s the <Link href="/guide" className="font-medium text-sky underline underline-offset-2">quick guide</Link>.
      </p>
      {(["Planning together", "Visas and borders"] as const).map((topic) => (
        <section key={topic} className="mt-10">
          <h2 className="title text-2xl">{topic}</h2>
          <ul className="mt-3 grid gap-x-8 sm:grid-cols-2">
            {guides.filter((g) => g.topic === topic).map((g) => (
              <li key={g.slug} className="border-t border-line py-4">
                <Link href={g.path} prefetch={false} className="font-semibold text-ink underline-offset-4 hover:underline">{g.title}</Link>
                <p className="mt-1 text-sm leading-relaxed text-ink-soft">{g.description}</p>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </PublicPage>
  );
}
