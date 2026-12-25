import type { addStopBody } from "@gadaboo/contracts";
import type { z } from "zod";
import type { AppContext } from "../../app";
import { badRequest, notFound, versionConflict } from "../../errors";
import { newId } from "../../ids";
import type { StoredRoute } from "../../repositories";
import type { VersionedContext, Write, Written } from "./index";

/**
 * Writes to a Route, its Stops and their nights. The role and the schema are checked before any of these run
 * (`index.ts`). Each keeps its own order of checks: a stale version is told before a mistake in the list of Stops, so
 * the browser and Member actions can try again.
 */
export function createStopWrites({ repos, load }: Pick<AppContext, "repos"> & { load(routeId: string): Promise<StoredRoute> }) {
  /** A guarded write answers null when someone else saved first. */
  const written = (version: number | null): Written => ({ saved: version !== null });

  return {
    /** Rename, tags, isCurrent. */
    async patchRoute({ routeId, body }: Write<"patchRoute">, { version }: VersionedContext): Promise<Written> {
      return written(await repos.routes.patch(routeId, version, { name: body.name, tags: body.tags, makeCurrent: body.isCurrent === true }));
    },

    async addStop({ routeId, body: sent }: Write<"addStop">, { version }: VersionedContext): Promise<Written> {
      // The schema filled in the nights and the way of arriving when they were left out.
      const body = sent as Omit<z.output<typeof addStopBody>, "version">;
      const [stored, city] = await Promise.all([load(routeId), repos.cities.get(body.cityCode)]);
      if (!city) throw notFound(`City ${body.cityCode}`);
      if (stored.route.version !== version) throw versionConflict(stored.route.version);
      const position = Math.min(body.position ?? stored.stops.length, stored.stops.length);
      const stopId = newId("st");
      const ids = stored.stops.map((s) => s.id);
      ids.splice(position, 0, stopId);
      const also = body.alsoNights ?? [];
      const known = new Set(stored.stops.map((s) => s.id));
      if (!also.every((n) => known.has(n.stopId))) throw badRequest("alsoNights must name stops already on this route");
      let saved = await repos.routes.addStop(
        routeId,
        version,
        { id: stopId, cityCode: body.cityCode, nights: body.nights, arriveMode: body.arriveMode, order: position },
        ids.map((sid, order) => ({ id: sid, order })),
      );
      // The trade that keeps a booked date in place, right after the stop goes in.
      if (saved !== null && also.length) saved = await repos.routes.setNights(routeId, saved, also);
      return { ...written(saved), added: stopId };
    },

    async reorder({ routeId, stopIds }: Write<"reorder">, { version }: VersionedContext): Promise<Written> {
      const stored = await load(routeId);
      if (stored.route.version !== version) throw versionConflict(stored.route.version);
      const current = new Set(stored.stops.map((s) => s.id));
      const given = new Set(stopIds);
      if (given.size !== stopIds.length || given.size !== current.size || ![...given].every((s) => current.has(s))) {
        throw badRequest("stopIds must list every stop in the route exactly once");
      }
      return written(await repos.routes.reorder(routeId, version, stopIds.map((sid, order) => ({ id: sid, order }))));
    },

    /** Nights for several Stops at once. */
    async setNights({ routeId, nights }: Write<"setNights">, { version }: VersionedContext): Promise<Written> {
      const stored = await load(routeId);
      if (stored.route.version !== version) throw versionConflict(stored.route.version);
      const current = new Set(stored.stops.map((s) => s.id));
      const given = new Set(nights.map((n) => n.stopId));
      if (given.size !== nights.length || ![...given].every((s) => current.has(s))) {
        throw badRequest("Each stopId must be a stop in this route, listed once");
      }
      return written(await repos.routes.setNights(routeId, version, nights));
    },

    /** Nights, travel mode, travel note, notes and costs. */
    async patchStop({ stopId, body }: Write<"patchStop">, { version }: VersionedContext): Promise<Written> {
      return written(await repos.routes.patchStop(stopId, version, body));
    },

    async deleteStop({ stopId }: Write<"deleteStop">, { version }: VersionedContext): Promise<Written> {
      return written(await repos.routes.deleteStop(stopId, version));
    },
  };
}
