import { endpoints, type LibraryActivity } from "@gadaboo/contracts";
import { call, ideaOrGone } from "./call";
import { fold } from "./home-airports";
import { isIdea, type DraftIdea } from "./signup-draft";

/*
 * Ideas someone liked in the homepage's demo, on their way to being votes on the new trip. They wait in this tab until
 * the trip has been set up, because that is when the city's ideas reach the trip's library. Then each one gets this
 * person's vote; one the library doesn't have is added as an idea first.
 */

const key = (tripId: string) => `gadaboo.liked-ideas.${tripId}`;

function session(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

export function saveLikedIdeas(tripId: string, ideas: readonly DraftIdea[]) {
  try {
    if (ideas.length) session()?.setItem(key(tripId), JSON.stringify(ideas));
  } catch {
    /* storage full or blocked: the trip just starts without the votes */
  }
}

/** The ideas waiting for this trip; taken once. */
export function takeLikedIdeas(tripId: string): DraftIdea[] {
  try {
    const raw = session()?.getItem(key(tripId));
    session()?.removeItem(key(tripId));
    const value: unknown = raw ? JSON.parse(raw) : null;
    return Array.isArray(value) ? value.filter(isIdea) : [];
  } catch {
    return [];
  }
}

const same = (a: string, b: string) => fold(a).replace(/[^\p{L}\p{N}]+/gu, " ").trim() === fold(b).replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** Splits the liked ideas into the ones the trip's library already has and the ones it doesn't. */
export function matchIdeas(ideas: readonly DraftIdea[], library: readonly Pick<LibraryActivity, "id" | "title" | "cityCode">[]): { found: { idea: DraftIdea; id: string }[]; missing: DraftIdea[] } {
  const found: { idea: DraftIdea; id: string }[] = [];
  const missing: DraftIdea[] = [];
  for (const idea of ideas) {
    const hit = library.find((a) => a.cityCode === idea.cityCode && same(a.title, idea.title));
    if (hit) found.push({ idea, id: hit.id });
    else missing.push(idea);
  }
  return { found, missing };
}

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

/**
 * Votes for the liked ideas on the trip, and says how many. The library fills in just after the route is saved, so it
 * looks a few times before adding what is still missing.
 */
export async function voteForLiked(tripId: string, ideas: readonly DraftIdea[], pauses: readonly number[] = [1500, 3000]): Promise<number> {
  const read = async () => matchIdeas(ideas, await call(endpoints.activities.list, { params: { id: tripId } }));
  let match = await read();
  for (const ms of pauses) {
    if (!match.missing.length) break;
    await wait(ms);
    match = await read();
  }
  const ids = match.found.map((f) => f.id);
  for (const { cityCode, title } of match.missing) {
    ids.push(ideaOrGone(await call(endpoints.activities.create, { body: { tripId, cityCode, title } })).id);
  }
  for (const id of ids) await call(endpoints.activities.vote, { params: { id }, body: { value: 1 } });
  return ids.length;
}
