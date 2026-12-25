import type { createLegBody, Hub, HubRef } from "@gadaboo/contracts";
import type { z } from "zod";
import type { AppContext } from "../../app";
import { badRequest, versionConflict } from "../../errors";
import { newId } from "../../ids";
import type { StoredRoute } from "../../repositories";
import { arriveModeFor } from "../../repositories/routes";
import type { VersionedContext, Write, Written } from "./index";

/** A new Leg's body once the schema has filled in the status when it was left out. */
type NewLeg = Omit<z.output<typeof createLegBody>, "version">;

/**
 * Writes to the Legs at a Stop and the Legs home. The role and the schema are checked before any of these run
 * (`index.ts`). Each keeps its own order of checks: adding a Leg tells a stale version before an unknown Hub, and
 * changing one tells the Hub first.
 */
export function createLegWrites({ repos, load }: Pick<AppContext, "repos"> & { load(routeId: string): Promise<StoredRoute> }) {
  async function requireHubs(refs: HubRef[]): Promise<Map<string, Hub>> {
    const hubs = await repos.explorer.getHubs(refs.map((r) => r.id));
    for (const r of refs) {
      const hub = hubs.get(r.id);
      if (!hub || hub.kind !== r.kind) throw badRequest(`Unknown ${r.kind} "${r.id}"`);
    }
    return hubs;
  }

  return {
    async addLeg({ stopId, body: sent }: Write<"addLeg">, { routeId, version }: VersionedContext): Promise<Written> {
      const body = sent as NewLeg;
      const stored = await load(routeId);
      if (stored.route.version !== version) throw versionConflict(stored.route.version);
      const stop = stored.stops.find((s) => s.id === stopId)!;
      await requireHubs([body.from, body.to]);

      const existing = stop.legs;
      const maxSeq = existing.reduce((m, l) => Math.max(m, l.seq), -1);
      const seq = body.seq ?? maxSeq + 1;
      const isLast = seq > maxSeq;
      const legId = newId("lg");
      const saved = await repos.routes.addLeg(
        stopId,
        version,
        {
          id: legId,
          seq,
          mode: body.mode,
          status: body.status,
          from: body.from.id,
          to: body.to.id,
          operator: body.operator ?? null,
          number: body.number ?? null,
          departAt: body.departAt ?? null,
          arriveAt: body.arriveAt ?? null,
          durationMin: body.durationMin ?? null,
          priceCad: body.priceCad ?? null,
          bookingRef: body.bookingRef ?? null,
          seat: body.seat ?? null,
          freeCancelUntil: body.freeCancelUntil ?? null,
        },
        isLast ? arriveModeFor(body.mode) : stop.arriveMode,
      );
      if (saved !== null && !isLast) {
        // Inserting in the middle: shift the Legs after it.
        await repos.routes.reseqLegs(
          stopId,
          existing.filter((l) => l.seq >= seq).map((l) => ({ legId: l.id, seq: l.seq + 1 })),
        );
      }
      return { saved: saved !== null, added: legId };
    },

    /** A ticket home after the last Stop. A booked one fixes the home date. */
    async addHomeLeg({ routeId, body: sent }: Write<"addHomeLeg">, { version }: VersionedContext): Promise<Written> {
      const body = sent as NewLeg;
      const stored = await load(routeId);
      if (stored.route.version !== version) throw versionConflict(stored.route.version);
      await requireHubs([body.from, body.to]);
      const maxSeq = stored.homeLegs.reduce((m, l) => Math.max(m, l.seq), -1);
      const legId = newId("lg");
      const saved = await repos.routes.addHomeLeg(routeId, version, {
        id: legId,
        seq: maxSeq + 1,
        mode: body.mode,
        status: body.status,
        from: body.from.id,
        to: body.to.id,
        operator: body.operator ?? null,
        number: body.number ?? null,
        departAt: body.departAt ?? null,
        arriveAt: body.arriveAt ?? null,
        durationMin: body.durationMin ?? null,
        priceCad: body.priceCad ?? null,
        bookingRef: body.bookingRef ?? null,
        seat: body.seat ?? null,
        freeCancelUntil: body.freeCancelUntil ?? null,
      });
      return { saved: saved !== null, added: legId };
    },

    async patchLeg({ legId, body }: Write<"patchLeg">, { routeId, stopId, version }: VersionedContext): Promise<Written> {
      const refs = [body.from, body.to].filter((r): r is HubRef => r != null);
      if (refs.length) await requireHubs(refs);
      const stored = await load(routeId);
      const home = stopId === null;
      const stop = stored.stops.find((s) => s.id === stopId);
      const legs = home ? stored.homeLegs : (stop?.legs ?? []);
      const leg = legs.find((l) => l.id === legId);
      const maxSeq = legs.reduce((m, l) => Math.max(m, l.seq), -1);
      const becomesLast = body.seq != null ? body.seq >= maxSeq : leg?.seq === maxSeq;
      const mode = body.mode ?? leg?.mode;
      const flag = (key: keyof typeof body) => ({ [`set${key[0]!.toUpperCase()}${key.slice(1)}`]: body[key] !== undefined, [key]: body[key] ?? null });
      const saved = await repos.routes.patchLeg(legId, version, {
        mode: body.mode ?? null,
        status: body.status ?? null,
        seq: body.seq ?? null,
        arriveMode: becomesLast && mode ? arriveModeFor(mode) : null,
        ...flag("operator"),
        ...flag("number"),
        ...flag("departAt"),
        ...flag("arriveAt"),
        ...flag("durationMin"),
        ...flag("priceCad"),
        ...flag("bookingRef"),
        ...flag("seat"),
        ...flag("freeCancelUntil"),
      }, home);
      if (saved !== null) {
        if (body.from) await repos.routes.setLegHub(legId, "from", body.from.id);
        if (body.to) await repos.routes.setLegHub(legId, "to", body.to.id);
      }
      return { saved: saved !== null };
    },

    async deleteLeg({ legId }: Write<"deleteLeg">, { routeId, stopId, version }: VersionedContext): Promise<Written> {
      const stored = await load(routeId);
      const remaining = (stored.stops.find((s) => s.id === stopId)?.legs ?? []).filter((l) => l.id !== legId);
      const last = remaining.at(-1);
      const saved = await repos.routes.deleteLeg(legId, version, last ? arriveModeFor(last.mode) : null, stopId === null);
      return { saved: saved !== null };
    },
  };
}
