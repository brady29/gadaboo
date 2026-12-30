import type {
  AddStopBody,
  PatchRouteBody,
  PatchStopBody,
  PlanBody,
  ReorderBody,
  RouteView,
  SetNightsBody,
  StopLibrary,
} from "@gadaboo/contracts";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { AppContext } from "../app";
import { notFound } from "../errors";
import { routeToIcs, routeToText } from "../services/export";
import { sent } from "./sent";

const idParams = z.object({ id: z.string().min(1) });
const planParams = z.object({ id: z.string().min(1), activityId: z.string().min(1) });

export function routeRoutes(app: FastifyInstance, ctx: AppContext) {
  const { repos } = ctx;

  async function loadOrThrow(routeId: string) {
    const stored = await repos.routes.load(routeId);
    if (!stored) throw notFound("Route");
    return stored;
  }

  /** Stops, cities, planned activities, computed dates and checks. */
  app.get("/routes/:id", { config: { access: { own: "route view" } } }, async (req) => {
    const user = ctx.user(req);
    const { id } = ctx.parse(idParams, req.params);
    return ctx.routeEdits.view(user, id);
  });

  /** Rename, tags, isCurrent. */
  app.patch("/routes/:id", { config: { access: { own: "route write" } } }, async (req) => {
    const user = ctx.user(req);
    const { id } = ctx.parse(idParams, req.params);
    const body = sent<PatchRouteBody>(req);
    return (await ctx.routeEdits.apply(user, { kind: "patchRoute", routeId: id, body }, body.version)).view;
  });

  app.delete("/routes/:id", { config: { access: { route: "owner" } } }, async (req, reply) => {
    const user = ctx.user(req);
    const { id } = ctx.parse(idParams, req.params);
    const { tripId } = ctx.granted(req);
    await repos.routes.delete(id);
    ctx.notify(tripId, { kind: "trip" }, user.id);
    reply.status(204);
  });

  /** Query 2: each stop's shared city library, with planned flags and votes. */
  app.get("/routes/:id/library", { config: { access: { route: "viewer" } } }, async (req): Promise<StopLibrary[]> => {
    const user = ctx.user(req);
    const { id } = ctx.parse(idParams, req.params);
    const [stored, byStop] = await Promise.all([loadOrThrow(id), repos.routes.library(id, user.id)]);
    return stored.stops.map((s) => ({
      stopId: s.id,
      cityCode: s.city.code,
      activities: byStop.get(s.id)?.activities ?? [],
    }));
  });

  /** Add a stop { cityCode, nights, position }. */
  app.post("/routes/:id/stops", { config: { access: { own: "route write" } } }, async (req, reply) => {
    const user = ctx.user(req);
    const { id } = ctx.parse(idParams, req.params);
    const body = sent<AddStopBody>(req);
    const { view } = await ctx.routeEdits.apply(user, { kind: "addStop", routeId: id, body }, body.version);
    reply.status(201);
    return view;
  });

  /** Reorder: { stopIds: [...], version }. */
  app.put("/routes/:id/order", { config: { access: { own: "route write" } } }, async (req) => {
    const user = ctx.user(req);
    const { id } = ctx.parse(idParams, req.params);
    const { stopIds, version } = sent<ReorderBody>(req);
    return (await ctx.routeEdits.apply(user, { kind: "reorder", routeId: id, stopIds }, version)).view;
  });

  /** Nights for several stops at once: { nights: [{ stopId, nights }], version }. */
  app.put("/routes/:id/nights", { config: { access: { own: "route write" } } }, async (req) => {
    const user = ctx.user(req);
    const { id } = ctx.parse(idParams, req.params);
    const { nights, version } = sent<SetNightsBody>(req);
    return (await ctx.routeEdits.apply(user, { kind: "setNights", routeId: id, nights }, version)).view;
  });

  /** Nights, travel mode, travel note, notes. */
  app.patch("/stops/:id", { config: { access: { own: "route write" } } }, async (req) => {
    const user = ctx.user(req);
    const { id } = ctx.parse(idParams, req.params);
    const body = sent<PatchStopBody>(req);
    return (await ctx.routeEdits.apply(user, { kind: "patchStop", stopId: id, body }, body.version)).view;
  });

  app.delete("/stops/:id", { config: { access: { own: "route write" } } }, async (req) => {
    const user = ctx.user(req);
    const { id } = ctx.parse(idParams, req.params);
    const { version } = req.query as { version?: number };
    return (await ctx.routeEdits.apply(user, { kind: "deleteStop", stopId: id }, version)).view;
  });

  /** Plan an activity at a stop. Idempotent, so it needs no version. */
  app.put("/stops/:id/plans/:activityId", { config: { access: { own: "route write" } } }, async (req) => {
    const user = ctx.user(req);
    const { id, activityId } = ctx.parse(planParams, req.params);
    return (await ctx.routeEdits.apply(user, { kind: "plan", stopId: id, activityId, body: sent<PlanBody>(req) })).view;
  });

  app.delete("/stops/:id/plans/:activityId", { config: { access: { own: "route write" } } }, async (req) => {
    const user = ctx.user(req);
    const { id, activityId } = ctx.parse(planParams, req.params);
    return (await ctx.routeEdits.apply(user, { kind: "unplan", stopId: id, activityId })).view;
  });

  // --- export (stretch) --------------------------------------------------------

  const filename = (v: RouteView, ext: string) =>
    `${`${v.trip.name}-${v.route.name}`.replace(/[^\w-]+/g, "-").toLowerCase()}.${ext}`;

  // An export is passed on to others, so it carries the plain entry rules and not those for one person's passport.
  app.get("/routes/:id/export.txt", { config: { access: { own: "route view" } } }, async (req, reply) => {
    const user = ctx.user(req);
    const { id } = ctx.parse(idParams, req.params);
    const v = await ctx.routeEdits.view({ ...user, inProcess: true }, id);
    reply
      .header("content-type", "text/plain; charset=utf-8")
      .header("content-disposition", `attachment; filename="${filename(v, "txt")}"`);
    return routeToText(v);
  });

  app.get("/routes/:id/export.ics", { config: { access: { own: "route view" } } }, async (req, reply) => {
    const user = ctx.user(req);
    const { id } = ctx.parse(idParams, req.params);
    const v = await ctx.routeEdits.view({ ...user, inProcess: true }, id);
    reply
      .header("content-type", "text/calendar; charset=utf-8")
      .header("content-disposition", `attachment; filename="${filename(v, "ics")}"`);
    return routeToIcs(v);
  });
}
