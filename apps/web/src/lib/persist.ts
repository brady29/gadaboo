"use client";

import { dehydrate, hydrate, type DehydratedState, type Query, type QueryClient } from "@tanstack/react-query";
import { offlineStore } from "./offline-store";

/**
 * Keeps the API answers this account has seen on the device, so the trip
 * still opens without a connection: on hotel Wi-Fi that drops, on a train, or
 * where the API can't be reached at all. Saved per account and forgotten on
 * sign-out.
 */

/** Answers that are too big, too personal to a moment, or useless offline. */
const SKIP = new Set(["search", "suggestions", "travel-options", "path", "cities", "invite", "graph"]);
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_BYTES = 8 * 1024 * 1024;

export const cacheKey = (userId: string) => `queries:${userId}`;

/**
 * The shape of the saved answers. Raise it in any release that changes what an answer under an existing query key
 * looks like: a copy saved under another version is not read back, so a page is never handed the old shape (the
 * taste chart crashed on exactly that once). Raising it costs each device its saved copy, once, until the next visit
 * saves a new one; expenses waiting to be sent are kept apart and never lost.
 *
 * Copies saved before versions existed carry none and count as version 1, the shape they were saved in.
 */
export const CACHE_VERSION = 1;

type Saved = { savedAt: number; version?: number; state: DehydratedState };

/** The saved copy, if there is one in this release's shape. */
async function readSaved(userId: string): Promise<Saved | null> {
  const saved = await offlineStore.get<Saved>(cacheKey(userId));
  if (!saved?.state) return null;
  return (saved.version ?? 1) === CACHE_VERSION ? saved : null;
}

export function shouldPersist(query: Pick<Query, "queryKey" | "state">, now = Date.now()): boolean {
  const head = query.queryKey[0];
  if (typeof head !== "string" || SKIP.has(head)) return false;
  return query.state.status === "success" && now - query.state.dataUpdatedAt < MAX_AGE_MS;
}

/** The saved answers, newest first, cut to fit the size limit (big activity pages go first). */
export function snapshot(client: QueryClient, now = Date.now()): DehydratedState {
  const state = dehydrate(client, { shouldDehydrateQuery: (q) => shouldPersist(q, now), shouldDehydrateMutation: () => false });
  let size = JSON.stringify(state).length;
  if (size <= MAX_BYTES) return state;
  const queries = [...state.queries].sort((a, b) => b.state.dataUpdatedAt - a.state.dataUpdatedAt);
  while (queries.length && size > MAX_BYTES) {
    const dropped = queries.pop()!;
    size -= JSON.stringify(dropped).length;
  }
  return { ...state, queries };
}

export async function restore(client: QueryClient, userId: string): Promise<{ savedAt: number } | null> {
  const saved = await readSaved(userId);
  if (!saved) return null;
  // hydrate never overwrites newer answers already in the cache.
  hydrate(client, saved.state);
  return { savedAt: saved.savedAt };
}

/**
 * Combine what's saved with a new snapshot, keeping the newer answer for each
 * query. Several tabs (and the hidden frames that save a trip for offline)
 * write to the same place, so none may wipe out what another saved.
 */
export function mergeStates(saved: DehydratedState | undefined, next: DehydratedState, now = Date.now()): DehydratedState {
  const byHash = new Map<string, DehydratedState["queries"][number]>();
  for (const q of saved?.queries ?? []) if (now - q.state.dataUpdatedAt < MAX_AGE_MS) byHash.set(q.queryHash, q);
  for (const q of next.queries) {
    const old = byHash.get(q.queryHash);
    if (!old || old.state.dataUpdatedAt <= q.state.dataUpdatedAt) byHash.set(q.queryHash, q);
  }
  const queries = [...byHash.values()].sort((a, b) => b.state.dataUpdatedAt - a.state.dataUpdatedAt);
  let size = JSON.stringify(queries).length;
  while (queries.length && size > MAX_BYTES) size -= JSON.stringify(queries.pop()).length;
  return { mutations: [], queries };
}

/** Save now and whenever answers change (at most every two seconds). Returns the unsubscribe. */
export function startPersisting(client: QueryClient, userId: string): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const save = async () => {
    timer = null;
    // A copy in another version's shape is replaced, not merged into.
    const saved = await readSaved(userId);
    const next: Saved = { savedAt: Date.now(), version: CACHE_VERSION, state: mergeStates(saved?.state, snapshot(client)) };
    await offlineStore.set(cacheKey(userId), next);
  };
  const unsubscribe = client.getQueryCache().subscribe((event) => {
    if (event.type !== "updated" || event.action.type !== "success") return;
    if (!timer) timer = setTimeout(() => void save(), 2000);
  });
  const onHide = () => document.visibilityState === "hidden" && void save();
  document.addEventListener("visibilitychange", onHide);
  return () => {
    unsubscribe();
    document.removeEventListener("visibilitychange", onHide);
    if (timer) clearTimeout(timer);
  };
}

/**
 * Forget this device's saved answers and pages (signing out). Expenses recorded offline and not sent yet stay in
 * their outbox (per account), so they go out the next time that account signs in here.
 */
export async function forgetDevice(): Promise<void> {
  await offlineStore.clearExcept("outbox:");
  try {
    navigator.serviceWorker?.controller?.postMessage({ type: "trippr:clear" });
  } catch {
    /* no service worker */
  }
}
