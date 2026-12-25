import { useSyncExternalStore } from "react";
import type { DraftFile } from "./agent-files";
import type { PendingAnswer } from "./pending-answer";

/**
 * What is going on in each chat with the agent right now: the message being written, its files, and the answer coming
 * in. It lives outside the components so the drawer and the full page show the same thing, and so another chat can be
 * opened while one is answering. Nothing here is saved; the conversation itself is in the query cache.
 */
export interface ChatState {
  draft: string;
  files: readonly DraftFile[];
  /** A line under the message box: why a file was turned away, "Copied". */
  note: string | null;
  pending: PendingAnswer | null;
  error: unknown;
}

const IDLE: ChatState = { draft: "", files: [], note: null, pending: null, error: null };
const chats = new Map<string, ChatState>();
const stops = new Map<string, AbortController>();
const listeners = new Set<() => void>();

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** Per account too, so signing in as someone else on this device doesn't show the last person's draft. */
export const chatStateKey = (userId: string, tripId: string, chatId: string) => `${userId}/${tripId}/${chatId}`;

export const chatState = (key: string): ChatState => chats.get(key) ?? IDLE;

export function setChatState(key: string, patch: Partial<ChatState>) {
  chats.set(key, { ...chatState(key), ...patch });
  for (const listener of listeners) listener();
}

export const useChatState = (key: string): ChatState =>
  useSyncExternalStore(
    subscribe,
    () => chatState(key),
    () => IDLE,
  );

/** Marks a chat as answering, and gives the signal that stops it. */
export function startAnswer(key: string): AbortController {
  const controller = new AbortController();
  stops.set(key, controller);
  return controller;
}
export function endAnswer(key: string, controller: AbortController) {
  if (stops.get(key) === controller) stops.delete(key);
}

/** Stops the answer coming into one chat, or into every chat. */
export function stopAnswer(key?: string) {
  if (key !== undefined) return stops.get(key)?.abort();
  for (const controller of stops.values()) controller.abort();
}
