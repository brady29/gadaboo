import { createHash } from "node:crypto";
import type { GraphClient } from "../db/graph";
import { cypher } from "./queries";

/** What a deleted account is remembered by: enough to refuse its old tokens, and not the id itself. */
export const deletedKey = (userId: string) => createHash("sha256").update(`deleted:${userId}`).digest("hex");

/** The steps of deleting an account (services/account.ts puts them in order). */
export function accountRepository(db: GraphClient) {
  const run = async (name: string, params: Record<string, unknown>) => void (await db.query(cypher(name, db.dialect), params));
  return {
    passBookings: (tripId: string, userId: string, toId: string) => run("account/bookings", { tripId, userId, toId }),
    unassign: (userId: string) => run("account/unassign", { userId, quoted: JSON.stringify(userId) }),
    /** Their address, handle and name on what they sent to a trip or accepted there, and in the chat's own lines. */
    async forgetNames(tripId: string, userId: string, email: string | null): Promise<void> {
      await run("account/inbox", { tripId, userId, email });
      await run("account/applied-by", { tripId, userId });
      await run("account/chat-lines", { tripId, userId });
    },
    /** Records about them, and their id wherever a trip that stays still has it. */
    async forgetIds(userId: string): Promise<void> {
      const params = { userId, quoted: JSON.stringify(userId) };
      for (const name of ["account/shown", "account/notices", "account/changesets", "account/mentions", "account/vote-round"]) await run(name, params);
    },
    /** Files that were only theirs: chat photos, not documents the group shares. */
    files: async (userId: string) => (await db.query<{ id: string }>(cypher("account/files", db.dialect), { userId })).map((r) => r.id),
    remove: (userId: string) => run("account/delete", { userId, hash: deletedKey(userId), at: Math.floor(Date.now() / 1000) }),
  };
}
