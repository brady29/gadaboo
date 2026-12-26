import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MAY_MENTION_A_CLAIMED_GUEST, MAY_MENTION_A_DELETED_TRIP, NODES, OTHER_LINKS, PERSON_LINK_IDS, PERSON_LINKS, PERSON_OWN, PERSON_SETTINGS } from "../src/repositories/ownership";
import { createRepositories } from "../src/repositories";
import { claimGuest } from "../src/services/guests/service";
import { signIn, startHarness, type Harness } from "./harness";
import { census, expectNoGuestMentions, expectNoTripMentions, mentions, newTripIds, oneOfEverything, SECRET_REF, tripLabels } from "./ownership-kit";

/**
 * What belongs to a Trip and to a person (src/repositories/ownership.ts), against the real graph: deleting a Trip
 * leaves nothing of it behind, and a guest who signs up loses nothing.
 */

const CYPHER = resolve(import.meta.dirname, "../src/repositories/cypher");
const SCHEMA = resolve(import.meta.dirname, "../../../db/schema");

const withoutComments = (text: string) => text.replace(/^\s*\/\/.*$/gm, "");
const queries = readdirSync(CYPHER, { recursive: true, encoding: "utf8" })
  .filter((f) => f.endsWith(".cypher"))
  .map((f) => withoutComments(readFileSync(join(CYPHER, f), "utf8")));
const schema = ["falkordb.cypher", "neo4j.cypher"].map((f) => withoutComments(readFileSync(join(SCHEMA, f), "utf8")));
const all = (texts: string[], pattern: RegExp) => texts.flatMap((t) => [...t.matchAll(pattern)].map((m) => m[1]!));

let h: Harness;
let guests = 0;
const newGuest = async () => (await createRepositories(h.db).guests.create(`guest_owner${++guests}`, "Guest", "2027-01-01T00:00:00.000Z")).id;
const rows = <T>(query: string, params: Record<string, unknown> = {}) => h.db.query<T>(query, params);
/** How many of each relationship someone has, either way round. */
const links = async (id: string) =>
  Object.fromEntries((await rows<{ type: string; n: unknown }>("MATCH (:User {id: $id})-[r]-() RETURN type(r) AS type, count(r) AS n", { id })).map((r) => [r.type, Number(r.n)]));

beforeAll(async () => {
  h = await startHarness();
});
afterAll(async () => {
  await h?.close();
});

describe("the ownership list", () => {
  it("has every node label in the schema and the queries, and no others", () => {
    const used = new Set([
      ...all(schema, /FOR \(\w+:(\w+)\)/g),
      ...all(schema, /UNIQUE NODE (\w+)/g),
      ...all(queries, /\(\s*\w*:([A-Z]\w*)/g),
      ...all(queries, /\b\w+:([A-Z][a-z]\w*)\b/g),
    ]);
    expect([...used].sort()).toEqual(Object.keys(NODES).sort());
  });

  it("has every relationship type in the queries, and no others", () => {
    const used = new Set(all(queries, /\[\s*\w*:([A-Z_]+(?:\|:?[A-Z_]+)*)/g).flatMap((types) => types.split(/\|:?/)));
    expect([...used].sort()).toEqual([...Object.keys(PERSON_LINKS), ...OTHER_LINKS].sort());
  });
});

describe("deleting a Trip", () => {
  it("leaves nothing in the graph that belonged to it or mentions it", async () => {
    const owner = await signIn(h.app, "Everything Owner");
    const before = await census(h);
    const known = new Set((await rows<{ id: string }>("MATCH (n) WHERE n.id IS NOT NULL RETURN n.id AS id")).map((r) => String(r.id)));
    const { tripId, goneRoute, heldId, repos } = await oneOfEverything(h, owner.id);

    // The fixture has one of each, or this test would prove nothing about the ones it lacks.
    const full = await census(h);
    expect(tripLabels.filter((label) => (full.get(label) ?? 0) <= (before.get(label) ?? 0)), "test/ownership-kit.ts makes none of these").toEqual([]);
    const ids = [...(await newTripIds(h, known)), goneRoute, SECRET_REF];
    expect(ids).toContain(tripId);

    expect((await owner.api.del(`/trips/${tripId}`)).status).toBe(204);

    const after = await census(h);
    expect(Object.fromEntries(tripLabels.filter((l) => after.get(l) !== before.get(l)).map((l) => [l, (after.get(l) ?? 0) - (before.get(l) ?? 0)])), "left behind").toEqual({});
    await expectNoTripMentions(h, ids);
    // What was the person's own is still theirs.
    expect(await repos.inbox.heldMessage(heldId)).toMatchObject({ status: "assigned", tripId: null });
    expect(await links(owner.id)).toEqual({ PUSH_TO: 1, HOLDS: 1 });
  });

  it("records no change set for a Trip that is gone", async () => {
    const owner = await signIn(h.app, "Late Owner");
    const repos = createRepositories(h.db);
    const { id: tripId, routeId } = await repos.trips.create(owner.id, { name: "Gone", startDate: "2027-08-01" });
    await repos.trips.remove(tripId);
    await repos.changeSets.create({ id: "cs_late", tripId, routeId, actorId: owner.id, via: "agent", summary: "", lines: [], ops: [], inverse: [], versionBefore: null, versionAfter: null, createdAt: "2027-01-05T10:00:00.000Z" });
    expect(await repos.changeSets.get("cs_late")).toBeNull();
  });

  it("allows only counters that say nothing about the trip to outlive it", () => {
    for (const label of Object.keys(MAY_MENTION_A_DELETED_TRIP)) expect(NODES[label]?.trip, label).toBe(false);
  });
});

describe("a guest signing up", () => {
  it("keeps everything they had, and leaves nothing that mentions the guest", async () => {
    const guestId = await newGuest();
    const { repos, tripId, legId, areaId, activityId } = await oneOfEverything(h, guestId);
    const account = await signIn(h.app, "Everything Account");

    // The fixture writes the guest's id everywhere the list says one can be, and nowhere else.
    const listed = Object.entries(NODES).flatMap(([label, o]) => (o.person ?? []).map((prop) => `${label}.${prop}`));
    const allowed = (where: string) => where.split(".")[0]! in MAY_MENTION_A_CLAIMED_GUEST;
    expect((await mentions(h, [guestId])).filter((where) => !allowed(where))).toEqual([...listed, ...PERSON_LINK_IDS].sort());
    const had = await links(guestId);
    expect(Object.keys(had).sort(), "test/ownership-kit.ts gives the person one of each").toEqual(Object.keys(PERSON_LINKS).sort());
    const [guest] = await rows<{ u: Record<string, unknown> }>("MATCH (u:User {id: $id}) RETURN properties(u) AS u", { id: guestId });
    expect(Object.keys(guest!.u).filter((k) => ![...PERSON_SETTINGS, ...PERSON_OWN].includes(k)), "say whose these are in ownership.ts").toEqual([]);

    await claimGuest(repos, guestId, account.id);

    await expectNoGuestMentions(h, guestId);
    const moving = Object.entries(had).filter(([type]) => PERSON_LINKS[type] === "moves");
    expect(await links(account.id)).toEqual(Object.fromEntries(moving));
    const [now] = await rows<{ u: Record<string, unknown> }>("MATCH (u:User {id: $id}) RETURN properties(u) AS u", { id: account.id });
    for (const key of PERSON_SETTINGS) expect(now!.u[key], key).toEqual(guest!.u[key]);

    // With their details, not just the link.
    expect((await repos.map.saved(account.id)).map((p) => [p.id, p.savedAt])).toEqual([[activityId, "2027-01-05T10:00:00.000Z"]]);
    expect(await repos.watches.list("leg", legId)).toMatchObject([{ userId: account.id, thresholdPct: 10, targetCad: 250, baselineCad: 300 }]);
    expect(await repos.watches.list("area", areaId)).toMatchObject([{ userId: account.id, thresholdPct: 20, targetCad: null, baselineCad: 120 }]);
    expect((await repos.chat.unread(tripId, account.id)).readUpTo).toBe("2027-01-05T10:00:00.000Z");
    expect((await repos.reminders.settings(tripId))?.members).toMatchObject([{ id: account.id, digestEmail: true }]);
    expect(await repos.bookingRecords.forTrip(tripId)).toMatchObject([{ userId: account.id }]);
    expect(await repos.telegram.list(tripId)).toHaveLength(1);
  });
});

describe("deleting an account", () => {
  it("leaves nothing that mentions the person on a trip that carries on", async () => {
    const [leaver, stayer] = [await signIn(h.app, "Everything Leaver"), await signIn(h.app, "Everything Stayer")];
    const { repos, tripId } = await oneOfEverything(h, leaver.id);
    await repos.trips.setMemberRole(tripId, stayer.id, "editor");
    await repos.chat.create({ id: "own-mention.", tripId, kind: "member", text: "Over to you", createdAt: "2027-01-05T11:00:00.000Z", authorId: stayer.id, authorName: "Stayer", mentionsJson: JSON.stringify([leaver.id, stayer.id]) });

    expect((await leaver.api.del("/me", { confirm: "delete my account" })).status).toBe(200);

    await expectNoGuestMentions(h, leaver.id);
    // The trip is the other person's now, with what the group kept on it.
    expect((await stayer.api.get<{ role: string }>(`/trips/${tripId}`)).body.role).toBe("owner");
    expect(await repos.expenses.list(tripId)).toHaveLength(1);
    expect(await mentions(h, [stayer.id])).toContain("Message.mentionsJson");
  });
});
