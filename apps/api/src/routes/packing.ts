import { hasRole, packingCheckBody, packingItemBody, packingItemPatch, type PackingItemView, type PackingView } from "@gadaboo/contracts";
import { stayClimate, suggestedPacking } from "@gadaboo/rules";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { AppContext } from "../app";
import type { AuthUser } from "../auth";
import { namesFor } from "../demo";
import { badRequest, forbidden, notFound } from "../errors";
import { newId, nowIso } from "../ids";
import { buildRouteView } from "../services/route-view";

const idParams = z.object({ id: z.string().min(1) });
const MOST_ITEMS = 200;

/**
 * Packing lists. The shared list: members see it, editors change it, and whoever brings a thing can tick it. Each
 * member's own list: only theirs, whatever their role; the repository's queries never return anyone else's, so to
 * everyone else (owners too) it doesn't exist.
 */
export function packingRoutes(app: FastifyInstance, ctx: AppContext) {
  const { repos, guards } = ctx;

  async function guardItem(user: AuthUser, id: string) {
    const found = await repos.packing.get(id, user.id);
    if (!found?.role) throw notFound("Item");
    return { ...found, role: found.role };
  }

  /** Only the shared list's changes are anyone else's business, and not who made them. */
  const tell = (tripId: string, item: Pick<PackingItemView, "list">) => {
    if (item.list === "shared") ctx.notify(tripId, { kind: "packing" }, "");
  };

  async function onTrip(tripId: string, memberId: string) {
    if (!(await repos.trips.members(tripId)).some((m) => m.id === memberId)) throw badRequest("Choose someone on the trip");
  }

  async function suggestionsFor(tripId: string, have: PackingItemView[]): Promise<PackingView["suggestions"]> {
    const routeId = await repos.trips.currentRouteId(tripId);
    const stored = routeId ? await repos.routes.load(routeId) : null;
    if (!stored?.stops.length) return [];
    const view = buildRouteView(stored, "viewer");
    const [{ items: climate }, home] = await Promise.all([ctx.climate.forCities([...new Set(view.stops.map((s) => s.city.code))]), repos.trips.home(tripId)]);
    const countries = [...new Map(view.stops.map((s) => [s.country.iso, s.country.name]))].map(([iso, name]) => ({ iso, name, plugs: ctx.countries.facts(iso).plugs }));
    const taken = new Set(have.map((i) => i.label.toLowerCase()));
    return suggestedPacking({
      nights: view.checks.totalNights,
      climates: view.stops.flatMap((s) => {
        const c = climate[s.city.code] ? stayClimate(climate[s.city.code]!, s.arrive, s.depart) : null;
        return c ? [c] : [];
      }),
      countries,
      homePlugs: home?.iso ? ctx.countries.facts(home.iso).plugs : [],
      plans: view.stops.flatMap((s) => s.planned.map((p) => p.title)),
      hasFlights: view.stops.some((s) => s.arriveMode === "flight"),
      abroad: countries.length > 1 || Boolean(home?.iso && countries.some((c) => c.iso !== home.iso)),
    }).filter((s) => !taken.has(s.label.toLowerCase()));
  }

  app.get("/trips/:id/packing", { config: { access: { trip: "viewer" } } }, async (req): Promise<PackingView> => {
    const user = ctx.user(req);
    const { id } = ctx.parse(idParams, req.params);
    const { role } = ctx.granted(req);
    const [items, members] = await Promise.all([repos.packing.list(id, user.id), repos.trips.members(id)]);
    const canEdit = hasRole(role, "editor") && !user.isDemo;
    const suggestions = user.isDemo ? [] : await suggestionsFor(id, items);
    return {
      tripId: id,
      members: namesFor(user, members.map((m) => ({ id: m.id, name: m.name }))),
      shared: items.filter((i) => i.list === "shared"),
      mine: items.filter((i) => i.list === "mine"),
      canEdit,
      canKeepOwn: !user.isDemo,
      suggestions: suggestions.filter((s) => canEdit || s.list === "mine"),
    };
  });

  app.post("/trips/:id/packing", { config: { access: { own: "the item's list" }, demoMessage: "The demo can't change packing lists" } }, async (req, reply): Promise<PackingItemView> => {
    const user = ctx.user(req);
    const { id } = ctx.parse(idParams, req.params);
    const body = ctx.parse(packingItemBody, req.body);
    await guards.trip(user, id, body.list === "mine" ? "viewer" : "editor");
    if (body.list === "mine" && body.bringer) throw badRequest("Your own list is yours to bring");
    if (body.bringer) await onTrip(id, body.bringer);
    const ownerId = body.list === "mine" ? user.id : null;
    if ((await repos.packing.count(id, ownerId)) >= MOST_ITEMS) throw badRequest(`A list holds up to ${MOST_ITEMS} things`);
    const created = await repos.packing.create(id, {
      id: newId("pk"),
      label: body.label,
      quantity: body.quantity ?? null,
      ownerId,
      bringer: body.bringer ?? null,
      packed: false,
      createdBy: user.id,
      createdAt: nowIso(),
    });
    if (!created) throw notFound("Trip");
    tell(id, created);
    reply.status(201);
    return created;
  });

  app.patch("/packing/:id", { config: { access: { own: "the item's list" } } }, async (req): Promise<PackingItemView> => {
    const user = ctx.user(req);
    const { id } = ctx.parse(idParams, req.params);
    const { item, tripId, role } = await guardItem(user, id);
    if (item.list === "shared" && !hasRole(role, "editor")) throw forbidden("This needs the editor role on the trip");
    const body = ctx.parse(packingItemPatch, req.body);
    if (body.bringer && item.list === "mine") throw badRequest("Your own list is yours to bring");
    if (body.bringer) await onTrip(tripId, body.bringer);
    const updated = await repos.packing.update(id, {
      ...(body.label !== undefined ? { label: body.label } : {}),
      ...(body.quantity !== undefined ? { quantity: body.quantity } : {}),
      ...(body.bringer !== undefined ? { bringer: body.bringer } : {}),
    });
    if (!updated) throw notFound("Item");
    tell(tripId, updated);
    return updated;
  });

  app.post("/packing/:id/check", { config: { access: { own: "the item's list and bringer" } } }, async (req): Promise<PackingItemView> => {
    const user = ctx.user(req);
    const { id } = ctx.parse(idParams, req.params);
    const { item, tripId, role } = await guardItem(user, id);
    if (item.list === "shared" && !hasRole(role, "editor") && item.bringer !== user.id) throw forbidden("Only editors, or whoever brings it, can tick this");
    const { packed } = ctx.parse(packingCheckBody, req.body);
    const updated = await repos.packing.update(id, { packed });
    if (!updated) throw notFound("Item");
    tell(tripId, updated);
    return updated;
  });

  app.delete("/packing/:id", { config: { access: { own: "the item's list" } } }, async (req, reply) => {
    const user = ctx.user(req);
    const { id } = ctx.parse(idParams, req.params);
    const { item, tripId, role } = await guardItem(user, id);
    if (item.list === "shared" && !hasRole(role, "editor")) throw forbidden("This needs the editor role on the trip");
    await repos.packing.remove(id);
    tell(tripId, item);
    reply.status(204);
  });
}
