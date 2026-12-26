import { expect } from "vitest";
import { MAY_MENTION_A_CLAIMED_GUEST, MAY_MENTION_A_DELETED_TRIP, NODES } from "../src/repositories/ownership";
import { createRepositories } from "../src/repositories";
import { assistantRepository } from "../src/repositories/assistant";
import type { NewChangeSet } from "../src/repositories/changesets";
import { mapRepository } from "../src/repositories/map";
import { uploadsRepository } from "../src/repositories/uploads";
import { usageRepository } from "../src/repositories/usage";
import type { Harness } from "./harness";

/** One of everything a Trip and a person can have, and a search of the whole graph for what still mentions it. */

type Props = Record<string, unknown>;
const NOW = "2027-01-05T10:00:00.000Z";
const DAY = "2027-01-05";
let made = 0;

/** The booking reference kept in the undo data of the fixture's change set. */
export const SECRET_REF = "UNDOREF-4410";

/**
 * A Trip owned by `personId` holding at least one of every kind of node a Trip or a person has, written by the
 * repositories the app writes with (so the properties are the real ones). Test-only Cypher is left for what a data load
 * would bring. A new kind of thing goes here, once src/repositories/ownership.ts lists it.
 */
export async function oneOfEverything(h: Harness, personId: string) {
  const { db } = h;
  // Some services open their own repository rather than take it from the shared set.
  const repos = { ...createRepositories(db), map: mapRepository(db), assistant: assistantRepository(db), uploads: uploadsRepository(db), usage: usageRepository(db) };
  const n = ++made;
  // No id is part of another one, since `mentions` looks inside longer values.
  const id = (kind: string) => `own${n}-${kind}.`;
  const { id: tripId, routeId } = await repos.trips.create(personId, { name: `Everything ${n}`, startDate: "2027-08-01" });
  await repos.reminders.setEmail(tripId, personId, true);

  // A route with stops, tickets in and home, a stay and a plan; a copy of it; and one deleted since.
  const version = async () => (await repos.routes.load(routeId))!.route.version;
  const [seoul, tokyo] = [id("st_sel"), id("st_tyo")];
  await repos.routes.addStop(routeId, await version(), { id: seoul, cityCode: "SEL", nights: 3, arriveMode: "flight", order: 0 }, []);
  await repos.routes.addStop(routeId, await version(), { id: tokyo, cityCode: "TYO", nights: 4, arriveMode: "flight", order: 1 }, []);
  const ticket = { mode: "flight", status: "booked", operator: null, number: "KE 704", departAt: null, arriveAt: null, durationMin: null, priceCad: 300, bookingRef: "REF1", seat: "12A", freeCancelUntil: null } as const;
  const legId = id("lg_in");
  await repos.routes.addLeg(tokyo, await version(), { id: legId, seq: 0, from: "ICN", to: "NRT", ...ticket }, "flight");
  await repos.routes.addHomeLeg(routeId, await version(), { id: id("lg_home"), seq: 0, from: "NRT", to: "YYZ", ...ticket });
  const areaId = await repos.explorer.createArea(personId, { tripId, cityCode: "TYO", name: "Yanaka", vibes: [] });
  const hotelId = await repos.explorer.createHotel(personId, { tripId, areaId, name: "Yanaka Inn", priceBasis: "room", sleeps: 2 });
  await db.query("MATCH (a:Area {id: $areaId}) CREATE (:Hotel {id: $id, name: 'Loaded hotel', catalogue: true, createdBy: 'pipeline'})-[:IN]->(a)", { areaId, id: id("hotel_cat") });
  await repos.routes.setStay(tokyo, hotelId, await version(), { status: "shortlist", rooms: 1, arrive: null, depart: null, freeCancelUntil: null });
  const activityId = await repos.activities.create(personId, { tripId, cityCode: "TYO", title: `Ramen crawl ${n}`, tags: ["food"] });
  await repos.routes.plan(tokyo, activityId, { day: 1 });
  await repos.media.save(activityId, [], "key", 30, NOW);
  await repos.routes.duplicate((await repos.routes.load(routeId))!, "Copy", []);
  const goneRoute = await repos.routes.create(tripId, "Deleted since", []);

  // What the person did with it.
  await repos.activities.vote(tripId, personId, activityId, 1);
  await repos.explorer.voteArea(personId, areaId, 1);
  await repos.explorer.voteHotel(personId, hotelId, 1);
  await repos.activities.addComment(personId, activityId, "Early start");
  await repos.map.save(personId, activityId, NOW);
  await repos.watches.set("leg", legId, personId, { thresholdPct: 10, targetCad: 250, baselineCad: 300 });
  await repos.watches.set("area", areaId, personId, { thresholdPct: 20, targetCad: null, baselineCad: 120 });
  const change = { tripId, actorId: personId, via: "agent", summary: "Removed a flight", lines: ["Removed KE 704"], versionBefore: 1, versionAfter: 2, createdAt: NOW } satisfies Omit<NewChangeSet, "id" | "routeId" | "ops" | "inverse">;
  const undo = [{ op: "add_leg", routeId, stopId: tokyo, leg: { ...ticket, bookingRef: SECRET_REF } }];
  await repos.changeSets.create({ ...change, id: id("cs"), routeId, ops: [{ op: "delete_leg", legId }], inverse: undo });
  await repos.changeSets.markUndone(id("cs"), personId, NOW, 3);
  await repos.changeSets.create({ ...change, id: id("cs_ideas"), routeId: null, ops: [], inverse: [] });
  await repos.changeSets.create({ ...change, id: id("cs_gone"), routeId: goneRoute, ops: [], inverse: [] });
  await repos.assistant.count(personId, tripId, DAY);
  await repos.assistant.save(personId, tripId, [{ role: "user", text: "Where to eat?", at: NOW }]);

  // What the group keeps on it.
  const expense = { kind: "expense", title: "Sushi", amount: 3000, currency: "CAD", rate: 1, ledgerAmount: 3000, date: DAY, category: "food", notes: null, source: null, createdBy: personId, editedBy: personId, createdAt: NOW, updatedAt: NOW, version: 0 } as const;
  await repos.expenses.create(tripId, {
    ...expense,
    id: id("exp"),
    paidBy: personId,
    splitMode: "equal",
    split: JSON.stringify({ mode: "equal", people: [personId] }),
    shares: JSON.stringify([{ personId, cents: 3000 }]),
  });
  await repos.todos.create(tripId, { id: id("todo"), title: "Pack", scope: "group", assignee: personId, done: true, doneAt: NOW, completedBy: personId, doneBy: "[]", createdBy: personId, createdAt: NOW } as Parameters<typeof repos.todos.create>[1]);
  await repos.todos.create(tripId, { id: id("todo_each"), title: "Passport", scope: "each", assignee: null, done: false, doneAt: null, completedBy: null, doneBy: JSON.stringify([personId]), createdBy: personId, createdAt: NOW } as Parameters<typeof repos.todos.create>[1]);
  await repos.bookingRecords.create({ id: id("bk"), tripId, userId: personId, provider: "demo", kind: "activity", activityId, stopId: tokyo, routeId, hotelId: null, title: "Ramen", offerId: "o1", offerTitle: "Ticket", date: DAY, endDate: null, people: 2, amount: 80, currency: "CAD", freeCancelUntil: null, status: "confirmed", createdAt: NOW });
  await repos.guides.create(tripId, personId, { id: id("gd"), title: "Tokyo", bodyMd: "Go early", cityCode: "TYO", status: "published", visibility: "public", review: "approved", reviewNote: null, reviewedAt: null, reviewedBy: null, tripStart: null, tripEnd: null, createdAt: NOW, updatedAt: NOW, publishedAt: NOW }, [activityId]);
  await repos.guides.report(id("gd"), personId, "Wrong opening hours");
  await repos.chat.create({ id: id("msg"), tripId, kind: "member", text: "Hello", createdAt: NOW, authorId: personId, authorName: "Someone", mentionsJson: "[]" });
  await repos.chat.create({ id: id("msg_agent"), tripId, kind: "agent", text: "Hi", createdAt: NOW, askedById: personId, askedByName: "Someone", mentionsJson: JSON.stringify([personId]) });
  await repos.chat.markRead(tripId, personId, NOW);
  await repos.uploads.create({ id: id("up"), tripId, path: `trips/${tripId}/x.jpg`, contentType: "image/jpeg", bytes: 1, createdBy: personId, createdAt: NOW });
  await repos.inbox.createMessage({ id: id("im"), tripId, source: "email", from: "a@example.test", fromName: "A", subject: "Hotel", text: "Booked", attachments: [] });
  await repos.inbox.create({ tripId, messageId: id("im"), source: "email", from: "a@example.test", fromName: "A", subject: "Hotel", kind: "stay", status: "pending", summary: "A hotel", suggestion: null, stopId: tokyo, stopLabel: "Tokyo", note: null });

  // Deciding together, packing, documents and notes.
  await repos.votes.startRound(tripId, personId, "2027-01-06T10:00:00.000Z");
  await repos.votes.setDone(tripId, personId, true);
  await repos.votes.setBudget(tripId, personId, 2500);
  const option = await repos.votes.addOption(tripId, personId, { poll: "dates", from: "2027-08-01", to: "2027-08-08" });
  await repos.votes.answer(option!, personId, "yes");
  await repos.packing.create(tripId, { id: id("pk"), label: "Adapter", quantity: 1, ownerId: null, bringer: personId, packed: false, createdBy: personId, createdAt: NOW });
  await repos.packing.create(tripId, { id: id("pk_mine"), label: "Pills", quantity: null, ownerId: personId, bringer: null, packed: false, createdBy: personId, createdAt: NOW });
  const document = { title: "Passport", kind: "other", contentType: "image/jpeg", bytes: 1, createdBy: personId, createdAt: NOW } as const;
  await repos.documents.create(tripId, { ...document, id: id("doc"), fileId: id("doc_file"), visibility: "named" });
  await repos.documents.setViewers(id("doc"), [personId]);
  await repos.handy.create(tripId, { id: id("hn"), kind: "note", label: "Door", value: "Code", secret: "1234", stopId: tokyo, createdBy: personId, createdAt: NOW });

  // Ways in from outside.
  await repos.trips.createInvite(tripId, personId, "editor", id("inv"), "2028-01-01T00:00:00.000Z");
  await repos.shares.create({ id: id("sh"), slug: id("slug"), routeId, userId: personId, showNames: false, listed: false });
  await repos.shares.create({ id: id("sh_gone"), slug: id("slug_gone"), routeId: goneRoute, userId: personId, showNames: false, listed: false });
  await repos.calendar.replace(personId, tripId, id("hash"), false);
  await repos.telegram.setCode(tripId, personId, id("tg"));
  await repos.telegram.link(id("chat"), tripId, personId, null, "private");
  await repos.instagram.setCode(tripId, personId, id("ig"));
  await repos.instagram.link(id("igsid"), tripId, personId, "someone", "Someone");

  // Records of what was sent, shown, clicked and spent.
  await repos.reminders.markSent(tripId, ["book-hotel"], DAY);
  await repos.recommend.recordShown({ tripId, stopId: tokyo, userId: personId, basis: "votes", rows: [{ activityId, position: 0, because: "votes" }], now: NOW });
  await repos.clicks.record({ day: DAY, site: "booking", kind: "stay", tripId });
  await repos.notify.claim(`${personId}|${DAY}|digest`, personId, DAY, "claim");
  await repos.usage.add(`user:${personId}:agent`, DAY, { calls: 1 });

  // The person's own things, and their settings.
  await repos.notify.pushAdd(personId, { endpoint: `https://push.example.test/${id("push")}`, p256dh: "k", auth: "a" });
  const held = await repos.inbox.holdMessage({ userId: personId, from: null, fromName: null, subject: "Hotel", text: "Booked", items: null, verified: true, travellers: 1, note: null });
  await repos.inbox.updateHeld(held, { status: "assigned", tripId, note: null });
  await repos.cities.createTown({ code: `OWN${n}`, name: `Town ${n}`, countryIso: "JP", lat: 35, lon: 139, population: null, osmId: null, userId: personId, now: NOW });
  await repos.users.setUsername(personId, `owner-${n}`);
  await repos.profiles.set(personId, { passports: ["CA"], displayCurrency: "EUR", pay: [{ kind: "interac", value: "me@example.test" }] });
  await repos.taste.set(personId, JSON.stringify({ tags: ["food"] }));
  await repos.notify.setSettings(personId, JSON.stringify({ push: true }));
  await repos.assistant.setAskFirst(personId, true);

  // The route and the share of it went their separate ways.
  await repos.routes.delete(goneRoute);
  return { repos, tripId, routeId, goneRoute, stopId: tokyo, legId, areaId, hotelId, activityId, heldId: held, watched: [legId, areaId] };
}

/** Everything in the graph, relationships included (as their type, with their properties). */
async function everything(h: Harness): Promise<{ label: string; props: Props }[]> {
  const nodes = await h.db.query<{ labels: string[]; props: Props }>("MATCH (n) RETURN labels(n) AS labels, properties(n) AS props");
  const links = await h.db.query<{ label: string; props: Props }>("MATCH ()-[r]->() WHERE size(keys(r)) > 0 RETURN type(r) AS label, properties(r) AS props");
  return [...nodes.map((x) => ({ label: x.labels[0]!, props: x.props })), ...links];
}

/** Where any of `ids` is still written, as "Label.property": as the whole value or inside a longer one (JSON, a joined id). */
export async function mentions(h: Harness, ids: readonly string[]): Promise<string[]> {
  const found = new Set<string>();
  for (const { label, props } of await everything(h)) {
    for (const [key, value] of Object.entries(props)) {
      if (value == null || typeof value === "number" || typeof value === "boolean") continue;
      const text = typeof value === "string" ? value : JSON.stringify(value);
      if (ids.some((x) => text.includes(x))) found.add(`${label}.${key}`);
    }
  }
  return [...found].sort();
}

/** How many nodes there are of each label. */
export async function census(h: Harness): Promise<Map<string, number>> {
  const rows = await h.db.query<{ label: string; n: unknown }>("MATCH (n) RETURN labels(n)[0] AS label, count(n) AS n");
  return new Map(rows.map((r) => [r.label, Number(r.n)]));
}

/** The labels of a Trip's nodes, as src/repositories/ownership.ts has them. */
export const tripLabels = Object.keys(NODES).filter((label) => NODES[label]!.trip);

/** The ids of every node of a Trip's own labels that `before` didn't have. */
export async function newTripIds(h: Harness, before: ReadonlySet<string>): Promise<string[]> {
  const rows = await h.db.query<{ id: string }>("MATCH (n) WHERE labels(n)[0] IN $labels AND n.id IS NOT NULL RETURN n.id AS id", { labels: tripLabels });
  return rows.map((r) => String(r.id)).filter((x) => !before.has(x));
}

const outside = (allowed: Readonly<Record<string, string>>) => (where: string) => !(where.split(".")[0]! in allowed);

export async function expectNoTripMentions(h: Harness, ids: readonly string[]) {
  expect.soft((await mentions(h, ids)).filter(outside(MAY_MENTION_A_DELETED_TRIP)), "still mentions the deleted trip or a part of it").toEqual([]);
}

export async function expectNoGuestMentions(h: Harness, guestId: string) {
  expect.soft((await mentions(h, [guestId])).filter(outside(MAY_MENTION_A_CLAIMED_GUEST)), "still mentions the guest who signed up").toEqual([]);
}
