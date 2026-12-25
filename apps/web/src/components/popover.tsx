"use client";

import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { CheckIcon } from "./icons";

const LOOK = {
  board: "border-board-3 bg-board-2 text-amber-soft",
  card: "border-line bg-card text-ink",
};

/**
 * A small menu that opens beside its button (or, with `under`, below it, or above where there is no room); fixed so
 * a scrolling parent can't clip it. The arrow keys move between its items.
 */
export function Popover({
  anchor,
  onClose,
  label,
  children,
  align = "top",
  under = false,
  tone = "board",
}: {
  anchor: HTMLElement | null;
  onClose: () => void;
  label: string;
  children: ReactNode;
  align?: "top" | "bottom";
  under?: boolean;
  /** `board` on the black menu, `card` on a page. */
  tone?: keyof typeof LOOK;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top?: number; bottom?: number } | null>(null);
  useEffect(() => {
    if (!anchor) return;
    const r = anchor.getBoundingClientRect();
    if (under) {
      const left = Math.max(8, Math.min(r.left, window.innerWidth - 272));
      setPos(r.bottom > window.innerHeight * 0.6 ? { left, bottom: window.innerHeight - r.top + 4 } : { left, top: r.bottom + 4 });
    } else {
      const left = Math.min(r.right + 8, window.innerWidth - 272);
      setPos(align === "top" ? { left, top: Math.max(8, r.top) } : { left, bottom: Math.max(8, window.innerHeight - r.bottom) });
    }
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node) && !anchor.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        // Only this menu closes, not the drawer or list it was opened from.
        e.stopImmediatePropagation();
        onClose();
        anchor.focus();
        return;
      }
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      const items = [...(ref.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]') ?? [])];
      if (!items.length) return;
      e.preventDefault();
      const at = items.indexOf(document.activeElement as HTMLElement);
      items[(at + (e.key === "ArrowDown" ? 1 : at < 0 ? 0 : -1) + items.length) % items.length]!.focus();
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [anchor, align, onClose, under]);
  const shown = Boolean(pos);
  useLayoutEffect(() => {
    if (shown && under) ref.current?.querySelector<HTMLElement>('[role^="menuitem"]')?.focus({ preventScroll: true });
  }, [shown, under]);
  if (!pos) return null;
  return (
    <div
      ref={ref}
      role="menu"
      aria-label={label}
      // It opens to the right of its button, so it grows out of that side.
      style={{ ...pos, ["--grow-from" as string]: pos.top !== undefined ? "top left" : "bottom left" }}
      className={`grow-in fixed z-[60] max-h-[80dvh] w-64 overflow-y-auto rounded-xl border p-1.5 text-sm shadow-2xl ${LOOK[tone]}`}
    >
      {children}
    </div>
  );
}

/** One choice in a `card` menu: its name, a line of help, and a check when it is the one in use. */
export function MenuChoice({
  children,
  help,
  on,
  danger = false,
  href,
  onPick,
}: {
  children: ReactNode;
  help?: string;
  /** Set for a choice among several; left out for a plain action. */
  on?: boolean;
  danger?: boolean;
  href?: string;
  onPick: () => void;
}) {
  const className = `flex min-h-11 w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left leading-snug hover:bg-paper-2 focus-visible:bg-paper-2 ${danger ? "text-err" : ""}`;
  const inside = (
    <>
      <span className="min-w-0 flex-1">
        <span className="block truncate">{children}</span>
        {help ? <span className="block text-xs text-ink-soft">{help}</span> : null}
      </span>
      {on ? <CheckIcon className="h-4 w-4 shrink-0" /> : null}
    </>
  );
  if (href)
    return (
      <Link href={href} role="menuitem" aria-current={on ? "true" : undefined} onClick={onPick} className={className}>
        {inside}
      </Link>
    );
  return (
    <button type="button" role={on === undefined ? "menuitem" : "menuitemradio"} aria-checked={on} onClick={onPick} className={className}>
      {inside}
    </button>
  );
}
