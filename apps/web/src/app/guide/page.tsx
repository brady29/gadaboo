import Link from "next/link";
import { GUIDE_INTRO, SECTIONS, WORDS } from "@/components/public/quick-guide";
import { PublicFooter } from "@/components/public/footer";
import { JsonLd } from "@/components/public/json-ld";
import { BoardHeader } from "@/components/shell";
import { breadcrumbLd } from "@/lib/public/json-ld";
import { publicMetadata } from "@/lib/public/metadata";

export const metadata = publicMetadata({
  title: "Quick guide",
  description: "How Gadaboo works in about three minutes: start a trip, let it draft a route, invite the group, vote, book and split the costs.",
  path: "/guide",
});

export default function GuidePage() {
  return (
    <>
      <JsonLd data={breadcrumbLd([{ name: "Quick guide", path: "/guide" }])} />
      <BoardHeader title="Quick guide" width="max-w-3xl" />
      <main className="mx-auto max-w-3xl space-y-6 px-4 py-6 sm:px-6">
        <section className="rounded-2xl border border-line bg-card p-4 sm:p-5">
          <p className="text-[15px] leading-relaxed">
            {GUIDE_INTRO}
          </p>
          <nav aria-label="On this page" className="mt-3 flex flex-wrap gap-1.5">
            {SECTIONS.map((s, i) => (
              <a key={s.id} href={`#${s.id}`} className="rounded-full border border-line px-2.5 py-1 text-xs hover:border-ink-faint">
                {i + 1}. {s.title}
              </a>
            ))}
          </nav>
        </section>

        <ol className="space-y-4">
          {SECTIONS.map((s, i) => (
            <li key={s.id} id={s.id} className="scroll-mt-4 rounded-2xl border border-line bg-card p-4 sm:p-5">
              <h2 className="flex items-center gap-2.5 text-base font-semibold">
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-board font-mono text-xs text-amber">{i + 1}</span>
                {s.title}
              </h2>
              <div className="mt-2 space-y-2 text-sm leading-relaxed text-ink-soft [&_b]:text-ink">{s.body}</div>
            </li>
          ))}
        </ol>

        <section className="rounded-2xl border border-line bg-card p-4 sm:p-5" aria-labelledby="words">
          <h2 id="words" className="text-base font-semibold">
            Words you&apos;ll see
          </h2>
          <dl className="mt-2 divide-y divide-line text-sm">
            {WORDS.map(([w, d]) => (
              <div key={w} className="grid gap-1 py-2 sm:grid-cols-[8rem_1fr]">
                <dt className="font-medium">{w}</dt>
                <dd className="text-ink-soft">{d}</dd>
              </div>
            ))}
          </dl>
        </section>

        <p className="text-center text-sm">
          <Link href="/" className="inline-flex h-10 items-center rounded-lg border border-accent bg-accent px-3.5 font-medium text-on-accent hover:bg-accent-hover">
            Go to my trips
          </Link>
        </p>
      </main>
      <PublicFooter width="max-w-3xl" />
    </>
  );
}
