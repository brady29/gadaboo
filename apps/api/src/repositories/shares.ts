import type { Cover } from "@gadaboo/contracts";
import type { GraphClient } from "../db/graph";
import { nowIso } from "../ids";
import { parseCover } from "./media";
import { cypher } from "./queries";
import { num, str } from "./util";

/** A Share node as stored: (:Share {id, slug, routeId, tripId, createdBy, createdAt, revokedAt, showNames, listed, views, copies})-[:OF]->(:Route). */
export interface StoredShare {
  id: string;
  slug: string;
  routeId: string;
  tripId: string;
  createdAt: string;
  revokedAt: string | null;
  showNames: boolean;
  listed: boolean;
  views: number;
  copies: number;
}

export interface GalleryRow {
  slug: string;
  title: string;
  createdAt: string;
  copies: number;
  recentCopies: number;
  stops: { order: number; nights: number; city: string; cover: Cover | null; iso: string; country: string }[];
}

/** How far back the gallery counts copies. */
export const RECENT_COPY_DAYS = 90;
const since = (now = Date.now()) => new Date(now - RECENT_COPY_DAYS * 86_400_000).toISOString();

function toShare(raw: Record<string, unknown> | null | undefined): StoredShare | null {
  if (!raw || raw.id == null) return null;
  return {
    id: String(raw.id),
    slug: String(raw.slug),
    routeId: String(raw.routeId),
    tripId: String(raw.tripId),
    createdAt: String(raw.createdAt),
    revokedAt: str(raw.revokedAt),
    showNames: raw.showNames === true,
    listed: raw.listed === true,
    views: num(raw.views),
    copies: num(raw.copies),
  };
}

/** Shareable trips (feature 13): public links to routes, their counters, and the copies made from them. */
export function sharesRepository(db: GraphClient) {
  const q = (name: string) => cypher(name, db.dialect);
  const read = { readOnly: true };
  return {
    async create(input: { id: string; slug: string; routeId: string; userId: string; showNames: boolean; listed: boolean; demo?: boolean }) {
      const [row] = await db.query<{ share: Record<string, unknown> }>(q("shares/create"), { ...input, demo: input.demo === true, now: nowIso() });
      return toShare(row?.share);
    },
    async forRoute(routeId: string): Promise<StoredShare | null> {
      const [row] = await db.query<{ share: Record<string, unknown> }>(q("shares/for-route"), { routeId }, read);
      return toShare(row?.share);
    },
    async settings(id: string, patch: { showNames?: boolean; listed?: boolean }) {
      const [row] = await db.query<{ share: Record<string, unknown> }>(q("shares/settings"), {
        id,
        showNames: patch.showNames ?? null,
        listed: patch.listed ?? null,
      });
      return toShare(row?.share);
    },
    /** Revoke the route's live link; false when it had none. */
    async revoke(routeId: string): Promise<boolean> {
      const [row] = await db.query<{ revoked: number }>(q("shares/revoke"), { routeId, now: nowIso() });
      return num(row?.revoked) > 0;
    },
    /** The share, and whether its route is still there. */
    async bySlug(slug: string): Promise<{ share: StoredShare; routeAlive: boolean } | null> {
      const [row] = await db.query<{ share: Record<string, unknown>; liveRouteId: string | null }>(q("shares/by-slug"), { slug }, read);
      const share = toShare(row?.share);
      return share ? { share, routeAlive: row?.liveRouteId != null } : null;
    },
    async countView(id: string) {
      await db.query(q("shares/count-view"), { id });
    },
    async countCopy(id: string, tripId: string) {
      await db.query(q("shares/count-copy"), { id, tripId, now: nowIso(), since: since() });
    },
    async gallery(): Promise<GalleryRow[]> {
      const rows = await db.query<{
        slug: string;
        title: string;
        createdAt: string;
        copies: unknown;
        recentCopies: unknown;
        stops: { order: unknown; nights: unknown; city: string; cover: unknown; iso: string; country: string }[];
      }>(q("shares/gallery"), { since: since() }, read);
      return rows.map((r) => ({
        slug: String(r.slug),
        title: String(r.title),
        createdAt: String(r.createdAt),
        copies: num(r.copies),
        recentCopies: num(r.recentCopies),
        stops: (r.stops ?? [])
          .map((s) => ({ order: num(s.order), nights: num(s.nights), city: s.city, cover: parseCover(s.cover), iso: s.iso, country: s.country }))
          .sort((a, b) => a.order - b.order),
      }));
    },
    /** The demo's listed share, once made (see services/shares/demo.ts). */
    async demo(): Promise<{ slug: string; tripId: string } | null> {
      const [row] = await db.query<{ slug: string; tripId: string }>(q("shares/demo"), {}, read);
      return row ? { slug: String(row.slug), tripId: String(row.tripId) } : null;
    },

    // --- copying a shared route into a new trip ---

    async copyStops(routeId: string, name: string, stops: { id: string; order: number; cityCode: string; nights: number; arriveMode: string }[]) {
      await db.query(q("shares/copy-stops"), { routeId, name, stops });
    },
    /** Copies ideas into a trip as its own. Without a `userId`, each copy keeps who added the idea it was copied from. */
    async copyIdeas(tripId: string, userId: string | null, ideas: { id: string; fromId: string; when: string | null }[]) {
      if (ideas.length) await db.query(q("shares/copy-ideas"), { tripId, userId, ideas, now: nowIso() });
    },
    async copyPlans(tripId: string, plans: { stopId: string; activityId: string; day: number | null; startTime: string | null; durationMin: number | null }[]) {
      if (plans.length) await db.query(q("shares/copy-plans"), { tripId, plans });
    },
    async tripAreas(tripId: string, cityCodes: string[]): Promise<string[]> {
      if (!cityCodes.length) return [];
      const rows = await db.query<{ id: string }>(q("shares/trip-areas"), { tripId, cityCodes }, read);
      return rows.map((r) => String(r.id));
    },
    async copyAreas(tripId: string, userId: string, areas: { id: string; fromId: string }[]) {
      if (areas.length) await db.query(q("shares/copy-areas"), { tripId, userId, areas, now: nowIso() });
    },

    // --- giving each trip its own copy of a place two trips held (services/shares/split.ts) ---

    /** Places more than one trip holds, each with its trips: the trip made first leads, and keeps the place. */
    async heldTwice(): Promise<{ id: string; when: string | null; hidden: boolean; tripIds: string[] }[]> {
      const rows = await db.query<{ id: string; when: string | null; hidden: boolean; tripId: string; createdAt: string | null }>(q("shares/held-twice"), {}, read);
      const places = new Map<string, { id: string; when: string | null; hidden: boolean; trips: { id: string; createdAt: string }[] }>();
      for (const r of rows) {
        const id = String(r.id);
        const place = places.get(id) ?? { id, when: str(r.when), hidden: r.hidden === true, trips: [] };
        place.trips.push({ id: String(r.tripId), createdAt: str(r.createdAt) ?? "" });
        places.set(id, place);
      }
      // The same order on both databases: by when the trip was made (a trip with no date is from before dates), then id.
      const byAge = (a: { id: string; createdAt: string }, b: { id: string; createdAt: string }) =>
        a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
      return [...places.values()]
        .sort((a, b) => (a.id < b.id ? -1 : 1))
        .map((p) => ({ id: p.id, when: p.when, hidden: p.hidden, tripIds: p.trips.sort(byAge).map((t) => t.id) }));
    },
    /**
     * Moves what one trip hung on a place it shared to the trip's own copy: its plans, guide mentions and bookings, and
     * the votes, saves and comments of its people who are not also in `homeId`, the trip that keeps the place.
     */
    async moveToCopy(move: { fromId: string; toId: string; tripId: string; homeId: string }) {
      const theTrips = { fromId: move.fromId, toId: move.toId, tripId: move.tripId };
      await db.query(q("shares/split-plans"), theTrips);
      await db.query(q("shares/split-mentions"), theTrips);
      await db.query(q("shares/split-bookings"), theTrips);
      await db.query(q("shares/split-votes"), move);
      await db.query(q("shares/split-saves"), move);
      await db.query(q("shares/split-comments"), move);
    },
    /** Takes a place out of a trip that shared it. The place itself, and every other trip's hold on it, stays. */
    async letGo(fromId: string, tripId: string) {
      await db.query(q("shares/split-unlink"), { fromId, tripId });
    },
  };
}
