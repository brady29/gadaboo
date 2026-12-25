"use client";

import type { AgentChat, AgentChatList, RenameChatBody, TripListItem } from "@gadaboo/contracts";
import { agentChatId } from "@gadaboo/contracts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { api } from "./api";
import { useAuth } from "./auth";
import { keys } from "./query-keys";

/** The agent's full page: one chat, or (without an id) the trip's latest. */
export const agentHref = (tripId: string, chatId?: string) => `/trips/${tripId}/agent${chatId ? `/${chatId}` : ""}`;
/** Whether an address is the agent's full page, which has its own menu. */
export const agentPath = (path: string) => /^\/trips\/[^/]+\/agent(\/|$)/.test(path);

/** The trip and chat an address of that page names. A chat id the API wouldn't take counts as none. */
export function openChat(path: string): { tripId: string; chatId: string | null } {
  const [, tripId = "", chatId] = path.match(/^\/trips\/([^/]+)\/agent(?:\/([^/]+))?/) ?? [];
  return { tripId, chatId: chatId && agentChatId.safeParse(chatId).success ? chatId : null };
}

/** An id for a chat that starts now. The API keeps it with the first question, so an empty chat leaves nothing behind. */
export function newChatId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  return [...bytes].map((b) => (b % 36).toString(36)).join("");
}

export interface ListedChat extends AgentChat {
  /** Open, with nothing asked in it yet. */
  unsaved?: boolean;
}
export interface ChatGroup {
  trip: TripListItem;
  chats: ListedChat[];
}

/** The chat list: each trip with its chats, the latest first. The open chat shows before anything is asked in it. */
export function groupChats(trips: readonly TripListItem[], chats: readonly AgentChat[], open: { tripId: string; chatId: string | null }): ChatGroup[] {
  return trips
    .filter((t) => !t.archivedAt || t.id === open.tripId)
    .map((trip) => {
      const mine: ListedChat[] = chats.filter((c) => c.tripId === trip.id);
      const { chatId } = open;
      if (trip.id === open.tripId && chatId && !mine.some((c) => c.id === chatId)) mine.unshift({ id: chatId, tripId: trip.id, title: "New chat", updatedAt: "", unsaved: true });
      return { trip, chats: mine };
    });
}

export const useAgentChats = () => {
  const ready = useAuth().status === "signedIn";
  return useQuery({ queryKey: keys.agentChats, queryFn: () => api<AgentChatList>("/assistant/chats"), enabled: ready, select: (d) => d.chats });
};

/** Rename and delete, with the list and the cached chat kept in step. */
export function useChatEdits() {
  const qc = useQueryClient();
  const path = (c: Pick<AgentChat, "id" | "tripId">) => `/trips/${c.tripId}/assistant/chats/${c.id}`;
  const rename = useCallback(
    async (chat: AgentChat, title: string) => {
      const body: RenameChatBody = { title };
      const saved = await api<AgentChat>(path(chat), { method: "PATCH", body });
      qc.setQueryData<AgentChatList>(keys.agentChats, (old) => old && { chats: old.chats.map((c) => (c.id === saved.id && c.tripId === saved.tripId ? saved : c)) });
    },
    [qc],
  );
  const remove = useCallback(
    async (chat: AgentChat) => {
      await api(path(chat), { method: "DELETE" });
      qc.setQueryData<AgentChatList>(keys.agentChats, (old) => old && { chats: old.chats.filter((c) => c.id !== chat.id || c.tripId !== chat.tripId) });
      // The drawer opens the latest chat, which this may have been. The page leaves a deleted chat before it is dropped.
      qc.removeQueries({ queryKey: keys.agentChat(chat.tripId, "latest") });
    },
    [qc],
  );
  return { rename, remove };
}
