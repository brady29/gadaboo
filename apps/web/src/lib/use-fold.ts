"use client";

import { useCallback, useLayoutEffect, useState } from "react";

/**
 * Whether a side panel is open or folded away. On a wide window the choice is remembered on this device; on a narrow
 * one (`phone`) it starts folded and slides out over the page.
 */
export function useFold(storageKey: string, narrow: string) {
  const [phone, setPhone] = useState(false);
  const [open, setOpen] = useState(true);
  // Before the first paint, so a panel that starts folded never flashes open.
  useLayoutEffect(() => {
    const mq = window.matchMedia(narrow);
    const sync = () => {
      setPhone(mq.matches);
      if (mq.matches) {
        setOpen(false);
        return;
      }
      let saved: string | null = null;
      try {
        saved = localStorage.getItem(storageKey);
      } catch {
        // Storage can be blocked; fall back to open.
      }
      setOpen(saved !== "in");
    };
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, [storageKey, narrow]);
  const set = useCallback(
    (next: boolean) => {
      setOpen(next);
      if (window.matchMedia(narrow).matches) return;
      try {
        localStorage.setItem(storageKey, next ? "out" : "in");
      } catch {
        // Not remembered this time.
      }
    },
    [storageKey, narrow],
  );
  return { phone, open, set };
}
export type Fold = ReturnType<typeof useFold>;

/**
 * Moves the keyboard to an element that is only drawn, or only shown, once this click has been handled. A panel sliding
 * in can't take it on its first frame, so this tries for a few.
 */
export function focusSoon(id: string, frames = 20) {
  requestAnimationFrame(() => {
    const el = document.getElementById(id);
    el?.focus();
    if (frames > 1 && (!el || document.activeElement !== el)) focusSoon(id, frames - 1);
  });
}
