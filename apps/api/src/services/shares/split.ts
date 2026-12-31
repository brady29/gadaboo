import type { GraphClient } from "../../db/graph";
import { idFrom } from "../../ids";
import { createRepositories } from "../../repositories";

/**
 * Each trip has its own ideas. A copy of a shared route used to link the catalogue places it planned to the new trip,
 * so one place was in two trips and whatever one group did to it (a vote, a comment, an edit, a delete) reached the
 * other. A copy gets its own places now (services/shares/copy.ts); this gives each trip its own for the places that
 * were linked before.
 *
 * The trip made first keeps the place, with everything on it. Every other trip gets a copy, as a route copy would
 * make it today but with its dates as they are, and what that trip hung on the place moves to the copy: its plans,
 * its guides' mentions, its bookings, and the votes, saves and comments of its people who are not also in the trip
 * that keeps the place. A place that was deleted while several trips held it is not brought back: it only leaves the
 * other trips.
 *
 * Safe to run on every start, and again after a start that stopped half way: the copy's id comes from the place and
 * the trip, every move is harmless to repeat, and the place leaves the trip only once its things have moved.
 */
export async function splitSharedPlaces(db: GraphClient): Promise<{ places: number; copies: number }> {
  const repos = createRepositories(db);
  const held = await repos.shares.heldTwice();
  let copies = 0;
  for (const place of held) {
    const [homeId, ...others] = place.tripIds;
    for (const tripId of others) {
      if (!place.hidden) {
        const toId = idFrom("act", "split", place.id, tripId);
        if (!(await repos.ideas.existing([toId])).has(toId)) await repos.shares.copyIdeas(tripId, null, [{ id: toId, fromId: place.id, when: place.when }]);
        const move = { fromId: place.id, toId, tripId, homeId: homeId! };
        await repos.shares.moveToCopy(move);
        await repos.shares.letGo(place.id, tripId);
        // Once more: the API this one replaces still serves while this runs, and a request can hang something on the
        // place between a move and the moment it leaves the trip.
        await repos.shares.moveToCopy(move);
        copies++;
      } else await repos.shares.letGo(place.id, tripId);
    }
  }
  return { places: held.length, copies };
}
