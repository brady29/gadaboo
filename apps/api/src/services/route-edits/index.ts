/**
 * The one place a Route write is checked and made (ADR 0006). The endpoints that edit a Route are adapters over
 * `apply`. Each kind's own checks and its write live beside it (`stops.ts`, `legs.ts`, `stays.ts`, `plans.ts`). This
 * file holds the rest: who may make each kind, its schema, the answer when someone else saved first, the live update
 * and the Route view. `record` is the one way in with no role check.
 */
import { parseWrite, type Role, type RouteView, type RouteWrite } from "@gadaboo/contracts";
import type { AppContext } from "../../app";
import { badRequest, forbidden, notFound, versionConflict } from "../../errors";
import type { StoredRoute } from "../../repositories";
import { buildRouteView } from "../route-view";
import { createLegWrites } from "./legs";
import { createPlanWrites } from "./plans";
import { createStayWrites } from "./stays";
import { createStopWrites } from "./stops";

/** Who is making the write. An `AuthUser` fits. */
export interface Editor {
  id: string;
  isDemo?: boolean;
  /** The API asking itself on someone's behalf, who then doesn't get their own passport's rules (services/entry-rules). */
  inProcess?: boolean;
}

export interface Applied {
  view: RouteView;
  /** The Stop or Leg this write made. */
  added: string | null;
}

/** "gone": the Stop or its Route no longer exists. "kept_changing": all 3 tries lost to another save. */
export type Recorded = "recorded" | "gone" | "kept_changing";

export interface RouteEdits {
  /** The Route as this Member sees it. 404 for someone not on the Trip. */
  view(editor: Editor, routeId: string): Promise<RouteView>;
  /**
   * Checks and makes one write, tells everyone viewing the Trip, and answers the Route after it. It trusts neither the
   * write's body nor its version, so a caller can pass both as they came.
   */
  apply(editor: Editor, write: RouteWrite, version?: number): Promise<Applied>;
  /**
   * Records on the Route something that already happened outside Gadaboo (a paid booking). No role check: the money
   * has moved, whatever the buyer's role is now. Made at the Route's current version, tried 3 times if it moved,
   * published as "system". Request handlers must never call it: only the booking settler does, once the provider's
   * webhook is verified.
   */
  record(write: Write<"setStay">, buyerId: string): Promise<Recorded>;
}

export type RouteEditsContext = Pick<AppContext, "repos" | "guards" | "notify" | "ideas" | "media" | "countries">;

/** One kind of Route write. */
export type Write<K extends RouteWrite["kind"]> = Extract<RouteWrite, { kind: K }>;

/** What a kind's own function answers. */
export interface Written {
  /** False when the Route's version had moved on, so nothing was saved. */
  saved: boolean;
  /** The id of the Stop or Leg it made. */
  added?: string;
}

/** Who is making the write, and what checking their role found. */
export interface WriteContext {
  editor: Editor;
  role: Role;
  tripId: string;
  routeId: string;
  /** The Stop the write is on. Null for a write to the Route itself and for a Leg home. */
  stopId: string | null;
}

/** What a kind's own function gets beside the write. `plan` and `unplan` get only the write, as they take no version. */
export interface VersionedContext extends WriteContext {
  /** The Route's version as the Member last saw it. */
  version: number;
}

export function createRouteEdits(ctx: RouteEditsContext): RouteEdits {
  const { repos, guards } = ctx;

  async function load(routeId: string): Promise<StoredRoute> {
    const stored = await repos.routes.load(routeId);
    if (!stored) throw notFound("Route");
    return stored;
  }

  const stops = createStopWrites({ repos, load });
  const legs = createLegWrites({ repos, load });
  const stays = createStayWrites({ repos, load });
  const plans = createPlanWrites({ repos });

  /** The Route as `editor` sees it: the entry checks run for their own passport. */
  async function viewAs(editor: Editor, role: Role, routeId: string): Promise<RouteView> {
    const built = buildRouteView(await ctx.countries.forViewer(await load(routeId), editor), role);
    // Cities the catalogue doesn't cover get ideas looked up in the background (once per trip and city).
    void ctx.ideas.ensure(built.route.tripId, built.stops.map((s) => s.city.code));
    // Cities without a cover photo get one looked up the same way (world cities the bundle doesn't cover).
    void ctx.media.ensureCityCovers(built.route.tripId, built.stops.map((s) => s.city));
    return built;
  }

  /**
   * Checks the role on what this kind of write changes, and finds the Route it is on. Other ids it carries don't count,
   * except a Stay's hotel and a planned Idea, which have to be on the same Trip.
   */
  async function guard(editor: Editor, write: RouteWrite): Promise<WriteContext> {
    switch (write.kind) {
      case "patchRoute":
      case "addStop":
      case "reorder":
      case "setNights":
      case "addHomeLeg": {
        const { role, tripId, routeId } = await guards.route(editor, write.routeId, "editor");
        return { editor, role, tripId, routeId, stopId: null };
      }
      case "patchStop":
      case "deleteStop":
      case "addLeg":
      case "removeStay":
      case "unplan": {
        const { role, tripId, routeId } = await guards.stop(editor, write.stopId, "editor");
        return { editor, role, tripId, routeId, stopId: write.stopId };
      }
      case "setStay": {
        const { role, tripId, routeId } = await guards.stop(editor, write.stopId, "editor");
        const hotel = await guards.hotel(editor, write.hotelId, "viewer");
        if (hotel.tripId !== tripId) throw notFound("Hotel");
        return { editor, role, tripId, routeId, stopId: write.stopId };
      }
      case "plan": {
        const { role, tripId, routeId } = await guards.stop(editor, write.stopId, "editor");
        const idea = await guards.activity(editor, write.activityId, "viewer");
        if (idea.tripId !== tripId) throw notFound("Activity");
        return { editor, role, tripId, routeId, stopId: write.stopId };
      }
      case "patchLeg":
      case "deleteLeg": {
        const { role, tripId, routeId, stopId } = await guards.leg(editor, write.legId, "editor");
        return { editor, role, tripId, routeId, stopId };
      }
    }
  }

  /** Runs the kind's own checks and its write. */
  async function make(write: RouteWrite, found: WriteContext, version: number | undefined): Promise<Written> {
    /** For every kind but `plan` and `unplan`, which take no version. */
    const at = (): VersionedContext => {
      if (version === undefined) throw new Error(`${write.kind} needs a version, and its schema let it through without one`);
      return { ...found, version };
    };
    switch (write.kind) {
      case "patchRoute":
        return stops.patchRoute(write, at());
      case "addStop":
        return stops.addStop(write, at());
      case "reorder":
        return stops.reorder(write, at());
      case "setNights":
        return stops.setNights(write, at());
      case "patchStop":
        return stops.patchStop(write, at());
      case "deleteStop":
        return stops.deleteStop(write, at());
      case "addLeg":
        return legs.addLeg(write, at());
      case "addHomeLeg":
        return legs.addHomeLeg(write, at());
      case "patchLeg":
        return legs.patchLeg(write, at());
      case "deleteLeg":
        return legs.deleteLeg(write, at());
      case "setStay":
        return stays.setStay(write, at());
      case "removeStay":
        return stays.removeStay(write, at());
      case "plan":
        return plans.plan(write);
      case "unplan":
        return plans.unplan(write);
    }
  }

  return {
    async view(editor, routeId) {
      const { role } = await guards.route(editor, routeId, "viewer");
      return viewAs(editor, role, routeId);
    },

    async apply(editor, write, version) {
      if (editor.isDemo) throw forbidden("The demo account is read-only");
      const found = await guard(editor, write);
      const { role, routeId, tripId } = found;
      const parsed = parseWrite(write, version);
      if (!parsed.success) throw badRequest("Invalid request", parsed.error.flatten());
      const { saved, added } = await make(parsed.write, found, parsed.version);
      if (!saved) throw versionConflict((await load(routeId)).route.version);
      ctx.notify(tripId, { kind: "route", routeId }, editor.id);
      return { view: await viewAs(editor, role, routeId), added: added ?? null };
    },

    async record(write, buyerId) {
      for (let attempt = 0; attempt < 3; attempt++) {
        // Only to find the Route. The role it answers doesn't count.
        const found = await repos.access.stopRole(write.stopId, buyerId);
        if (!found?.routeId) return "gone";
        const { tripId, routeId } = found;
        const stored = await repos.routes.load(routeId);
        if (!stored?.stops.some((s) => s.id === write.stopId)) return "gone";
        const { saved } = await stays.recordStay(write, stored.route.version);
        if (saved) {
          ctx.notify(tripId, { kind: "route", routeId }, "system");
          return "recorded";
        }
      }
      return "kept_changing";
    },
  };
}
