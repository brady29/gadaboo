/**
 * The one place a Route write is checked and made (ADR 0006). The HTTP routes are adapters over it. Each kind's own
 * checks live beside it (`stops.ts`). This file holds what every write shares: who may make it, its schema, the
 * answer when someone else saved first, the live update and the Route view.
 */
import { parseWrite, type Role, type RouteView, type RouteWrite } from "@gadaboo/contracts";
import type { AppContext } from "../../app";
import { badRequest, forbidden, notFound, versionConflict } from "../../errors";
import type { StoredRoute } from "../../repositories";
import { buildRouteView } from "../route-view";
import { createStopWrites } from "./stops";

/** Who is making the write. An `AuthUser` fits. */
export interface Editor {
  id: string;
  isDemo?: boolean;
}

export interface Applied {
  view: RouteView;
  /** The Stop or Leg this write made. */
  added: string | null;
}

export interface RouteEdits {
  /** The Route as this Member sees it. 404 for someone not on the Trip. */
  view(editor: Editor, routeId: string): Promise<RouteView>;
  /**
   * Checks and makes one write, tells everyone viewing the Trip, and answers the Route after it. It trusts neither the
   * write's body nor its version, so a caller can pass both as they came.
   */
  apply(editor: Editor, write: RouteWrite, version?: number): Promise<Applied>;
}

export type RouteEditsContext = Pick<AppContext, "repos" | "guards" | "notify" | "ideas" | "media">;

/** What a kind's own function answers. */
export interface Written {
  /** False when the Route's version had moved on, so nothing was saved. */
  saved: boolean;
  /** The id of the Stop or Leg it made. */
  added?: string;
}

export function createRouteEdits(ctx: RouteEditsContext): RouteEdits {
  const { repos, guards } = ctx;

  async function load(routeId: string): Promise<StoredRoute> {
    const stored = await repos.routes.load(routeId);
    if (!stored) throw notFound("Route");
    return stored;
  }

  const stops = createStopWrites({ repos, load });

  async function viewAs(role: Role, routeId: string): Promise<RouteView> {
    const built = buildRouteView(await load(routeId), role);
    // Cities the catalogue doesn't cover get ideas looked up in the background (once per trip and city).
    void ctx.ideas.ensure(built.route.tripId, built.stops.map((s) => s.city.code));
    // Cities without a cover photo get one looked up the same way (world cities the bundle doesn't cover).
    void ctx.media.ensureCityCovers(built.route.tripId, built.stops.map((s) => s.city));
    return built;
  }

  /** Checks the role on what the write names, and finds the Route it is on. */
  function guard(editor: Editor, write: RouteWrite) {
    if ("routeId" in write) return guards.route(editor, write.routeId, "editor");
    if ("stopId" in write) return guards.stop(editor, write.stopId, "editor");
    throw new Error("not moved yet");
  }

  /** Runs the kind's own checks and its write. `version` is a number for every kind that needs one: `parseWrite` saw to it. */
  function make(write: RouteWrite, version: number): Promise<Written> {
    switch (write.kind) {
      case "patchRoute":
        return stops.patchRoute(write, version);
      case "addStop":
        return stops.addStop(write, version);
      case "reorder":
        return stops.reorder(write, version);
      case "setNights":
        return stops.setNights(write, version);
      case "patchStop":
        return stops.patchStop(write, version);
      case "deleteStop":
        return stops.deleteStop(write, version);
      default:
        throw new Error("not moved yet");
    }
  }

  return {
    async view(editor, routeId) {
      const { role } = await guards.route(editor, routeId, "viewer");
      return viewAs(role, routeId);
    },

    async apply(editor, write, version) {
      if (editor.isDemo) throw forbidden("The demo account is read-only");
      const { role, routeId, tripId } = await guard(editor, write);
      const parsed = parseWrite(write, version);
      if (!parsed.success) throw badRequest("Invalid request", parsed.error.flatten());
      const { saved, added } = await make(parsed.write, parsed.version as number);
      if (!saved) throw versionConflict((await load(routeId)).route.version);
      ctx.notify(tripId, { kind: "route", routeId }, editor.id);
      return { view: await viewAs(role, routeId), added: added ?? null };
    },
  };
}
