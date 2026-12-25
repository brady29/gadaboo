"use client";

import { useSyncExternalStore } from "react";
import { storage } from "./api";

/**
 * Whether clips from YouTube, TikTok and Instagram may play on this device. Their players come from those companies
 * and can set cookies, so nothing is loaded from them until the person says yes. Kept on the device, not the account.
 */
const KEY = "gadaboo.clips";
const listeners = new Set<() => void>();

export const clipsAllowed = () => typeof window !== "undefined" && storage.get(KEY) === "on";

export function allowClips(on: boolean): void {
  storage.set(KEY, on ? "on" : null);
  for (const l of listeners) l();
}

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  window.addEventListener("storage", onChange);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onChange);
  };
}

export const useClipsAllowed = () => useSyncExternalStore(subscribe, clipsAllowed, () => false);
