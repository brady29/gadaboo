import type { GuideInline } from "@gadaboo/rules";
import Link from "next/link";
import { Fragment, type ReactNode } from "react";
import { parseProse, proseHref } from "@/lib/public/prose";
import { slugify } from "@/lib/public/slug";

const LINK = "font-medium text-sky underline underline-offset-2 hover:no-underline";

function Inline({ pieces }: { pieces: readonly GuideInline[] }): ReactNode {
  return pieces.map((p, i) => {
    if (p.kind === "text") return <Fragment key={i}>{p.text}</Fragment>;
    if (p.kind === "strong") return <strong key={i} className="font-semibold text-ink"><Inline pieces={p.children} /></strong>;
    if (p.kind === "em") return <em key={i}><Inline pieces={p.children} /></em>;
    if (p.kind === "mention") return <Fragment key={i}>{p.label}</Fragment>;
    const { href, internal } = proseHref(p.href);
    return internal ? (
      <Link key={i} href={href} prefetch={false} className={LINK}>{p.text}</Link>
    ) : (
      <a key={i} href={href} className={LINK}>{p.text}</a>
    );
  });
}

const words = (pieces: readonly GuideInline[]): string => pieces.map((p) => (p.kind === "mention" ? p.label : "text" in p ? p.text : words(p.children))).join("");

/** The site's own Markdown as a page's text. Never for anything a visitor or member typed. */
export function Prose({ markdown }: { markdown: string }) {
  return (
    <div className="space-y-4 text-base leading-relaxed text-ink-soft [overflow-wrap:anywhere]">
      {parseProse(markdown).map((b, i) => {
        if (b.kind === "heading") {
          return b.level === 2 ? (
            <h2 key={i} id={slugify(words(b.inline))} className="title scroll-mt-6 pt-5 text-2xl leading-tight text-ink"><Inline pieces={b.inline} /></h2>
          ) : (
            <h3 key={i} className="pt-2 text-lg font-semibold text-ink"><Inline pieces={b.inline} /></h3>
          );
        }
        if (b.kind === "list") {
          return (
            <ul key={i} className="list-disc space-y-2 pl-5 marker:text-ink-faint">
              {b.items.map((item, j) => <li key={j}><Inline pieces={item} /></li>)}
            </ul>
          );
        }
        if (b.kind === "table") {
          return (
            <div key={i} className="overflow-x-auto rounded-xl border border-line bg-card" tabIndex={0} role="region" aria-label="Table">
              <table className={`w-full text-left text-sm [overflow-wrap:normal] ${b.head.length > 3 ? "min-w-[34rem]" : ""}`}>
                <thead className="border-b border-line text-ink">
                  <tr>{b.head.map((c, j) => <th key={j} scope="col" className="px-3 py-2.5 font-semibold"><Inline pieces={c} /></th>)}</tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {b.rows.map((r, j) => (
                    <tr key={j}>
                      {r.map((c, k) => (k === 0 ? <th key={k} scope="row" className="px-3 py-2.5 align-top font-medium [overflow-wrap:normal] text-ink"><Inline pieces={c} /></th> : <td key={k} className="px-3 py-2.5 align-top"><Inline pieces={c} /></td>))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }
        return <p key={i}><Inline pieces={b.inline} /></p>;
      })}
    </div>
  );
}
