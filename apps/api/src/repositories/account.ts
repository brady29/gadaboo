import type { GraphClient } from "../db/graph";
import { cypher } from "./queries";

/** The steps of deleting an account (services/account.ts puts them in order). */
export function accountRepository(db: GraphClient) {
  const run = async (name: string, params: Record<string, unknown>) => void (await db.query(cypher(name, db.dialect), params));
  return {
    passBookings: (tripId: string, userId: string, toId: string) => run("account/bookings", { tripId, userId, toId }),
    unassign: (userId: string) => run("account/unassign", { userId, quoted: JSON.stringify(userId) }),
    forgetSender: (tripId: string, userId: string, email: string | null) => run("account/inbox", { tripId, userId, email }),
    forgetShown: (userId: string) => run("account/shown", { userId }),
    /** Files that were only theirs: chat photos, not documents the group shares. */
    files: async (userId: string) => (await db.query<{ id: string }>(cypher("account/files", db.dialect), { userId })).map((r) => r.id),
    remove: (userId: string) => run("account/delete", { userId }),
  };
}
