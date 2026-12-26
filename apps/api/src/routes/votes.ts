import {
  budgetLimitBody,
  dayDraftBody,
  dayDraftQuery,
  hasRole,
  pollAnswerBody,
  pollOptionBody,
  voteDoneBody,
  voteRemindBody,
  voteRoundBody,
  type BudgetLimitView,
  type DayDraftResult,
  type DayDraftView,
  type PollOptionView,
  type PollsView,
  type RainSwapView,
  type Role,
  type RouteView,
  type VotesView,
} from "@gadaboo/contracts";
import { daysBetween } from "@gadaboo/rules";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { AppContext } from "../app";
import type { AuthUser } from "../auth";
import { namesFor } from "../demo";
import { badRequest, forbidden, notFound, versionConflict } from "../errors";
import { createDayDrafts } from "../services/day-draft";
import { MemberActionError } from "../services/members";
import { createVoteRounds } from "../services/vote-rounds";

const idParams = z.object({ id: z.string().min(1) });

/** Deciding as a group: finishing a vote, deadlines and nudges, the day draft, polls, and private budget limits. */
export function voteRoutes(app: FastifyInstance, ctx: AppContext) {
  const { repos } = ctx;
  const drafts = createDayDrafts(repos);
  const rounds = createVoteRounds({
    repos,
    drafts,
    notices: ctx.notices,
    log: ctx.log,
    notify: (tripId, routeId) => {
      ctx.notify(tripId, { kind: "votes" }, "system");
      if (routeId) ctx.notify(tripId, { kind: "route", routeId }, "system");
    },
  });

  // --- who has voted -----------------------------------------------------------------------------

  async function votesView(tripId: string, user: AuthUser, role: Role): Promise<VotesView> {
    const [members, progress, round, veto] = await Promise.all([repos.trips.members(tripId), repos.votes.progress(tripId), repos.votes.round(tripId), repos.votes.veto(tripId, user.id)]);
    const by = new Map(progress.map((p) => [p.id, p]));
    return {
      tripId,
      members: namesFor(
        user,
        members.map((m) => ({ id: m.id, name: m.name, started: (by.get(m.id)?.votes ?? 0) > 0, done: by.get(m.id)?.done ?? false })),
      ),
      round: round?.endsAt ? { endsAt: round.endsAt, startedBy: round.startedByName ? namesFor(user, [{ name: round.startedByName }])[0]!.name : null } : null,
      plannedAt: round?.plannedAt ?? null,
      mine: { votes: by.get(user.id)?.votes ?? 0, done: by.get(user.id)?.done ?? false, veto },
      canEdit: hasRole(role, "editor"),
    };
  }

  app.get("/trips/:id/votes", { config: { access: { trip: "viewer" } } }, async (req): Promise<VotesView> => {
    const user = ctx.user(req);
    const { id } = ctx.parse(idParams, req.params);
    const { role } = ctx.granted(req);
    // Whoever opens the trip after a deadline ends it. The demo account changes nothing, not even this.
    if (!user.isDemo) await rounds.settle(id);
    return votesView(id, user, role);
  });

  app.put("/trips/:id/votes/done", { config: { access: { trip: "viewer" } } }, async (req): Promise<VotesView> => {
    const user = ctx.user(req);
    const { id } = ctx.parse(idParams, req.params);
    const { role } = ctx.granted(req);
    const { done } = ctx.parse(voteDoneBody, req.body);
    await repos.votes.setDone(id, user.id, done);
    ctx.notify(id, { kind: "votes" }, user.id);
    await rounds.settle(id);
    return votesView(id, user, role);
  });

  app.post("/trips/:id/votes/round", { config: { access: { trip: "editor" } } }, async (req): Promise<VotesView> => {
    const user = ctx.user(req);
    const { id } = ctx.parse(idParams, req.params);
    const { role } = ctx.granted(req);
    const { hours } = ctx.parse(voteRoundBody, req.body);
    const endsAt = new Date(Date.now() + hours * 3_600_000).toISOString();
    await repos.votes.startRound(id, user.id, endsAt);
    ctx.notify(id, { kind: "votes" }, user.id);
    const trip = await repos.trips.get(id);
    await tell(id, (await repos.trips.members(id)).filter((m) => m.id !== user.id), {
      title: `${user.name ?? "Someone"} started a vote for ${trip?.name ?? "your trip"}`,
      body: `Vote on the ideas in the next ${hours === 24 ? "24 hours" : `${hours} hour${hours === 1 ? "" : "s"}`}. Then I'll turn the votes into days.`,
      dedupeKey: `vote-start:${id}:${endsAt}`,
    });
    return votesView(id, user, role);
  });

  app.delete("/trips/:id/votes/round", { config: { access: { trip: "editor" } } }, async (req): Promise<VotesView> => {
    const user = ctx.user(req);
    const { id } = ctx.parse(idParams, req.params);
    const { role } = ctx.granted(req);
    await repos.votes.stopRound(id);
    ctx.notify(id, { kind: "votes" }, user.id);
    return votesView(id, user, role);
  });

  async function tell(tripId: string, people: { id: string }[], notice: { title: string; body: string; dedupeKey: string }) {
    const results = await Promise.all(
      people.map((m) =>
        ctx.notices.send(m.id, { kind: "vote", tripId, url: `/trips/${tripId}/swipe`, ...notice }).catch((err: unknown) => {
          ctx.log.warn({ err }, "couldn't send a voting notice");
          return null;
        }),
      ),
    );
    return { sent: results.filter((r) => r?.status === "sent").length, already: results.filter((r) => r?.status === "duplicate").length };
  }

  /** Nudges members who haven't finished voting, at most once a day each. */
  app.post("/trips/:id/votes/remind", { config: { access: { trip: "editor" }, needsAccount: true } }, async (req): Promise<{ sent: number; already: number; unreachable: number }> => {
    const user = ctx.user(req);
    const { id } = ctx.parse(idParams, req.params);
    const { memberId } = ctx.parse(voteRemindBody, req.body);
    const [progress, trip] = await Promise.all([repos.votes.progress(id), repos.trips.get(id)]);
    const waiting = progress.filter((m) => !m.done && m.id !== user.id && (!memberId || m.id === memberId));
    if (memberId && !waiting.length) throw notFound("Member who hasn't voted");
    const { sent, already } = await tell(id, waiting, {
      title: `${user.name ?? "Your group"} is waiting for your votes`,
      body: `Have your say on ${trip?.name ?? "the trip"}. A few minutes of yes and no is enough.`,
      dedupeKey: `vote-nudge:${id}`,
    });
    return { sent, already, unreachable: waiting.length - sent - already };
  });

  // --- the day draft -----------------------------------------------------------------------------

  const optionsOf = (o: { pace?: DayDraftView["pace"]; fill?: boolean; yes: string[]; no: string[] }) => ({ ...(o.pace ? { pace: o.pace } : {}), fill: o.fill ?? true, dayTrips: o.yes, noDayTrips: o.no });

  /** What the votes would make of the route's days. Nothing is written. */
  app.get("/routes/:id/day-draft", { config: { access: { route: "viewer" } } }, async (req): Promise<DayDraftView> => {
    const user = ctx.user(req);
    const { id } = ctx.parse(idParams, req.params);
    const found = await drafts.preview(id, optionsOf(ctx.parse(dayDraftQuery, req.query)), user.id);
    if (!found) throw notFound("Route");
    return found.draft;
  });

  app.put("/routes/:id/day-draft", { config: { access: { route: "editor" } } }, async (req): Promise<DayDraftResult> => {
    const user = ctx.user(req);
    const { id } = ctx.parse(idParams, req.params);
    const { tripId } = ctx.granted(req);
    const body = ctx.parse(dayDraftBody, req.body);
    const draft = await drafts.apply(id, body.version, optionsOf(body), user.id);
    if (!draft) throw notFound("Route");
    ctx.notify(tripId, { kind: "route", routeId: id }, user.id);
    return { draft, view: await ctx.routeEdits.view(user, id) };
  });

  /** Takes back what the draft did, except what someone has changed since. */
  app.delete("/routes/:id/day-draft", { config: { access: { route: "editor" } } }, async (req): Promise<RouteView> => {
    const user = ctx.user(req);
    const { id } = ctx.parse(idParams, req.params);
    const { tripId } = ctx.granted(req);
    if ((await repos.routes.clearDraft(id)) == null) throw versionConflict();
    ctx.notify(tripId, { kind: "route", routeId: id }, user.id);
    return ctx.routeEdits.view(user, id);
  });

  app.get("/routes/:id/rain-swaps", { config: { access: { route: "viewer" } } }, async (req): Promise<RainSwapView[]> => {
    const { id } = ctx.parse(idParams, req.params);
    const swaps = await drafts.rainSwaps(id);
    if (!swaps) throw notFound("Route");
    return swaps;
  });

  // --- polls: when is everyone free, and where to go ---------------------------------------------------

  async function pollsView(tripId: string, user: AuthUser, role: Role): Promise<PollsView> {
    const [members, rows] = await Promise.all([repos.trips.members(tripId), repos.votes.options(tripId)]);
    const people = namesFor(user, members.map((m) => ({ id: m.id, name: m.name })));
    const options = rows.map((o): PollOptionView => {
      const answer = new Map(o.answers.map((a) => [a.userId, a.answer]));
      const count = (a: string) => people.filter((p) => answer.get(p.id) === a).length;
      const dates = o.poll === "dates";
      return {
        id: o.id,
        poll: o.poll,
        from: o.from,
        to: o.to,
        city: o.city,
        yes: count("yes"),
        maybe: count("maybe"),
        no: count("no"),
        mine: answer.get(user.id) ?? null,
        cant: dates ? people.filter((p) => answer.get(p.id) === "no").map((p) => p.name) : [],
        waiting: dates ? people.filter((p) => !answer.has(p.id)).map((p) => p.name) : [],
        best: false,
      };
    });
    for (const poll of ["dates", "place"] as const) {
      const inPoll = options.filter((o) => o.poll === poll && o.yes + o.maybe > 0);
      const score = (o: PollOptionView) => o.yes * 2 + o.maybe - o.no * 2;
      const top = Math.max(...inPoll.map(score));
      for (const o of inPoll) o.best = score(o) === top;
    }
    return { tripId, people: people.length, options, canEdit: hasRole(role, "editor"), isOwner: role === "owner" };
  }

  app.get("/trips/:id/polls", { config: { access: { trip: "viewer" } } }, async (req): Promise<PollsView> => {
    const user = ctx.user(req);
    const { id } = ctx.parse(idParams, req.params);
    const { role } = ctx.granted(req);
    return pollsView(id, user, role);
  });

  app.post("/trips/:id/polls", { config: { access: { trip: "editor" } } }, async (req, reply): Promise<PollsView> => {
    const user = ctx.user(req);
    const { id } = ctx.parse(idParams, req.params);
    const { role } = ctx.granted(req);
    const body = ctx.parse(pollOptionBody, req.body);
    if (body.poll === "dates") {
      if (body.to < body.from) throw badRequest("The last day can't be before the first.");
      if (daysBetween(body.from, body.to) > 365) throw badRequest("That's more than a year. Pick closer dates.");
    } else if (!(await repos.cities.get(body.cityCode))) throw badRequest(`Unknown city ${body.cityCode}`);
    const added = await repos.votes.addOption(id, user.id, body);
    if (!added) throw badRequest("That's already an option, or there are 12 already.");
    // Whoever suggests something is up for it.
    await repos.votes.answer(added, user.id, "yes");
    ctx.notify(id, { kind: "votes" }, user.id);
    reply.status(201);
    return pollsView(id, user, role);
  });

  async function guardOption(user: AuthUser, id: string, minimum: Role) {
    const found = await repos.votes.option(id, user.id);
    if (!found?.role) throw notFound("Option");
    if (!hasRole(found.role, minimum)) throw forbidden(`This needs the ${minimum} role on the trip`);
    return found as typeof found & { role: Role };
  }

  app.put("/poll-options/:id/answer", { config: { access: { own: "role on the option's trip" } } }, async (req): Promise<PollsView> => {
    const user = ctx.user(req);
    const { id } = ctx.parse(idParams, req.params);
    const option = await guardOption(user, id, "viewer");
    const { answer } = ctx.parse(pollAnswerBody, req.body);
    await repos.votes.answer(id, user.id, answer);
    ctx.notify(option.tripId, { kind: "votes" }, user.id);
    return pollsView(option.tripId, user, option.role);
  });

  app.delete("/poll-options/:id", { config: { access: { own: "role on the option's trip" } } }, async (req): Promise<PollsView> => {
    const user = ctx.user(req);
    const { id } = ctx.parse(idParams, req.params);
    const option = await guardOption(user, id, "editor");
    await repos.votes.removeOption(id);
    ctx.notify(option.tripId, { kind: "votes" }, user.id);
    return pollsView(option.tripId, user, option.role);
  });

  /** Settles on an option: the trip takes the dates (the owner's call), or the place joins the current route. */
  app.post("/poll-options/:id/choose", { config: { access: { own: "role on the option's trip" } } }, async (req): Promise<{ tripId: string; routeId: string | null }> => {
    const user = ctx.user(req);
    const { id } = ctx.parse(idParams, req.params);
    const option = await guardOption(user, id, "editor");
    if (option.poll === "dates") {
      if (option.role !== "owner") throw forbidden("Only the trip's owner can change its dates");
      const as = await ctx.members.as({ id: user.id, name: user.name ?? null, isDemo: user.isDemo });
      await as.patchTrip(option.tripId, { startDate: option.dateFrom!, latestReturn: option.dateTo! });
      return { tripId: option.tripId, routeId: null };
    }
    const routeId = await repos.trips.currentRouteId(option.tripId);
    if (!routeId) throw notFound("Route");
    const as = await ctx.members.as({ id: user.id, name: user.name ?? null, isDemo: user.isDemo });
    // Added at the version the check was made on: two editors choosing at once must not both add it.
    for (let attempt = 0; ; attempt++) {
      const view = await as.route(routeId);
      if (view.stops.some((s) => s.city.code === option.cityCode)) break;
      const trip = view.trip;
      // The first stop takes the trip's nights when it has an end, so there is something to plan on straight away.
      const nights = !view.stops.length && trip.latestReturn ? Math.min(60, Math.max(0, daysBetween(trip.startDate, trip.latestReturn))) : 3;
      try {
        await as.addStop(routeId, { cityCode: option.cityCode!, nights }, { version: view.route.version });
        break;
      } catch (e) {
        if (attempt >= 3 || !(e instanceof MemberActionError) || e.kind !== "conflict") throw e;
      }
    }
    return { tripId: option.tripId, routeId };
  });

  // --- what each person can spend ----------------------------------------------------------------------

  /** The group's number shows from three answers, always rounded: with two, each could work out the other's. */
  async function budgetView(tripId: string, user: AuthUser): Promise<BudgetLimitView> {
    const rows = await repos.votes.budgets(tripId);
    const amounts = rows.flatMap((r) => (r.amount != null ? [r.amount] : []));
    const needed = 3;
    const lowest = Math.min(...amounts);
    return {
      mine: rows.find((r) => r.id === user.id)?.amount ?? null,
      answered: amounts.length,
      people: rows.length,
      needed,
      groupLimitCad: amounts.length >= needed ? Math.floor(lowest / 50) * 50 : null,
    };
  }

  app.get("/trips/:id/budget-limit", { config: { access: { trip: "viewer" } } }, async (req): Promise<BudgetLimitView> => {
    const user = ctx.user(req);
    const { id } = ctx.parse(idParams, req.params);
    return budgetView(id, user);
  });

  app.put("/trips/:id/budget-limit", { config: { access: { trip: "viewer" } } }, async (req): Promise<BudgetLimitView> => {
    const user = ctx.user(req);
    const { id } = ctx.parse(idParams, req.params);
    const { amountCad } = ctx.parse(budgetLimitBody, req.body);
    await repos.votes.setBudget(id, user.id, amountCad);
    // No name on it: only that the number of answers changed.
    ctx.notify(id, { kind: "votes" }, "system");
    return budgetView(id, user);
  });
}
