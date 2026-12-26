import { endpoints } from "@gadaboo/contracts";
import { ApiError, storage } from "./api";
import { call } from "./call";
import { countStep } from "./funnel";
import { localToday } from "./local-date";
import { signupTripDraft, tripBody } from "./new-trip";
import { loadDraft, parseDraft, type SignupDraft } from "./signup-draft";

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
/** How long planning has to be refused in: a refusal is quick, and a plan that was taken on answers in a minute. */
const REFUSED_MS = 1_500;

/**
 * The answers alone, as this device would read them back, so the ones on screen and the ones saved compare as equal.
 * Ideas liked in the demo aren't part of the trip as it is made (they become votes later), so liking one more keeps it.
 */
const answersOf = (draft: SignupDraft) => JSON.stringify({ ...parseDraft(JSON.stringify({ ...draft, ideas: undefined, savedAt: Date.now() })), finished: false, savedAt: 0 });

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
 * new ones it replaces it. Resolves to whether a trip is now being planned; it never throws. A trip whose planning is
 * refused is still kept: its setup page plans it once it is the account's, on the account's own allowance.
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
      const { id } = await call(endpoints.trips.create, { token, body: tripBody(signupTripDraft(draft, localToday())) });
      if (mine !== given) {
        await discard({ token, tripId: id }).catch(() => undefined);
        return false;
      }
      holdEarlyTrip({ token, tripId: id, answers, savedAt: Date.now() });
      countStep("draft_made");
      // Planning takes a minute and goes on without this page; the trip's own page shows how it is going.
      // Only by the AI planner (`modelOnly`): a guest over the limit would get the rules' plan, and the account wouldn't.
      return await planning(call(endpoints.trips.runSetup, { params: { id }, token, body: { modelOnly: true } }));
    } catch {
      return false;
    }
  });
  queue = run;
  return run;
}

/** Whether the setup request was taken on: false when it is refused within a moment. */
async function planning(setup: Promise<unknown>): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const going = new Promise<boolean>((resolve) => (timer = setTimeout(() => resolve(true), REFUSED_MS)));
  const answered = setup.then(
    () => true,
    () => false,
  );
  const ok = await Promise.race([answered, going]);
  clearTimeout(timer);
  return ok;
}

/** Deletes a trip that was started early. One already gone is fine. */
async function discard({ token, tripId }: Pick<EarlyTrip, "token" | "tripId">) {
  try {
    await call(endpoints.trips.remove, { params: { id: tripId }, token });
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
 * The trip that was started early, once any start still on its way has settled; null when there is none. It stays held.
 * One whose answers were changed afterwards (and never finished again) isn't the trip they asked for any more: it is
 * thrown away, and the answers on the device stay to make the right one from.
 */
export async function readyEarlyTrip(): Promise<EarlyTrip | null> {
  await settleEarlyTrip();
  const held = heldEarlyTrip();
  const saved = loadDraft();
  if (!held || !saved || held.answers === answersOf(saved)) return held;
  holdEarlyTrip(null);
  // Left behind, it goes with its guest (the daily clean-up).
  await discard(held).catch(() => undefined);
  return null;
}

/**
 * Moves the early trip to the account that is signed in. It stays held, with the answers, until the API says it has
 * moved (the caller then forgets both), so leaving half way opens the same trip next time and never makes a second one.
 * Claiming again is harmless; tabs take turns, under a lock they share.
 */
export async function claimEarlyTrip(early: EarlyTrip): Promise<void> {
  const claim = async () => {
    await call(endpoints.auth.claim, { body: { guestToken: early.token } });
  };
  const locks = typeof navigator === "undefined" ? undefined : navigator.locks;
  await (locks ? locks.request(`${KEY}.claim`, claim) : claim());
}

/** Whether a failed claim is final: the guest's session has expired or isn't one. Anything else can be tried again. */
export const claimIsGone = (error: unknown) => error instanceof ApiError && [400, 403, 404].includes(error.status);
