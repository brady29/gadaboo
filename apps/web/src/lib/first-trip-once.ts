import { useSyncExternalStore } from "react";
import { storage } from "./api";
import { clearDraft, loadDraft, parseDraft, saveDraft, type SignupDraft } from "./signup-draft";

/*
 * The welcome page's answers (lib/signup-draft) become one trip, whichever way it is made (straight after sign-up, or
 * from the questions at /new) and however many tabs hold them. Whoever makes the trip takes the answers first: they leave
 * the draft, and a note under KEY says who has them. If the trip isn't made they go back; once it is, the note says
 * which trip it was, so another tab still holding them can point there instead of making a second one.
 *
 * Answers are told apart by when they were last changed (`savedAt`), so new answers given later start again.
 */

const KEY = "trippr.first-trip";
/**
 * How long a tab may keep the answers while its request is on the way. A tab that closed or crashed never gives them
 * back, so after this they are free again.
 */
export const HOLD_MS = 30_000;
/** How often a tab waiting for another one to finish looks again. */
const LOOK_MS = 250;
/** Without Web Locks: how long a tab waits after writing its note to see whether another tab wrote over it. */
const SETTLE_MS = 50;

/** This tab, for as long as the page is open. */
const TAB = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

interface Note {
  /** `savedAt` of the answers it is about. */
  answers: number;
  tab: string;
  /** When they were taken. */
  at: number;
  /** The answers themselves while the trip is being made, so they aren't lost with the tab. */
  draft?: SignupDraft;
  /** The trip made from them. */
  tripId?: string;
}

function readNote(): Note | null {
  try {
    const v = JSON.parse(storage.get(KEY) ?? "null") as Partial<Note> | null;
    return v && typeof v.answers === "number" && typeof v.tab === "string" && typeof v.at === "number" ? (v as Note) : null;
  } catch {
    return null;
  }
}
const writeNote = (note: Note | null) => storage.set(KEY, note ? JSON.stringify(note) : null);

/** A clock set back would make the note look like it is from the future: that counts as let go too. */
const held = (note: Note) => !note.tripId && Math.abs(Date.now() - note.at) < HOLD_MS;
const isDraft = (answers: SignupDraft) => loadDraft()?.savedAt === answers.savedAt;

/** The answers waiting to become a trip: the draft, or the ones a tab took and never came back from. */
export function waitingAnswers(): SignupDraft | null {
  const draft = loadDraft();
  if (draft) return draft;
  const note = readNote();
  return note?.draft && !note.tripId && !held(note) ? parseDraft(JSON.stringify(note.draft)) : null;
}

/** The answers aren't wanted any more: the trip that was started early from them has been opened. */
export function dropAnswers() {
  clearDraft();
  const note = readNote();
  if (note && !note.tripId && !held(note)) writeNote(null);
}

/** Names the making of the first trip from these answers, the same in every tab (createTripBody's `requestId`). */
export const answersRequestId = (answers: SignupDraft) => `answers-${answers.savedAt}`;

/** Names the making of one trip from questions answered afresh. */
export const newRequestId = () => `form-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

type Take = "mine" | "busy" | "gone" | { tripId: string };

/** One go at taking the answers, in one step as far as this tab is concerned. */
function tryTake(answers: SignupDraft, onlyIfWaiting: boolean): Take {
  const note = readNote();
  if (note?.answers === answers.savedAt) {
    if (note.tripId) return { tripId: note.tripId };
    if (held(note)) return "busy";
  }
  if (onlyIfWaiting && waitingAnswers()?.savedAt !== answers.savedAt) return "gone";
  writeNote({ answers: answers.savedAt, tab: TAB, at: Date.now(), draft: answers });
  if (isDraft(answers)) clearDraft();
  return "mine";
}

const pause = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * One go at taking them that two tabs can't both win: under a Web Lock every tab shares, or, where there are none,
 * by looking again after writing (the last tab to write has them). With storage blocked there is nothing to share,
 * and the tab goes ahead on its own.
 */
async function takeOnce(answers: SignupDraft, onlyIfWaiting: boolean): Promise<Take> {
  const locks = typeof navigator === "undefined" ? undefined : navigator.locks;
  if (locks) {
    try {
      return await locks.request(`${KEY}.take`, () => tryTake(answers, onlyIfWaiting));
    } catch {
      // Some browsers have locks but refuse them, as they do blocked storage.
    }
  }
  const take = tryTake(answers, onlyIfWaiting);
  if (take !== "mine") return take;
  await pause(SETTLE_MS);
  const note = readNote();
  return note?.answers === answers.savedAt && note.tab !== TAB ? "busy" : "mine";
}

export type FirstTripResult<T> =
  /** This tab made the trip. */
  | { outcome: "made"; trip: T }
  /** Another tab made a trip from the same answers. Nothing was sent. */
  | { outcome: "used"; tripId: string }
  /** The answers aren't waiting any more, and nobody made a trip from them. Only with `onlyIfWaiting`. */
  | { outcome: "gone" };

/**
 * Makes the trip these answers are for with `send`, unless another tab already has. While another tab is at it, this
 * waits to hear how that went (for HOLD_MS at most). If `send` fails the answers go back and the error is thrown on.
 * `onlyIfWaiting` is for making the trip without being asked: it needs the answers to still be on this device.
 *
 * It can't tell when a request that failed here reached the API after all. `send` has to say which request it is (see
 * answersRequestId), so that the API answers with the trip it made the first time.
 */
export async function makeFirstTrip<T extends { id: string }>(
  answers: SignupDraft,
  send: () => Promise<T>,
  { onlyIfWaiting = false }: { onlyIfWaiting?: boolean } = {},
): Promise<FirstTripResult<T>> {
  let take = await takeOnce(answers, onlyIfWaiting);
  while (take === "busy") {
    await pause(LOOK_MS);
    take = await takeOnce(answers, onlyIfWaiting);
  }
  if (take === "gone") return { outcome: "gone" };
  if (take !== "mine") return { outcome: "used", tripId: take.tripId };
  // Held for too long, the answers may be with another tab by now: then the note is that tab's to write.
  const mine = () => {
    const note = readNote();
    return !note || note.tab === TAB;
  };
  let trip: T;
  try {
    trip = await send();
  } catch (error) {
    if (mine()) {
      if (!loadDraft()) saveDraft(answers, answers.savedAt);
      writeNote(null);
    }
    throw error;
  }
  if (mine()) writeNote({ answers: answers.savedAt, tab: TAB, at: Date.now(), tripId: trip.id });
  if (isDraft(answers)) clearDraft();
  return { outcome: "made", trip };
}

/** The trip another tab made from these answers, or null. */
export function tripMadeElsewhere(answers: SignupDraft | null): string | null {
  const note = answers ? readNote() : null;
  return note?.tripId && note.answers === answers?.savedAt && note.tab !== TAB ? note.tripId : null;
}

function listen(changed: () => void) {
  window.addEventListener("storage", changed);
  // A phone may not pass on what happened while the tab was asleep.
  document.addEventListener("visibilitychange", changed);
  return () => {
    window.removeEventListener("storage", changed);
    document.removeEventListener("visibilitychange", changed);
  };
}

/** tripMadeElsewhere, kept up to date while the page is open. */
export const useTripMadeElsewhere = (answers: SignupDraft | null): string | null =>
  useSyncExternalStore(listen, () => tripMadeElsewhere(answers), () => null);
