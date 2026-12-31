import type { ClientStep } from "@gadaboo/contracts";
import { API_URL } from "./api";

/** A browser that asks not to be tracked (Do Not Track, Global Privacy Control) isn't counted, even without a name. */
export function mayCount(nav: { doNotTrack?: string | null; globalPrivacyControl?: boolean } = navigator): boolean {
  return nav.doNotTrack !== "1" && nav.globalPrivacyControl !== true;
}

const counted = new Set<ClientStep>();

/**
 * Adds one to today's count for a step ("visit", "demo_started", "draft_made"), once each time the app is opened.
 * Only the step is sent: no cookie, account, address or page. It never throws and nothing waits for it.
 */
export function countStep(step: ClientStep): void {
  if (typeof window === "undefined" || counted.has(step) || !mayCount()) return;
  counted.add(step);
  void fetch(`${API_URL}/funnel`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ step }),
    credentials: "omit",
    keepalive: true,
  }).catch(() => undefined);
}
