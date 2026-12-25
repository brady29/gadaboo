import { api, ApiError, storage } from "./api";
import { localToday } from "./local-date";
import { signupTripDraft, tripBody } from "./new-trip";
import type { SignupDraft } from "./signup-draft";

/*
 * A head start on the first trip. When someone signed out answers the last question, their trip is made and its
 * planning started while they make an account. It belongs to a guest account that this device holds the token of
 * without signing in to it; once they have an account, My trips claims the guest (POST /auth/claim) and opens the trip
 * with its plan under way. When it can't be started (guests are off or over their limit, no connection), the answers
 * are still on the device and the trip is made after sign-up instead (components/first-trip).
 */

export interface EarlyTrip {
  /** The guest account's token. */
  token: string;
  tripId: string;
  /** The answers it was made from, to tell whether they have changed since. */
  answers: string;
  savedAt: number;
}

const KEY = "gadaboo.early-trip";
/** As long as the answers themselves are kept (lib/signup-draft). */
const KEEP_MS = 7 * 24 * 60 * 60 * 1000;
/** How long to wait, once they have an account, for a start still on its way. */
const SETTLE_MS = 8_000;

const answersOf = (draft: SignupDraft) => JSON.stringify({ ...draft, savedAt: 0 });

/** The trip this device started early, if there is one. */
export function heldEarlyTrip(now = Date.now()): EarlyTrip | null {
  try {
    const v = JSON.parse(storage.get(KEY) ?? "null") as Partial<EarlyTrip> | null;
    if (!v || typeof v.token !== "string" || typeof v.tripId !== "string" || typeof v.savedAt !== "number") return null;
    return now - v.savedAt > KEEP_MS ? null : { token: v.token, tripId: v.tripId, answers: String(v.answers ?? ""), savedAt: v.savedAt };
  } catch {
    return null;
  }
}

export const holdEarlyTrip = (trip: EarlyTrip | null) => storage.set(KEY, trip ? JSON.stringify(trip) : null);

/** Starts run one after another, so going back and answering again can't race the start before it. */
let queue: Promise<unknown> = Promise.resolve();
/** Raised when a start still on its way is given up on: what it makes after that is thrown away. */
let given = 0;

/**
 * Makes the trip and starts planning it, as a guest. With the same answers as last time it leaves that trip be; with
 * new ones it replaces it. Resolves to whether a trip is now being planned; it never throws.
 */
export function startEarlyTrip(draft: SignupDraft, newGuest: () => Promise<string>): Promise<boolean> {
  const mine = given;
  const run = queue.then(async () => {
    if (mine !== given) return false;
    const answers = answersOf(draft);
    const held = heldEarlyTrip();
    if (held?.answers === answers) return true;
    // Whatever goes wrong from here, the old trip no longer matches the answers.
    holdEarlyTrip(null);
    try {
      const token = held?.token ?? (await newGuest());
      if (held) await discard(held);
      const { id } = await api<{ id: string }>("/trips", { method: "POST", token, body: tripBody(signupTripDraft(draft, localToday())) });
      if (mine !== given) {
        await discard({ token, tripId: id }).catch(() => undefined);
        return false;
      }
      holdEarlyTrip({ token, tripId: id, answers, savedAt: Date.now() });
      // Planning takes a minute and goes on without this page; the trip's own page shows how it is going.
      void api(`/trips/${id}/setup`, { method: "POST", token, body: {} }).catch(() => undefined);
      return true;
    } catch {
      return false;
    }
  });
  queue = run;
  return run;
}

/** Deletes a trip that was started early. One already gone is fine. */
async function discard({ token, tripId }: Pick<EarlyTrip, "token" | "tripId">) {
  try {
    await api(`/trips/${tripId}`, { method: "DELETE", token });
  } catch (error) {
    if (!(error instanceof ApiError && error.status === 404)) throw error;
  }
}

/** Waits for a start still on its way, giving up on it after a moment so that nobody waits on a stuck check. */
export async function settleEarlyTrip(ms = SETTLE_MS): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<"late">((resolve) => (timer = setTimeout(() => resolve("late"), ms)));
  const first = await Promise.race([queue, late]);
  clearTimeout(timer);
  if (first === "late") {
    given++;
    queue = Promise.resolve();
  }
}

/**
 * Takes the early trip off this device and hands it over, or null when there is none. Under a lock every tab shares
 * (as claimDraft does), so of two open tabs only one goes on with it.
 */
export async function takeEarlyTrip(): Promise<EarlyTrip | null> {
  await settleEarlyTrip();
  const take = () => {
    const held = heldEarlyTrip();
    holdEarlyTrip(null);
    return held;
  };
  const locks = typeof navigator === "undefined" ? undefined : navigator.locks;
  return locks ? locks.request(`${KEY}.claim`, take) : take();
}
