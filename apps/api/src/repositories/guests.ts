import type { Me, Role } from "@gadaboo/contracts";
import type { GraphClient } from "../db/graph";
import { cypher } from "./queries";
import { num } from "./util";

/**
 * Guest accounts (spec feature 2): (:User {id: "guest_...", guest: true, createdAt, lastSeenAt}). Moving one to a
 * real account re-points what hangs off it; the trip-level data (memberships, expenses) is moved by the service.
 */
export function guestsRepository(db: GraphClient) {
  const q = (name: string) => cypher(name, db.dialect);
  const read = { readOnly: true };
  const count = async (name: string, params: Record<string, unknown>) => num((await db.query<{ n: unknown }>(q(name), params))[0]?.n);
  return {
    async create(id: string, name: string, now: string): Promise<Me> {
      const [row] = await db.query<{ id: string; name: string; email: string | null; createdAt: string }>(q("guests/create"), { id, name, now });
      return { id: row!.id, name: row!.name, email: row!.email ?? null, guest: true, guestSince: row!.createdAt };
    },
    async ownedTrips(userId: string): Promise<number> {
      return num((await db.query<{ n: unknown }>(q("guests/owned-trips"), { userId }, read))[0]?.n);
    },
    /** The guest's trips, their role on each, and how many other people are on it. */
    async trips(guestId: string): Promise<{ id: string; role: Role; others: number }[]> {
      const rows = await db.query<{ id: string; role: Role; others: unknown }>(q("guests/trips"), { guestId }, read);
      return rows.map((r) => ({ id: String(r.id), role: r.role, others: num(r.others) }));
    },
    moveVotes: (guestId: string, userId: string) => count("guests/move-votes", { guestId, userId }),
    moveAnswers: (guestId: string, userId: string) => count("guests/move-answers", { guestId, userId }),
    moveVoting: (guestId: string, userId: string) => count("guests/move-voting", { guestId, userId }),
    moveWrites: (guestId: string, userId: string) => count("guests/move-writes", { guestId, userId }),
    moveMade: (guestId: string, userId: string) => count("guests/move-made", { guestId, userId }),
    movePush: (guestId: string, userId: string) => count("guests/move-push", { guestId, userId }),
    async moveCreatedBy(guestId: string, userId: string): Promise<number> {
      await count("guests/edited-by", { guestId, userId });
      return count("guests/created-by", { guestId, userId });
    },
    moveTodos: (guestId: string, userId: string) =>
      count("guests/todos", { guestId, userId, guestQuoted: JSON.stringify(guestId), userQuoted: JSON.stringify(userId) }),
    moveProfile: async (guestId: string, userId: string) => void (await db.query(q("guests/profile"), { guestId, userId })),
    movePacking: (guestId: string, userId: string) => count("guests/packing", { guestId, userId }),
    moveCanSee: (guestId: string, userId: string) => count("guests/can-see", { guestId, userId }),
    moveShown: (guestId: string, userId: string) => count("guests/shown", { guestId, userId }),
    moveSaved: (guestId: string, userId: string) => count("guests/move-saved", { guestId, userId }),
    moveWatches: (guestId: string, userId: string) => count("guests/move-watches", { guestId, userId }),
    moveRead: (guestId: string, userId: string) => count("guests/move-read", { guestId, userId }),
    moveMemberSettings: (guestId: string, userId: string) => count("guests/move-member-settings", { guestId, userId }),
    /** Bookings, reports on guides, calendar links, held mail and linked chats. */
    moveOwn: (guestId: string, userId: string) => count("guests/move-own", { guestId, userId }),
    moveMessages: (guestId: string, userId: string) =>
      count("guests/messages", { guestId, userId, guestQuoted: JSON.stringify(guestId), userQuoted: JSON.stringify(userId) }),
    moveNotices: (guestId: string, userId: string) => count("guests/notices", { guestId, userId }),
    /** Where the guest's id is kept besides who made what: changes they undid, towns they added, links they shared. */
    async moveNamed(guestId: string, userId: string): Promise<number> {
      let moved = 0;
      for (const name of ["guests/undone", "guests/towns", "guests/shares"]) moved += await count(name, { guestId, userId });
      return moved;
    },
    /** Username, notification settings and "Ask me first", where the account has none of its own. */
    moveSettings: (guestId: string, userId: string) => count("guests/settings", { guestId, userId }),
    async threads(guestId: string): Promise<{ id: string; tripId: string }[]> {
      const rows = await db.query<{ id: string; tripId: string }>(q("guests/threads"), { guestId }, read);
      return rows.map((r) => ({ id: String(r.id), tripId: String(r.tripId) }));
    },
    async threadExists(id: string): Promise<boolean> {
      return num((await db.query<{ n: unknown }>(q("guests/thread-exists"), { id }, read))[0]?.n) > 0;
    },
    async moveThread(guestId: string, userId: string, oldId: string, newId: string): Promise<void> {
      await db.query(q("guests/move-thread"), { guestId, userId, oldId, newId });
    },
    /** True when the guest's taste quiz went to the account (it had none). */
    async moveTaste(guestId: string, userId: string): Promise<boolean> {
      const [row] = await db.query<{ moved: unknown }>(q("guests/taste"), { guestId, userId });
      return row?.moved === true;
    },
    /** Notes on the guest's trips with a plan still being written which account took them over. */
    async stampClaimed(guestId: string, userId: string, tripIds: string[]): Promise<void> {
      if (tripIds.length) await db.query(q("guests/stamp-claimed"), { guestId, userId, tripIds });
    },
    /** The account that took this trip over from this guest; null when nobody has. */
    async claimedBy(tripId: string, guestId: string): Promise<string | null> {
      const [row] = await db.query<{ userId: string | null }>(q("guests/claimed-by"), { tripId, guestId }, read);
      return row?.userId ?? null;
    },
    /** Takes that note off again, once the plan has ended. */
    async clearClaimed(tripId: string, guestId: string): Promise<void> {
      await db.query(q("guests/clear-claimed"), { tripId, guestId });
    },
    /** Deletes the guest node with what only they had (agent threads, browsers, calendar links, held mail). Only ever a guest. */
    async remove(guestId: string): Promise<void> {
      await db.query(q("guests/delete"), { guestId });
    },
    /** Guests not seen since `before` (an ISO time), oldest ids first. */
    async stale(before: string, limit = 200): Promise<string[]> {
      const rows = await db.query<{ id: string }>(q("guests/stale"), { before, limit }, read);
      return rows.map((r) => String(r.id));
    },
  };
}

export type GuestsRepository = ReturnType<typeof guestsRepository>;
