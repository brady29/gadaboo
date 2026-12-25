import Link from "next/link";
import type { ReactNode } from "react";
import { breadcrumbLd, type JsonLd as Data } from "@/lib/public/json-ld";
import { BoardHeader } from "../shell";
import { PublicFooter } from "./footer";
import { JsonLd } from "./json-ld";

/** A public page: the board with its title, the trail back, the content and the footer. */
export function PublicPage({
  title,
  doc,
  intro,
  trail,
  data = [],
  width = "max-w-3xl",
  children,
}: {
  title: string;
  /** The tab's words, when they aren't the title: the same as the page's metadata title. */
  doc?: string;
  intro?: ReactNode;
  /** The pages above this one and this one, home left out. */
  trail: readonly { name: string; path: string }[];
  data?: readonly Data[];
  width?: string;
  children: ReactNode;
}) {
  const above = trail.slice(0, -1);
  return (
    <>
      <JsonLd data={[breadcrumbLd(trail), ...data]} />
      <BoardHeader title={title} doc={doc ?? title} width={width} meta={intro ? <span className="font-sans text-sm text-amber-soft">{intro}</span> : undefined} />
      <main className={`mx-auto ${width} px-4 py-6 sm:px-6 sm:py-8`}>
        {above.length ? (
          <nav aria-label="Breadcrumb" className="mb-5 text-sm text-ink-soft">
            {above.map((t) => (
              <Link key={t.path} href={t.path} className="underline-offset-4 hover:text-ink hover:underline">
                ← {t.name}
              </Link>
            ))}
          </nav>
        ) : null}
        {children}
      </main>
      <PublicFooter width={width} />
    </>
  );
}
