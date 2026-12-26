import { handyBody, hasRole, type HandyBody, type HandyView } from "@gadaboo/contracts";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { AppContext } from "../app";
import type { AuthUser } from "../auth";
import { badRequest, forbidden, notFound } from "../errors";
import { newId, nowIso } from "../ids";

const idParams = z.object({ id: z.string().min(1) });
const MOST = 50;

/**
 * "Keep at hand" on Trip home: door codes, wifi, the host's number. Members see it and editors change it. These routes
 * are the only readers: no share, copy, export, demo visitor or AI request ever gets it, and calls the API makes to
 * itself (the agent's tools go through those) are refused here too.
 */
export function handyRoutes(app: FastifyInstance, ctx: AppContext) {
  const { repos } = ctx;

  async function list(tripId: string, canEdit: boolean): Promise<HandyView> {
    return { items: await repos.handy.list(tripId), canEdit };
  }

  async function guardItem(user: AuthUser, id: string) {
    const found = user.inProcess ? null : await repos.handy.role(id, user.id);
    if (!found?.role) throw notFound("Note");
    if (!hasRole(found.role, "editor")) throw forbidden("This needs the editor role on the trip");
    return found.tripId;
  }

  /** The parts of a note that go with its kind. */
  async function fields(user: AuthUser, tripId: string, body: z.output<typeof handyBody>) {
    if (body.stopId && (await repos.access.stopRole(body.stopId, user.id))?.tripId !== tripId) throw badRequest("Choose a stop on this trip");
    return { kind: body.kind, label: body.label || null, value: body.value, secret: body.kind === "wifi" ? body.secret || null : null, stopId: body.stopId ?? null };
  }

  app.get("/trips/:id/handy", { config: { access: { trip: "viewer" } } }, async (req, reply): Promise<HandyView> => {
    const user = ctx.user(req);
    const { id } = ctx.parse(idParams, req.params);
    const { role } = ctx.granted(req);
    reply.header("cache-control", "private, no-store");
    if (user.isDemo || user.inProcess) return { items: [], canEdit: false };
    return list(id, hasRole(role, "editor"));
  });

  app.post<{ Body: HandyBody }>("/trips/:id/handy", { config: { access: { trip: "editor" } } }, async (req, reply): Promise<HandyView> => {
    const user = ctx.user(req);
    const { id } = ctx.parse(idParams, req.params);
    const props = await fields(user, id, ctx.parse(handyBody, req.body));
    if ((await repos.handy.list(id)).length >= MOST) throw badRequest(`You can keep up to ${MOST} of these`);
    if (!(await repos.handy.create(id, { id: newId("hn"), ...props, createdBy: user.id, createdAt: nowIso() }))) throw notFound("Trip");
    ctx.notify(id, { kind: "handy" }, user.id);
    reply.status(201);
    return list(id, true);
  });

  app.put<{ Body: HandyBody }>("/handy/:id", { config: { access: { own: "role on the note's trip" } } }, async (req): Promise<HandyView> => {
    const user = ctx.user(req);
    const { id } = ctx.parse(idParams, req.params);
    const tripId = await guardItem(user, id);
    await repos.handy.update(id, await fields(user, tripId, ctx.parse(handyBody, req.body)));
    ctx.notify(tripId, { kind: "handy" }, user.id);
    return list(tripId, true);
  });

  app.delete("/handy/:id", { config: { access: { own: "role on the note's trip" } } }, async (req, reply) => {
    const user = ctx.user(req);
    const { id } = ctx.parse(idParams, req.params);
    const tripId = await guardItem(user, id);
    await repos.handy.remove(id);
    ctx.notify(tripId, { kind: "handy" }, user.id);
    reply.status(204);
  });
}
