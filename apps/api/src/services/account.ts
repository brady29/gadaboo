import type { Repositories } from "../repositories";
import { newId } from "../ids";
import { movePersonInLedger } from "../routes/expenses";
import type { FileStore } from "./uploads";

type Log = { warn(obj: unknown, msg?: string): void };
type Files = Pick<FileStore, "remove"> | null;

/**
 * Takes someone off a trip, with what was only theirs there: their calendar link, their private packing list, and the
 * documents they kept from the group (files included). What they added for everyone stays.
 */
export async function leaveTrip(deps: { repos: Repositories; files: Files }, tripId: string, userId: string, log: Log): Promise<void> {
  const { repos, files } = deps;
  await repos.trips.removeMember(tripId, userId);
  await repos.calendar.remove(userId, tripId);
  await repos.packing.leave(tripId, userId);
  for (const fileId of await repos.documents.leave(tripId, userId)) {
    await files?.remove(fileId).catch((err: unknown) => log.warn({ err: String(err), fileId }, "leaving a trip: a document's file wasn't removed"));
  }
}

export interface DeletedAccount {
  /** Trips deleted, since nobody else was on them. */
  deleted: string[];
  /** Trips that carry on without them. */
  left: string[];
  /** Of those, the ones that have a new owner. */
  passedOn: { tripId: string; to: string }[];
}

/** Who takes over a trip its only owner leaves: an editor before a viewer, then by name. */
export function nextOwner<T extends { id: string; name: string; role: string }>(members: readonly T[]): T | null {
  const rank = (m: T) => (m.role === "owner" ? 0 : m.role === "editor" ? 1 : 2);
  return [...members].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id))[0] ?? null;
}

/**
 * Deletes everything Gadaboo has about someone (DELETE /me). Trips only they are on are deleted. Trips others are on
 * carry on: another owner is made when they were the only one, and what they paid and owe stays under "Former member",
 * so the group's sums don't change. Every step can run again, so a delete cut short is simply sent again. Signing in
 * itself belongs to the sign-in provider and isn't touched.
 */
export async function deleteAccount(
  deps: { repos: Repositories; files: Pick<FileStore, "remove" | "removeTrip"> | null; demoTripId: string | null },
  userId: string,
  email: string | null,
  log: Log,
): Promise<DeletedAccount> {
  const { repos, files } = deps;
  const result: DeletedAccount = { deleted: [], left: [], passedOn: [] };
  for (const trip of await repos.guests.trips(userId)) {
    const others = (await repos.trips.members(trip.id)).filter((m) => m.id !== userId);
    const next = nextOwner(others);
    if (!next && trip.id !== deps.demoTripId) {
      await repos.trips.remove(trip.id);
      await files?.removeTrip(trip.id).catch((err: unknown) => log.warn({ err: String(err), tripId: trip.id }, "account delete: a trip's files weren't removed"));
      result.deleted.push(trip.id);
      continue;
    }
    if (next) {
      if (trip.role === "owner" && next.role !== "owner") {
        await repos.trips.setMemberRole(trip.id, next.id, "owner");
        result.passedOn.push({ tripId: trip.id, to: next.id });
      }
      await repos.account.passBookings(trip.id, userId, next.id);
    }
    await keepSums(repos, trip.id, userId);
    await repos.account.forgetSender(trip.id, userId, email);
    await leaveTrip({ repos, files }, trip.id, userId, log);
    result.left.push(trip.id);
  }
  // Their chat messages go with them below, so the photos in those go too.
  for (const fileId of files ? await repos.account.files(userId) : []) {
    await files?.remove(fileId).catch((err: unknown) => log.warn({ err: String(err), fileId }, "account delete: a photo wasn't removed"));
  }
  await repos.account.unassign(userId);
  await repos.account.forgetShown(userId);
  // Who made an idea or a to-do is only an id by now; it goes too.
  await repos.guests.moveCreatedBy(userId, "deleted");
  await repos.account.remove(userId);
  return result;
}

/** Their part of a trip's expenses moves to a ledger guest with no link to them. */
async function keepSums(repos: Repositories, tripId: string, userId: string): Promise<void> {
  const used = (await repos.expenses.list(tripId)).some((e) => e.paidBy === userId || e.shares.some((s) => s.personId === userId));
  const settings = used ? await repos.expenses.settings(tripId) : null;
  if (!settings) return;
  const id = newId("gu");
  await repos.expenses.saveSettings(tripId, { ...settings, guests: [...settings.guests, { id, name: "Former member", kind: "guest" }] });
  await movePersonInLedger(repos, tripId, userId, id);
}
