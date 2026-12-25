import type { GraphClient } from "../db/graph";
import { cypher } from "./queries";

/** A file Gadaboo keeps for a trip. The bytes live in the uploads bucket (or the local folder) at `path`. */
export interface StoredUpload {
  id: string;
  tripId: string;
  path: string;
  contentType: string;
  bytes: number;
  createdBy: string;
  createdAt: string;
  /**
   * The member's private chat with the agent it was sent in (an AssistantThread's id). Only whoever sent it may open
   * it, and it is deleted with the chat. Null for files the whole trip sees.
   */
  chatId: string | null;
}

export function uploadsRepository(db: GraphClient) {
  const q = (name: string) => cypher(name, db.dialect);
  return {
    async create(file: StoredUpload): Promise<void> {
      await db.query(q("uploads/create"), { ...file });
    },
    async get(id: string): Promise<StoredUpload | null> {
      const [row] = await db.query<StoredUpload>(q("uploads/get"), { id }, { readOnly: true });
      return row ? { ...row, bytes: Number(row.bytes), chatId: row.chatId ?? null } : null;
    },
    /** The files sent in one private chat with the agent. */
    async inChat(chatId: string): Promise<string[]> {
      return (await db.query<{ id: string }>(q("uploads/in-chat"), { chatId }, { readOnly: true })).map((r) => String(r.id));
    },
    async remove(id: string): Promise<void> {
      await db.query(q("uploads/delete"), { id });
    },
  };
}
