import { AGENT_CHAT_TITLE, FIRST_CHAT, type AgentChat, type AssistantTurn } from "@gadaboo/contracts";
import type { GraphClient } from "../db/graph";
import { nowIso } from "../ids";
import { cypher } from "./queries";

/**
 * (:User)-[:ASKED]->(:AssistantThread {id, tripId, title, messagesJson, updatedAt, day, dayCount}).
 * One node per chat, private to that member. `day`/`dayCount` count the questions asked on a trip that day (on its
 * first chat); the daily limit itself is the AI budget's.
 *
 * A chat's node id is made of the trip, the member and the chat's own id, so an id taken from a request can only ever
 * name one of the asking member's chats on that trip. The first chat has no third part: it is the one conversation
 * members had before there were many.
 */
export const threadId = (tripId: string, userId: string, chatId: string) => (chatId === FIRST_CHAT ? `${tripId}:${userId}` : `${tripId}:${userId}:${chatId}`);
/** The chat's own id, from its node id. */
export const chatKey = (tripId: string, userId: string, id: string) => id.slice(threadId(tripId, userId, FIRST_CHAT).length + 1) || FIRST_CHAT;

export interface StoredChat {
  chatId: string;
  title: string | null;
  turns: AssistantTurn[];
}

function parseTurns(json: string | null | undefined): AssistantTurn[] {
  if (!json) return [];
  try {
    const parsed = JSON.parse(json) as unknown;
    return Array.isArray(parsed) ? (parsed as AssistantTurn[]) : [];
  } catch {
    return [];
  }
}

/** A chat's name: its first question (or the file sent without one), on one line, cut at a word. */
export function chatTitle(turns: AssistantTurn[]): string | null {
  const first = turns.find((t) => t.role === "user") ?? turns[0];
  const text = (first?.text || first?.attachments?.[0]?.name || "").replace(/\s+/g, " ").trim();
  if (!text) return null;
  return text.length <= AGENT_CHAT_TITLE ? text : `${text.slice(0, AGENT_CHAT_TITLE - 1).replace(/\s+\S*$/, "")}…`;
}
const UNNAMED = "Chat";

interface ThreadRow {
  id: string;
  title?: string | null;
  messagesJson?: string | null;
}

export function assistantRepository(db: GraphClient) {
  const q = (name: string) => cypher(name, db.dialect);
  const read = { readOnly: true };
  const stored = (tripId: string, userId: string, row: ThreadRow): StoredChat => {
    const turns = parseTurns(row.messagesJson);
    return { chatId: chatKey(tripId, userId, row.id), title: row.title ?? chatTitle(turns), turns };
  };

  return {
    /** The member's chats on one trip, the latest first. Empty ones are left out. */
    async onTrip(userId: string, tripId: string): Promise<StoredChat[]> {
      const rows = await db.query<{ thread: ThreadRow }>(q("assistant/threads"), { userId, tripId }, read);
      return rows.map((r) => stored(tripId, userId, r.thread));
    },

    /** One chat, or without an id the latest on the trip; empty when nothing is in it yet. */
    async chat(userId: string, tripId: string, chatId?: string): Promise<StoredChat> {
      if (!chatId) return (await this.onTrip(userId, tripId))[0] ?? { chatId: FIRST_CHAT, title: null, turns: [] };
      const [row] = await db.query<{ thread: ThreadRow | null }>(q("assistant/thread-get"), { id: threadId(tripId, userId, chatId) }, read);
      return row?.thread ? stored(tripId, userId, row.thread) : { chatId, title: null, turns: [] };
    },

    /** Every chat on the trips the member is on, the latest first. */
    async all(userId: string): Promise<AgentChat[]> {
      const rows = await db.query<ThreadRow & { tripId: string; updatedAt: string | null }>(q("assistant/chats"), { userId }, read);
      return rows.map((r) => ({
        id: chatKey(r.tripId, userId, r.id),
        tripId: r.tripId,
        title: r.title ?? chatTitle(parseTurns(r.messagesJson)) ?? UNNAMED,
        updatedAt: r.updatedAt ?? "",
      }));
    },

    /** Counts one question (creating the first chat if needed); returns today's count on this trip. */
    async count(userId: string, tripId: string, day: string): Promise<number> {
      const [row] = await db.query<{ count: number }>(q("assistant/count"), { id: threadId(tripId, userId, FIRST_CHAT), userId, tripId, day, now: nowIso() });
      return Number(row?.count ?? 0);
    },

    /** The member's "Ask me first" setting; off unless they turned it on. */
    async askFirst(userId: string): Promise<boolean> {
      const [row] = await db.query<{ askFirst: unknown }>(q("assistant/settings-get"), { userId }, read);
      return row?.askFirst === true;
    },

    async setAskFirst(userId: string, askFirst: boolean): Promise<void> {
      await db.query(q("assistant/settings-set"), { userId, askFirst });
    },

    /**
     * Changes a chat's turns on top of whatever is stored now. `change` gets the stored turns and gives the new ones,
     * or null to leave them; it runs again when someone else wrote to the chat in between, so it must only work the
     * turns out. `added`: something new was said in it, which makes it the latest. Null when nothing was saved. A chat
     * deleted meanwhile reads as empty: give null for that, or it starts over.
     */
    async update(
      userId: string,
      tripId: string,
      chatId: string,
      change: (turns: AssistantTurn[]) => AssistantTurn[] | null | Promise<AssistantTurn[] | null>,
      { added = false }: { added?: boolean } = {},
    ): Promise<AssistantTurn[] | null> {
      const id = threadId(tripId, userId, chatId);
      for (let tries = 0; tries < 10; tries++) {
        const [row] = await db.query<{ thread: ThreadRow | null }>(q("assistant/thread-get"), { id }, read);
        const before = row?.thread?.messagesJson ?? "[]";
        const next = await change(parseTurns(before));
        if (!next) return null;
        const params = { id, userId, messagesJson: JSON.stringify(next), title: chatTitle(next), now: nowIso() };
        const saved =
          before === "[]"
            ? await db.query(q("assistant/thread-save"), { ...params, tripId })
            : await db.query(q("assistant/thread-update"), { ...params, before, touch: added });
        if (saved.length) return next;
      }
      throw new Error("The chat kept changing while it was being saved");
    },

    /** Null when the member has no such chat. */
    async rename(userId: string, tripId: string, chatId: string, title: string): Promise<AgentChat | null> {
      const [row] = await db.query<{ updatedAt: string | null }>(q("assistant/thread-rename"), { userId, id: threadId(tripId, userId, chatId), title });
      return row ? { id: chatId, tripId, title, updatedAt: row.updatedAt ?? "" } : null;
    },

    /** False when the member has no such chat. */
    async remove(userId: string, tripId: string, chatId: string): Promise<boolean> {
      return (await db.query(q("assistant/thread-delete"), { userId, id: threadId(tripId, userId, chatId) })).length > 0;
    },
  };
}

export type AssistantRepository = ReturnType<typeof assistantRepository>;
