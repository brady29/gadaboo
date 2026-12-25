import type { Repositories } from "../repositories";
import { AppError } from "../errors";
import { newId } from "../ids";
import { movePersonInLedger } from "../routes/expenses";
import type { FileStore } from "./uploads";

type Log = { warn(obj: unknown, msg?: string): void };
type Files = Pick<FileStore, "remove" | "removeTrip"> | null;

/**
 * Deletes a trip with its files. The files go first: once the trip is gone nothing says they were there, so a failure
 * has to stop it while it can still be tried again.
 */
export async function deleteTrip(deps: { repos: Repositories; files: Files }, tripId: string, log: Log): Promise<void> {
  await filesGone(log, () => deps.files?.removeTrip(tripId));
  await deps.repos.trips.remove(tripId);
}

async function filesGone(log: Log, remove: () => Promise<void> | undefined): Promise<void> {
  try {
    await remove();
  } catch (err) {
    log.warn({ err: String(err) }, "files couldn't be deleted");
    throw new AppError(503, "unavailable", "I couldn't delete the files just now, so this isn't finished. Try again in a minute.");
  }
}

/**
 * Takes someone off a trip, with what was only theirs there: their calendar link, their private packing list, and the
 * documents they kept from the group (files first: a file whose document is gone would be open to the whole trip).
 * What they added for everyone stays.
 */
export async function leaveTrip(deps: { repos: Repositories; files: Files }, tripId: string, userId: string, log: Log): Promise<void> {
  const { repos, files } = deps;
  const takeTheirs = async () => {
    for (const fileId of await repos.documents.leaving(tripId, userId)) await filesGone(log, () => files?.remove(fileId));
    for (const fileId of await repos.documents.leave(tripId, userId)) await filesGone(log, () => files?.remove(fileId));
    await repos.packing.leave(tripId, userId);
  };
  // The membership goes last, since it is how a second try finds what a first one left.
  await takeTheirs();
  await repos.calendar.remove(userId, tripId);
  await repos.trips.removeMember(tripId, userId);
  // Again for anything added in the meantime.
  await takeTheirs();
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
  deps: { repos: Repositories; files: Files; demoTripId: string | null },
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
      await deleteTrip({ repos, files }, trip.id, log);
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
    await repos.account.forgetNames(trip.id, userId, email);
    await leaveTrip({ repos, files }, trip.id, userId, log);
    // Two people deleting their accounts at once can each count on the other to stay.
    if (trip.id !== deps.demoTripId && !(await repos.trips.members(trip.id)).length) {
      await deleteTrip({ repos, files }, trip.id, log);
      result.deleted.push(trip.id);
    } else result.left.push(trip.id);
  }
  // Their chat messages go with them below, so the photos in those go too.
  for (const fileId of files ? await repos.account.files(userId) : []) {
    await filesGone(log, () => files?.remove(fileId));
  }
  await repos.account.unassign(userId);
  await repos.account.forgetIds(userId);
  // Who made an idea or a to-do, undid a change or shared a link is only an id by now; it goes too.
  await repos.guests.moveNamed(userId, "deleted");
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
