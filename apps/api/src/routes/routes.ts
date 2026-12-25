import {
  planBody,
  type AddStopBody,
  type PatchRouteBody,
  type PatchStopBody,
  type ReorderBody,
  type Role,
  type RouteView,
  type SetNightsBody,
  type StopLibrary,
} from "@gadaboo/contracts";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { AppContext } from "../app";
import { badRequest, notFound } from "../errors";
import { routeToIcs, routeToText } from "../services/export";
import { buildRouteView } from "../services/route-view";

const idParams = z.object({ id: z.string().min(1) });
const planParams = z.object({ id: z.string().min(1), activityId: z.string().min(1) });

/** The body as it came. `ctx.routeEdits.apply` checks it, after the role. */
export const sent = <T>(req: FastifyRequest) => (req.body ?? {}) as T;

export function routeRoutes(app: FastifyInstance, ctx: AppContext) {
  const { repos, guards } = ctx;

  async function view(routeId: string, role: Role): Promise<RouteView> {
    const stored = await repos.routes.load(routeId);
    if (!stored) throw notFound("Route");
    const built = buildRouteView(stored, role);
    // Cities the catalogue doesn't cover get ideas looked up in the background (once per trip and city).
    void ctx.ideas.ensure(built.route.tripId, built.stops.map((s) => s.city.code));
    // Cities without a cover photo get one looked up the same way (world cities the bundle doesn't cover).
    void ctx.media.ensureCityCovers(built.route.tripId, built.stops.map((s) => s.city));
    return built;
  }

  async function loadOrThrow(routeId: string) {
    const stored = await repos.routes.load(routeId);
    if (!stored) throw notFound("Route");
    return stored;
  }

  /** Stops, cities, planned activities, computed dates and checks. */
  app.get("/routes/:id", async (req) => {
    const user = ctx.user(req);
    const { id } = ctx.parse(idParams, req.params);
    return ctx.routeEdits.view(user, id);
  });

  /** Rename, tags, isCurrent. */
  app.patch("/routes/:id", async (req) => {
    const user = ctx.user(req);
    const { id } = ctx.parse(idParams, req.params);
    const body = sent<PatchRouteBody>(req);
    return (await ctx.routeEdits.apply(user, { kind: "patchRoute", routeId: id, body }, body.version)).view;
  });

  app.delete("/routes/:id", async (req, reply) => {
    const user = ctx.user(req);
    const { id } = ctx.parse(idParams, req.params);
    const { tripId } = await guards.route(user, id, "owner");
    await repos.routes.delete(id);
    ctx.notify(tripId, { kind: "trip" }, user.id);
    reply.status(204);
  });

  /** Query 2: each stop's shared city library, with planned flags and votes. */
  app.get("/routes/:id/library", async (req): Promise<StopLibrary[]> => {
    const user = ctx.user(req);
    const { id } = ctx.parse(idParams, req.params);
    await guards.route(user, id, "viewer");
    const [stored, byStop] = await Promise.all([loadOrThrow(id), repos.routes.library(id, user.id)]);
    return stored.stops.map((s) => ({
      stopId: s.id,
      cityCode: s.city.code,
      activities: byStop.get(s.id)?.activities ?? [],
    }));
  });

  /** Add a stop { cityCode, nights, position }. */
  app.post("/routes/:id/stops", async (req, reply) => {
    const user = ctx.user(req);
    const { id } = ctx.parse(idParams, req.params);
    const body = sent<AddStopBody>(req);
    const { view } = await ctx.routeEdits.apply(user, { kind: "addStop", routeId: id, body }, body.version);
    reply.status(201);
    return view;
  });

  /** Reorder: { stopIds: [...], version }. */
  app.put("/routes/:id/order", async (req) => {
    const user = ctx.user(req);
    const { id } = ctx.parse(idParams, req.params);
    const { stopIds, version } = sent<ReorderBody>(req);
    return (await ctx.routeEdits.apply(user, { kind: "reorder", routeId: id, stopIds }, version)).view;
  });

  /** Nights for several stops at once: { nights: [{ stopId, nights }], version }. */
  app.put("/routes/:id/nights", async (req) => {
    const user = ctx.user(req);
    const { id } = ctx.parse(idParams, req.params);
    const { nights, version } = sent<SetNightsBody>(req);
    return (await ctx.routeEdits.apply(user, { kind: "setNights", routeId: id, nights }, version)).view;
  });

  /** Nights, travel mode, travel note, notes. */
  app.patch("/stops/:id", async (req) => {
    const user = ctx.user(req);
    const { id } = ctx.parse(idParams, req.params);
    const body = sent<PatchStopBody>(req);
    return (await ctx.routeEdits.apply(user, { kind: "patchStop", stopId: id, body }, body.version)).view;
  });

  app.delete("/stops/:id", async (req) => {
    const user = ctx.user(req);
    const { id } = ctx.parse(idParams, req.params);
    const { version } = req.query as { version?: number };
    return (await ctx.routeEdits.apply(user, { kind: "deleteStop", stopId: id }, version)).view;
  });

  /** Plan an activity at a stop. Idempotent, so it needs no version. */
  app.put("/stops/:id/plans/:activityId", async (req) => {
    const user = ctx.user(req);
    const { id, activityId } = ctx.parse(planParams, req.params);
    const { role, routeId, tripId } = await guards.stop(user, id, "editor");
    const activity = await guards.activity(user, activityId, "viewer");
    if (activity.tripId !== tripId) throw notFound("Activity");
    const body = ctx.parse(planBody, req.body);
    const raw = (req.body ?? {}) as Record<string, unknown>;
    // Absent fields keep their stored value; null clears them.
    const when = {
      ...("day" in raw ? { day: body.day ?? null } : {}),
      ...("startTime" in raw ? { startTime: body.startTime ?? null } : {}),
      ...("durationMin" in raw ? { durationMin: body.durationMin ?? null } : {}),
    };
    if (!(await repos.routes.plan(id, activityId, when))) {
      throw badRequest("That activity is in a different city from this stop");
    }
    ctx.notify(tripId, { kind: "route", routeId }, user.id);
    return view(routeId, role);
  });

  app.delete("/stops/:id/plans/:activityId", async (req) => {
    const user = ctx.user(req);
    const { id, activityId } = ctx.parse(planParams, req.params);
    const { role, routeId, tripId } = await guards.stop(user, id, "editor");
    await repos.routes.unplan(id, activityId);
    ctx.notify(tripId, { kind: "route", routeId }, user.id);
    return view(routeId, role);
  });

  // --- export (stretch) --------------------------------------------------------

  const filename = (v: RouteView, ext: string) =>
    `${`${v.trip.name}-${v.route.name}`.replace(/[^\w-]+/g, "-").toLowerCase()}.${ext}`;

  app.get("/routes/:id/export.txt", async (req, reply) => {
    const user = ctx.user(req);
    const { id } = ctx.parse(idParams, req.params);
    const v = await ctx.routeEdits.view(user, id);
    reply
      .header("content-type", "text/plain; charset=utf-8")
      .header("content-disposition", `attachment; filename="${filename(v, "txt")}"`);
    return routeToText(v);
  });

  app.get("/routes/:id/export.ics", async (req, reply) => {
    const user = ctx.user(req);
    const { id } = ctx.parse(idParams, req.params);
    const v = await ctx.routeEdits.view(user, id);
    reply
      .header("content-type", "text/calendar; charset=utf-8")
      .header("content-disposition", `attachment; filename="${filename(v, "ics")}"`);
    return routeToIcs(v);
  });
}
