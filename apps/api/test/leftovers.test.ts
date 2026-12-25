import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sweepLeftovers } from "../src/db/leftovers";
import { createRepositories } from "../src/repositories";
import { signIn, startHarness, type Harness } from "./harness";
import { census, oneOfEverything } from "./ownership-kit";

/** Clearing out what deleting a trip used to leave behind (src/db/leftovers.ts), against the real graph. */

let h: Harness;
beforeAll(async () => {
  h = await startHarness();
});
afterAll(async () => {
  await h?.close();
});

const NONE = { changeSets: 0, shares: 0, guideReports: 0, media: 0, heldMessages: 0 };
const counts = async () => Object.fromEntries(await census(h));

/** What the old delete left of a trip: these five, with the trip gone. */
async function oldLeftovers(n: number) {
  const tripId = `trip_gone_${n}`;
  await h.db.query(
    `CREATE (:ChangeSet {id: $id + '-cs', tripId: $id, routeId: 'rt_gone'}), (:Share {id: $id + '-sh', slug: $id + '-slug', tripId: $id}),
            (:GuideReport {id: $id + '-gr', reason: 'Wrong hours'}), (:MediaCache {id: $id + '-idea', items: '[]'}),
            (:HeldMessage {id: $id + '-hm', tripId: $id, subject: 'Hotel'})`,
    { id: tripId },
  );
  return tripId;
}

describe("clearing out what old trip deletes left", () => {
  it("counts without changing anything, removes only what has no trip, and finds nothing the second time", async () => {
    const owner = await signIn(h.app, "Tidy Owner");
    const kept = await oneOfEverything(h, owner.id);
    expect(await sweepLeftovers(h.db, { remove: true }), "a trip that is there has no leftovers").toEqual(NONE);
    const before = await counts();

    const gone = [await oldLeftovers(1), await oldLeftovers(2)];
    const dirty = await counts();
    const found = { changeSets: 2, shares: 2, guideReports: 2, media: 2, heldMessages: 2 };
    expect(await sweepLeftovers(h.db, { remove: false })).toEqual(found);
    expect(await counts()).toEqual(dirty);

    expect(await sweepLeftovers(h.db, { remove: true })).toEqual(found);
    // The mail is a person's own, so it stays, without the trip's id.
    expect(await counts()).toEqual({ ...before, HeldMessage: before.HeldMessage! + 2 });
    const held = await h.db.query<{ tripId: unknown }>("MATCH (m:HeldMessage) WHERE m.id IN $ids RETURN m.tripId AS tripId", { ids: gone.map((id) => `${id}-hm`) });
    expect(held.map((m) => m.tripId)).toEqual([null, null]);
    expect(await kept.repos.inbox.heldMessage(kept.heldId)).toMatchObject({ tripId: kept.tripId });
    expect(await sweepLeftovers(h.db, { remove: true })).toEqual(NONE);
  });

  it("finds nothing after a trip is deleted the way it is now", async () => {
    const owner = await signIn(h.app, "Tidy Deleter");
    const { tripId } = await oneOfEverything(h, owner.id);
    await createRepositories(h.db).trips.remove(tripId);
    expect(await sweepLeftovers(h.db, { remove: false })).toEqual(NONE);
  });

  it("refuses a graph with no trips in it", async () => {
    const empty = { ...h.db, dialect: h.db.dialect, query: async () => [{ n: 0 }] } as unknown as typeof h.db;
    await expect(sweepLeftovers(empty, { remove: true })).rejects.toThrow("no trips");
  });
});
