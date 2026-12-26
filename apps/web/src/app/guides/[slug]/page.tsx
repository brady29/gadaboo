import { longDate } from "@gadaboo/rules";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PublicPage } from "@/components/public/page";
import { Prose } from "@/components/public/prose";
import { buttonLinkClass } from "@/components/static";
import { GUIDE_AI_LABEL } from "@/content/types";
import { articleLd } from "@/lib/public/json-ld";
import { publicMetadata } from "@/lib/public/metadata";
import { planningGuide, planningGuides } from "@/lib/public/pages";

export const dynamic = "force-static";
export const dynamicParams = false;
export const generateStaticParams = () => planningGuides().map((g) => ({ slug: g.slug }));

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const guide = planningGuide((await params).slug);
  return guide ? publicMetadata({ ...guide, type: "article" }) : {};
}

export default async function PlanningGuidePage({ params }: Props) {
  const guide = planningGuide((await params).slug);
  if (!guide) notFound();
  const more = planningGuides().filter((g) => g.topic === guide.topic && g.slug !== guide.slug).slice(0, 3);
  return (
    <PublicPage title={guide.title} trail={[{ name: "Guides", path: "/guides" }, { name: guide.title, path: guide.path }]} data={[articleLd(guide)]}>
      <p className="text-lg leading-relaxed text-ink">{guide.description}</p>
      <p className="mb-6 mt-3 text-sm text-ink-faint" data-testid="ai-label">{GUIDE_AI_LABEL} Updated {longDate(guide.updated)}.</p>
      <Prose markdown={guide.markdown} />
      <div className="mt-10 rounded-2xl border border-line bg-card p-5">
        <h2 className="title text-xl">Start with a draft</h2>
        <p className="mt-1 text-ink-soft">Tell Gadaboo where and when, and show your group a route they can argue with.</p>
        <Link href="/#start" className={`mt-4 ${buttonLinkClass}`}>Draft our route</Link>
      </div>
      {more.length ? (
        <section className="mt-10">
          <h2 className="font-semibold">Read next</h2>
          <ul className="mt-2 space-y-2">
            {more.map((g) => <li key={g.slug}><Link href={g.path} prefetch={false} className="text-sky underline-offset-4 hover:underline">{g.title}</Link></li>)}
          </ul>
        </section>
      ) : null}
    </PublicPage>
  );
}
