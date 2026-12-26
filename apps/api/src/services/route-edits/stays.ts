import type { stayBody } from "@gadaboo/contracts";
import type { z } from "zod";
import type { AppContext } from "../../app";
import { badRequest, notFound, versionConflict } from "../../errors";
import type { StoredRoute } from "../../repositories";
import { buildRouteView } from "../route-view";
import type { VersionedContext, Write, Written } from "./index";

/**
 * Writes to the Stays at a Stop. The role, the hotel's Trip and the schema are checked before any of these run
 * (`index.ts`). Each keeps its own order of checks: a stale version is told before a hotel in the wrong city, and a
 * missing Stay before a stale version.
 */
export function createStayWrites({ repos, load }: Pick<AppContext, "repos"> & { load(routeId: string): Promise<StoredRoute> }) {
  /** Saves the Stay. A Stop has one chosen or booked hotel, so any other goes back to the shortlist. */
  async function save(stopId: string, hotelId: string, version: number, stay: Parameters<typeof repos.routes.setStay>[3]): Promise<Written> {
    const saved = await repos.routes.setStay(stopId, hotelId, version, stay);
    if (saved !== null && stay.status !== "shortlist") await repos.routes.demoteOtherStays(stopId, hotelId);
    return { saved: saved !== null };
  }

  return {
    /** Shortlist, choose or book a hotel for a Stop. */
    async setStay({ stopId, hotelId, body: sent }: Write<"setStay">, { editor, role, tripId, routeId, version }: VersionedContext): Promise<Written> {
      // The schema filled in the status when it was left out.
      const body = sent as Omit<z.output<typeof stayBody>, "version">;
      const stored = await load(routeId);
      if (stored.route.version !== version) throw versionConflict(stored.route.version);
      const hotel = await repos.explorer.getHotel(tripId, editor.id, hotelId);
      const stop = stored.stops.find((s) => s.id === stopId)!;
      if (!hotel) throw notFound("Hotel");
      if (hotel.cityCode !== stop.city.code) throw badRequest(`${hotel.name} is in ${hotel.cityName}, not ${stop.city.name}`);
      // A booking remembers the dates it was made for: the ones given, else the ones it already had, else the Stop's.
      // Those dates become Anchors the route builder works around.
      const dates = buildRouteView(stored, role).stops.find((s) => s.id === stopId)!;
      const existing = stop.stays.find((s) => s.hotel.id === hotelId && s.status === "booked");
      const arrive = body.arrive ?? existing?.arrive ?? dates.arrive;
      const depart = body.depart ?? existing?.depart ?? dates.depart;
      const booked = body.status === "booked";
      if (booked && arrive >= depart) throw badRequest("Check-out has to be after check-in");
      return save(stopId, hotelId, version, {
        status: body.status,
        rooms: body.rooms ?? null,
        arrive: booked ? arrive : null,
        depart: booked ? depart : null,
        freeCancelUntil: booked ? (body.freeCancelUntil !== undefined ? body.freeCancelUntil : (existing?.freeCancelUntil ?? null)) : null,
      });
    },

    async removeStay({ stopId, hotelId }: Write<"removeStay">, { routeId, version }: VersionedContext): Promise<Written> {
      const stored = await load(routeId);
      if (!stored.stops.find((s) => s.id === stopId)?.stays.some((s) => s.hotel.id === hotelId)) throw notFound("Stay");
      return { saved: (await repos.routes.deleteStay(stopId, hotelId, version)) !== null };
    },

    /**
     * A paid booking. It is always saved as "booked", whatever status the write names. It keeps the dates it was made
     * for when it has both in order, else none: never the Stop's.
     */
    recordStay({ stopId, hotelId, body }: Write<"setStay">, version: number): Promise<Written> {
      const { arrive, depart } = body;
      const dates = arrive && depart && arrive < depart ? { arrive, depart } : { arrive: null, depart: null };
      return save(stopId, hotelId, version, { status: "booked", rooms: body.rooms ?? null, ...dates, freeCancelUntil: body.freeCancelUntil ?? null });
    },
  };
}
