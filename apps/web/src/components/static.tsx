import type { ReactNode } from "react";

/**
 * Pieces with no state or handlers, usable from Server Components without sending any JavaScript (ui.tsx, a client
 * module, re-exports them for client components).
 */

export function Tag({ children, tone = "plain" }: { children: ReactNode; tone?: "plain" | "amber" | "dark" | "board" }) {
  const tones = {
    plain: "bg-paper-2 text-ink-soft",
    amber: "bg-mark/25 text-ink",
    dark: "bg-board text-amber",
    /** For use on the dark departure board. */
    board: "border border-amber/40 text-amber",
  };
  return <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ${tones[tone]}`}>{children}</span>;
}

export function Panel({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="rounded-2xl border border-line bg-card p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-ink">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

/** A link that looks like the primary button, for pages drawn on the server (ui.tsx's ButtonLink is a client component). */
export const buttonLinkClass =
  "inline-flex h-11 items-center justify-center rounded-lg border border-accent bg-accent px-5 text-sm font-semibold text-on-accent hover:border-accent-hover hover:bg-accent-hover";

/**
 * A panel that opens on a tap: a heading and one line that says what is inside, so the page reads without opening it.
 * `open` starts it open, for something that needs looking at.
 */
export function Fold({ title, line, children, open = false, badge, testId }: { title: string; line: ReactNode; children: ReactNode; open?: boolean; badge?: ReactNode; testId?: string }) {
  return (
    <details className="group rounded-2xl border border-line bg-card" open={open} data-testid={testId}>
      <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 rounded-2xl px-4 py-3 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold text-ink">{title}</h3>
          <span className="block text-xs leading-snug text-ink-soft">{line}</span>
        </span>
        {badge}
        <svg viewBox="0 0 16 16" className="size-4 shrink-0 text-ink-faint transition-transform group-open:rotate-180" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
          <path d="m4 6 4 4 4-4" />
        </svg>
      </summary>
      <div className="border-t border-line px-4 py-4">{children}</div>
    </details>
  );
}
