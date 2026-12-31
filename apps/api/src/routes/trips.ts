import {
  acceptInviteBody,
  type CreateTripBody,
  compareQuery,
  createInviteBody,
  createRouteBody,
  createTripBody,
  hasRole,
  tripSetupBody,
  patchTripBody,
  roleSchema,
  type CompareResult,
  type Invite,
  type InviteIdea,
  type InvitePreview,
  type RouteView,
  type TripDetail,
} from "@gadaboo/contracts";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { AppContext } from "../app";
import type { AuthUser } from "../auth";
import { namesFor } from "../demo";
import { AppError, badRequest, inviteExpired, notFound, tripChanged } from "../errors";
import { budgetPerPerson, draftRoute, tripShape } from "@gadaboo/rules";
import { arriveModes } from "../services/leg-evidence";
import { AiLimitError } from "../services/ai-budget";
import { idFrom, newToken, nowIso } from "../ids";
import { deleteTrip, leaveTrip } from "../services/account";
import { buildRouteView, summarize } from "../services/route-view";
import { checkGuestTripLimit } from "../services/guests/access";

const idParams = z.object({ id: z.string().min(1) });

/** A first route still being laid out after this long was left behind: the API instance doing it went away. */
const DRAFTING_MS = 60_000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function tripRoutes(app: FastifyInstance, ctx: AppContext) {
  const { repos, guards, config } = ctx;

  async function routeView(routeId: string, role: Parameters<typeof buildRouteView>[1], viewer: AuthUser): Promise<RouteView> {
    const stored = await repos.routes.load(routeId);
    if (!stored) throw notFound("Route");
    return buildRouteView(await ctx.countries.forViewer(stored, viewer), role);
  }

  app.get("/trips", { config: { access: "user" } }, async (req) => {
    const trips = await repos.trips.listForUser(ctx.user(req).id);
    return trips.map((t) => (config.DEMO_TRIP_ID && t.id === config.DEMO_TRIP_ID ? { ...t, demo: true } : t));
  });

  /**
   * A new trip. With must-dos (fixed-date things in cities), the first route is
   * drafted around them: one stop per city in date order, each must-do added to
   * its city's ideas and planned at that stop. With the setup quiz and `plan` on,
   * nothing is drafted here: POST /trips/:id/setup plans the whole route, must-dos
   * included.
   *
   * With a `requestId` it can be sent again without making a second trip: the trip's id is worked out from who asks,
   * the request id and the trip asked for, so the same request finds the trip it made. One still being made, here or
   * by another instance of the API, is waited for; one whose first route was left half laid out is finished.
   */
  app.post("/trips", { config: { access: "user" } }, async (req, reply) => {
    const user = ctx.user(req);
    const { requestId, ...body } = ctx.parse(createTripBody, req.body);
    reply.status(201);
    if (!requestId) return makeTrip(user, body);
    const parts = [user.id, requestId, JSON.stringify(body)];
    const ids = { id: idFrom("trip", ...parts), routeId: idFrom("rt", ...parts) };
    let answer = making.get(ids.id);
    if (!answer) {
      answer = makeTripOnce(user, body, ids).finally(() => making.delete(ids.id));
      making.set(ids.id, answer);
    }
    return answer;
  });

  type NewTrip = Omit<CreateTripBody, "requestId">;
  type MadeTrip = { id: string; routeId: string; missed: ReturnType<typeof draftRoute>["missed"]; setup?: "ready" };
  /** Trips with a request id being made right now, by trip id. */
  const making = new Map<string, Promise<MadeTrip>>();

  async function makeTripOnce(user: AuthUser, body: NewTrip, ids: { id: string; routeId: string }): Promise<MadeTrip> {
    const before = async (): Promise<MadeTrip | null> => {
      for (;;) {
        if (!(await repos.trips.get(ids.id))) return null;
        if (body.setup?.plan) return { ...ids, missed: [], setup: "ready" };
        const since = await repos.trips.drafting(ids.id);
        if (!since) return { ...ids, missed: firstDraft(body).missed };
        if (Date.now() - Date.parse(since) < DRAFTING_MS) {
          // Another instance is laying it out. If that fails, the trip goes and this request makes it.
          await sleep(300);
          continue;
        }
        const now = nowIso();
        if (await repos.trips.moveDrafting(ids.id, since, now)) return finishTrip(user, body, ids, now);
      }
    };
    for (let attempt = 0; ; attempt++) {
      const made = await before();
      if (made) return made;
      try {
        return await makeTrip(user, body, ids);
      } catch (error) {
        // Another instance of the API made it in between: the unique constraint stopped this one, so look again.
        if (attempt === 0 && error instanceof Error && /unique|constraint|already exists/i.test(error.message)) continue;
        throw error;
      }
    }
  }

  /** Lays a new trip's first route out, as the owner through the app's own routes. */
  async function layFirstRoute(user: AuthUser, body: NewTrip, routeId: string) {
    const draft = firstDraft(body);
    const modes = await arriveModes(
      repos.travel,
      draft.stops.map((s) => s.cityCode),
      { date: body.startDate, travellers: body.travellers ?? 1, cabin: body.styleFlight ?? 1 },
    );
    const owner = await ctx.members.as({ id: user.id, name: user.name ?? null, isDemo: user.isDemo });
    // A conflict is an error, not a half-drafted route.
    const laid = await owner.layOut(
      routeId,
      { startDate: body.startDate, stops: draft.stops.map((s, i) => ({ cityCode: s.cityCode, nights: s.nights, arriveMode: modes[i], mustDos: s.mustDos })) },
      "latest",
    );
    const failed = laid.mustDos.failed[0];
    if (failed) throw failed.error;
  }

  /**
   * Finishes a trip whose first route was left behind part way (the mark at `since` is ours now). The stops already in
   * go back out first, so every stop and must-do is laid out from the start; ideas already added are found again. A
   * route that is anything more than a beginning of that draft is one its owner has changed since: it stays as it is.
   */
  async function finishTrip(user: AuthUser, body: NewTrip, ids: { id: string; routeId: string }, since: string): Promise<MadeTrip> {
    const draft = firstDraft(body);
    const owner = await ctx.members.as({ id: user.id, name: user.name ?? null, isDemo: user.isDemo });
    const { trip, stops } = await owner.route(ids.routeId);
    const ours =
      trip.startDate === body.startDate &&
      stops.every((s, i) => {
        const was = draft.stops[i];
        if (s.city.code !== was?.cityCode || s.nights !== was.nights || s.legs.length || s.stays.length || s.notes) return false;
        return s.planned.every((p) => was.mustDos.some((m) => m.title === p.title));
      });
    if (ours) {
      for (const stop of [...stops].reverse()) await owner.removeStop(stop.id, "latest");
      await layFirstRoute(user, body, ids.routeId);
    }
    await repos.trips.moveDrafting(ids.id, since, null);
    return { ...ids, missed: draft.missed };
  }

  // A day trip is home the same day unless the group said otherwise.
  const latestReturnOf = (body: NewTrip) => body.latestReturn ?? (body.shape === "day" ? body.startDate : undefined);
  const firstDraft = (body: NewTrip) => draftRoute(body.startDate, body.mustDos ?? [], latestReturnOf(body) ?? null, body.shape ?? null);

  async function makeTrip(user: AuthUser, body: NewTrip, ids?: { id: string; routeId: string }): Promise<MadeTrip> {
    await checkGuestTripLimit(repos, user);
    const mustDos = body.mustDos ?? [];
    const unknown = (await Promise.all(mustDos.map(async (m) => ((await repos.cities.get(m.cityCode)) ? null : m.cityCode)))).filter(Boolean);
    if (unknown.length) throw badRequest(`Unknown city ${unknown.join(", ")}`);
    const homeCity = body.homeCityCode ? await repos.cities.get(body.homeCityCode) : null;
    if (body.homeCityCode && !homeCity) throw badRequest(`Unknown city ${body.homeCityCode}`);
    const setup = body.setup ?? null;
    const travellers = body.travellers ?? 1;
    const draft = setup?.plan ? null : firstDraft(body);
    // Only a request that can be sent again has anyone to read the mark.
    const draftingAt = ids && draft?.stops.length ? nowIso() : null;
    const { id, routeId } = await repos.trips.create(user.id, {
      ...body,
      latestReturn: latestReturnOf(body),
      homeCity: body.homeCity ?? homeCity?.name,
      home: homeCity ? { code: homeCity.code, lat: homeCity.lat, lon: homeCity.lon } : null,
      budgetPerPerson: setup ? budgetPerPerson(setup.budget, travellers) : null,
      budgetMode: setup ? setup.budget.mode : null,
      setupAnswers: setup ? JSON.stringify({ ...setup, mustDos }) : null,
      draftingAt,
    }, ids);
    if (!draft) return { id, routeId, missed: [], setup: "ready" };
    if (draft.stops.length) {
      try {
        await layFirstRoute(user, body, routeId);
        if (draftingAt) await repos.trips.moveDrafting(id, draftingAt, null);
      } catch (error) {
        // Another instance took it over, thinking this one gone: the trip is theirs to finish.
        if (draftingAt && !(await repos.trips.moveDrafting(id, draftingAt, draftingAt).catch(() => true))) throw error;
        // The caller never hears of a trip whose first route failed, so nothing of it is kept.
        await repos.trips.remove(id).catch((err: unknown) => ctx.log.warn({ err, tripId: id }, "couldn't remove a new trip whose route failed"));
        throw error;
      }
    }
    return { id, routeId, missed: draft.missed };
  }

  /** Trip setup's answers, progress and last result. Poll it while POST /trips/:id/setup runs. */
  app.get("/trips/:id/setup", { config: { access: { trip: "viewer" } } }, async (req) => {
    const { id } = ctx.parse(idParams, req.params);
    return ctx.setup.status(id);
  });

  /**
   * Plans the trip from its quiz: a route with nights, neighbourhoods to stay in, ideas to swipe on, flight
   * estimates and a budget check. The owner can send new answers to plan again (a second plan goes on a new route).
   * 409 while another run is going. `modelOnly` refuses (429) where it would fall back to the rules because the
   * allowance is used: the web starts a trip that way before its maker has an account, whose own allowance is larger.
   */
  app.post("/trips/:id/setup", { config: { access: { trip: "owner" } } }, async (req) => {
    const user = ctx.user(req);
    const { id } = ctx.parse(idParams, req.params);
    const body = ctx.parse(z.object({ answers: tripSetupBody.optional(), modelOnly: z.boolean().optional() }), req.body);
    // Turned away before anything is taken from the allowance: the setup page asks too when a plan started before
    // sign-up is only just under way.
    if ((await ctx.setup.status(id)).state === "running") throw new AppError(409, "conflict", "Trip setup is already running");
    // A plan by the Model is one setup from today's allowance (taken before the claim); the rules planner is free, so
    // once the allowance is used (or guests are paused) the trip is planned by the rules rather than not at all.
    let rulesBecause: string | null = null;
    if (ctx.setup.usesModel) {
      try {
        await ctx.ai.charge(user, "setup");
      } catch (error) {
        if (!(error instanceof AiLimitError) || body.modelOnly) throw error;
        rulesBecause = error.message;
      }
    }
    // New answers are saved by the run's claim, so a run already going keeps its answers (and this one gets a 409).
    const prepared = await ctx.setup.prepare(id, user.id, body.answers, { rulesBecause });
    return rulesBecause ? ctx.setup.run(prepared) : ctx.ai.run(user, "setup", () => ctx.setup.run(prepared));
  });

  /** Countries by name, for the trip setup "where" box. */
  app.get("/countries", { config: { access: "user" } }, async (req) => {
    const { q } = ctx.parse(z.object({ q: z.string().max(60).default("") }), req.query);
    return repos.setup.countries(q);
  });

  /** Trip, members and routes with summary stats (and a checks level for the badge). */
  app.get("/trips/:id", { config: { access: { trip: "viewer" } } }, async (req): Promise<TripDetail> => {
    const user = ctx.user(req);
    const { id } = ctx.parse(idParams, req.params);
    const { role } = ctx.granted(req);
    const [trip, members, routeIds] = await Promise.all([
      repos.trips.get(id),
      repos.trips.members(id),
      repos.trips.routeIds(id),
    ]);
    if (!trip) throw notFound("Trip");
    const routes = await Promise.all(routeIds.map(async (rid) => summarize(await routeView(rid, role, user))));
    routes.sort((a, b) => Number(b.isCurrent) - Number(a.isCurrent) || a.createdAt.localeCompare(b.createdAt));
    return { trip, role, members: namesFor(user, members), routes };
  });

  app.patch("/trips/:id", { config: { access: { trip: "owner" } } }, async (req) => {
    const user = ctx.user(req);
    const { id } = ctx.parse(idParams, req.params);
    const { homeCityCode, ...patch } = ctx.parse(patchTripBody, req.body);
    let home: { code: string; lat: number; lon: number } | null | undefined = undefined;
    if (homeCityCode === null) home = null;
    else if (homeCityCode) {
      const city = await repos.cities.get(homeCityCode);
      if (!city) throw badRequest(`Unknown city ${homeCityCode}`);
      home = { code: city.code, lat: city.lat, lon: city.lon };
      if (!patch.homeCity) patch.homeCity = city.name;
    }
    // An edit to the dates or the shape must leave them agreeing once merged with what is stored, as they must when
    // a trip is made. Other edits (the group size, the home city, archiving) never trip over dates saved earlier.
    let guard: { startDate: string; latestReturn: string | null; shape: string | null } | undefined;
    if (patch.startDate !== undefined || patch.latestReturn !== undefined || patch.shape !== undefined) {
      const stored = await repos.trips.get(id);
      if (!stored) throw notFound("Trip");
      const startDate = patch.startDate ?? stored.startDate;
      const shape = patch.shape ?? tripShape(stored);
      const wasSameDay = stored.latestReturn != null && stored.latestReturn === stored.startDate;
      if (patch.latestReturn === undefined && wasSameDay) {
        // A day trip moved to another day is still home that day; a trip that stops being a day trip has no home-by date.
        if (shape === "day" && startDate !== stored.startDate) patch.latestReturn = startDate;
        else if (shape !== "day") patch.latestReturn = null;
      }
      const latestReturn = patch.latestReturn !== undefined ? patch.latestReturn : (stored.latestReturn ?? null);
      if (latestReturn && latestReturn < startDate) throw badRequest("The home-by date can't be before the start.");
      if (latestReturn && latestReturn === startDate && shape !== "day") throw badRequest("Only a day trip comes home the day it starts.");
      guard = { startDate: stored.startDate, latestReturn: stored.latestReturn ?? null, shape: stored.shape ?? null };
    }
    // Checked against the stored dates: if someone changed them meanwhile, nothing is written.
    if (!(await repos.trips.patch(id, { ...patch, home }, guard)) && guard) throw tripChanged();
    ctx.notify(id, { kind: "trip" }, user.id);
    return repos.trips.get(id);
  });

  /**
   * An owner deletes the trip for everyone, with everything in it. It can't be undone (archiving is the gentle
   * way to put a trip away). The demo's trip can't be deleted: the demo sign-in opens it.
   */
  app.delete("/trips/:id", { config: { access: { trip: "owner" } } }, async (req, reply) => {
    const user = ctx.user(req);
    const { id } = ctx.parse(idParams, req.params);
    if (config.DEMO_TRIP_ID && id === config.DEMO_TRIP_ID) throw badRequest("This is the demo's trip, so it can't be deleted. Archive it instead.");
    await deleteTrip({ repos, files: ctx.files }, id, req.log);
    // Anyone with it open is sent back to their trips.
    ctx.notify(id, { kind: "deleted" }, user.id);
    reply.status(204);
  });

  /** Owner changes a member's role. */
  app.put("/trips/:id/members/:userId", { config: { needsAccount: true, access: { trip: "owner" } } }, async (req) => {
    const user = ctx.user(req);
    const { id, userId } = ctx.parse(idParams.extend({ userId: z.string().min(1) }), req.params);
    const { role } = ctx.parse(z.object({ role: roleSchema }), req.body);
    if (userId === user.id && role !== "owner") throw badRequest("Owners cannot demote themselves");
    const member = await repos.access.tripRole(id, userId);
    if (!member?.role) throw notFound("Member");
    await repos.trips.setMemberRole(id, userId, role);
    ctx.notify(id, { kind: "members" }, user.id);
    return repos.trips.members(id);
  });

  /**
   * The owner removes a member, or any member leaves (their own id).
   * A trip always keeps at least one owner.
   */
  app.delete("/trips/:id/members/:userId", { config: { access: { trip: "viewer" } } }, async (req) => {
    const user = ctx.user(req);
    const { id, userId } = ctx.parse(idParams.extend({ userId: z.string().min(1) }), req.params);
    const leaving = userId === user.id;
    // Any Member may leave. Only an owner removes someone else.
    if (!leaving) await guards.trip(user, id, "owner");
    const members = await repos.trips.members(id);
    const target = members.find((m) => m.id === userId);
    if (!target) throw notFound("Member");
    if (target.role === "owner" && members.filter((m) => m.role === "owner").length === 1) {
      throw badRequest("A trip needs an owner. Make someone else an owner first.");
    }
    await leaveTrip({ repos, files: ctx.files }, id, userId, req.log);
    ctx.notify(id, { kind: "members" }, user.id);
    return leaving ? [] : repos.trips.members(id);
  });

  // --- invites ---------------------------------------------------------------

  app.post("/trips/:id/invites", { config: { needsAccount: true, access: { trip: "owner" } } }, async (req, reply): Promise<Invite> => {
    const user = ctx.user(req);
    const { id } = ctx.parse(idParams, req.params);
    const body = ctx.parse(createInviteBody, req.body);
    const token = newToken();
    const expiresAt = new Date(Date.now() + body.expiresInDays * 86_400_000).toISOString();
    await repos.trips.createInvite(id, user.id, body.role, token, expiresAt);
    reply.status(201);
    return { token, role: body.role, expiresAt, url: `${config.PUBLIC_WEB_URL}/invite/${token}` };
  });

  /** Public preview so the invite page can show the trip name before sign-in. */
  app.get("/invites/:token", { config: { access: "public" } }, async (req): Promise<InvitePreview> => {
    const { token } = ctx.parse(z.object({ token: z.string().min(8) }), req.params);
    const invite = await repos.trips.getInvite(token);
    if (!invite) throw notFound("Invite");
    return { ...invite, expired: invite.expiresAt < new Date().toISOString() };
  });

  /** A few ideas to vote on before signing up. The votes stay in the browser until the invite is accepted. */
  app.get("/invites/:token/ideas", { config: { access: "public" } }, async (req): Promise<InviteIdea[]> => {
    const { token } = ctx.parse(z.object({ token: z.string().min(8) }), req.params);
    const invite = await repos.trips.getInvite(token);
    if (!invite) throw notFound("Invite");
    if (invite.expiresAt < new Date().toISOString()) throw inviteExpired();
    return repos.votes.inviteIdeas(token);
  });

  app.post("/invites/:token/accept", { config: { needsAccount: true, access: { own: "the invite token" } } }, async (req) => {
    const user = ctx.user(req);
    const { token } = ctx.parse(z.object({ token: z.string().min(8) }), req.params);
    const { votes } = ctx.parse(acceptInviteBody, req.body);
    const invite = await repos.trips.getInvite(token);
    if (!invite) throw notFound("Invite");
    if (invite.expiresAt < new Date().toISOString()) throw inviteExpired();
    const current = await repos.access.tripRole(invite.trip.id, user.id);
    // Accepting never downgrades someone who already has a higher role.
    if (!hasRole(current?.role, invite.role)) await repos.trips.setMemberRole(invite.trip.id, user.id, invite.role);
    // Owner invites are single-use; group invites stay valid until they expire.
    if (invite.role === "owner") await repos.trips.deleteInvite(token);
    const role = hasRole(current?.role, invite.role) ? current!.role! : invite.role;
    ctx.notify(invite.trip.id, { kind: "members" }, user.id);
    // Votes made on the invite page before signing up. Only for ideas on this trip.
    if (votes.length) {
      const onTrip = await repos.votes.ideasOnTrip(invite.trip.id, votes.map((v) => v.activityId));
      for (const v of votes) if (onTrip.has(v.activityId)) await repos.activities.vote(invite.trip.id, user.id, v.activityId, v.value);
      ctx.notify(invite.trip.id, { kind: "activities" }, user.id);
    }
    return { tripId: invite.trip.id, role };
  });

  // --- routes in a trip --------------------------------------------------------

  /** New empty route, or a duplicate of { fromRouteId }. */
  app.post("/trips/:id/routes", { config: { access: { trip: "editor" } } }, async (req, reply): Promise<RouteView> => {
    const user = ctx.user(req);
    const { id } = ctx.parse(idParams, req.params);
    const { role } = ctx.granted(req);
    const body = ctx.parse(createRouteBody, req.body);
    let routeId: string;
    if (body.fromRouteId) {
      const source = await repos.routes.load(body.fromRouteId);
      if (!source || source.trip.id !== id) throw notFound("Source route");
      const tags = body.tags ?? source.route.tags.filter((t) => t !== "current");
      routeId = await repos.routes.duplicate(source, body.name ?? `${source.route.name} copy`, tags);
    } else {
      routeId = await repos.routes.create(id, body.name ?? "New route", body.tags ?? []);
    }
    ctx.notify(id, { kind: "trip" }, user.id);
    reply.status(201);
    return routeView(routeId, role, user);
  });

  /** Two routes side by side: shared and unique cities, nights per country, activities gained or lost. */
  app.get("/compare", { config: { access: { route: "viewer", from: "query.a" } } }, async (req): Promise<CompareResult> => {
    const user = ctx.user(req);
    const { a, b } = ctx.parse(compareQuery, req.query);
    const ga = ctx.granted(req);
    const gb = await guards.route(user, b, "viewer");
    const [viewA, viewB, cities, nightsA, nightsB] = await Promise.all([
      routeView(a, ga.role, user),
      routeView(b, gb.role, user),
      repos.routes.compareCities(a, b),
      repos.routes.nightsByCountry(a),
      repos.routes.nightsByCountry(b),
    ]);
    const countries = new Map<string, { country: string; iso: string; a: number; b: number }>();
    for (const n of nightsA) countries.set(n.iso, { country: n.country, iso: n.iso, a: n.nights, b: 0 });
    for (const n of nightsB) {
      const entry = countries.get(n.iso) ?? { country: n.country, iso: n.iso, a: 0, b: 0 };
      entry.b = n.nights;
      countries.set(n.iso, entry);
    }
    const planned = (view: RouteView) => {
      const map = new Map<string, RouteView["stops"][number]["planned"][number]>();
      for (const s of view.stops) for (const p of s.planned) map.set(p.id, p);
      return map;
    };
    const pa = planned(viewA);
    const pb = planned(viewB);
    return {
      a: summarize(viewA),
      b: summarize(viewB),
      ...cities,
      nightsByCountry: [...countries.values()].sort((x, y) => y.a + y.b - (x.a + x.b)),
      activitiesGained: [...pb.values()].filter((p) => !pa.has(p.id)),
      activitiesLost: [...pa.values()].filter((p) => !pb.has(p.id)),
      budget: { a: viewA.budget, b: viewB.budget },
      estimate: { a: viewA.estimate, b: viewB.estimate },
    };
  });
}
