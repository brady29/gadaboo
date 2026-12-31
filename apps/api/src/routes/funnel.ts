import { FUNNEL_STEPS, funnelBody, type FunnelStep, type FunnelView } from "@gadaboo/contracts";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { AppContext } from "../app";
import { forbidden } from "../errors";
import { countStep } from "../services/funnel";

const query = z.object({ days: z.coerce.number().int().min(1).max(365).default(30) });
const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/**
 * The first-party funnel: how many of each step a day, and nothing about who (no cookie, id, address or page). The
 * browser reports the steps the API can't see (POST /funnel, a fixed list); the rest are counted here as the request
 * that makes them succeeds. A browser that sends Do Not Track or Global Privacy Control isn't counted at all.
 */
export function funnelRoutes(app: FastifyInstance, ctx: AppContext) {
  const { repos } = ctx;
  const admins = new Set(ctx.config.ADMIN_USER_IDS);

  app.post("/funnel", { config: { access: "public" } }, async (req, reply) => {
    const { step } = ctx.parse(funnelBody, req.body);
    await countStep(repos, req, step);
    reply.status(204);
  });

  const friendVoted = async (req: FastifyRequest, userId: string, activityId: string): Promise<boolean> => {
    const first = await repos.funnel.firstVoteByFriend(userId, activityId).catch(() => false);
    if (first) await countStep(repos, req, "friend_voted");
    return first;
  };

  app.addHook("onResponse", async (req, reply) => {
    const user = req.authUser;
    if (!user || user.isDemo || reply.statusCode >= 300) return;
    const route = `${req.method} ${req.routeOptions.url ?? ""}`;
    if (route === "POST /trips/:id/invites") await countStep(repos, req, "invite_sent");
    else if (route === "POST /invites/:token/accept") {
      await countStep(repos, req, "invite_accepted");
      // Votes made on the invite page come with it; one that isn't for an idea on the trip matches nothing.
      for (const v of (req.body as { votes?: { activityId: string }[] } | null)?.votes ?? []) if (await friendVoted(req, user.id, v.activityId)) break;
    } else if (route === "PUT /activities/:id/vote" && (req.body as { value?: number } | null)?.value) await friendVoted(req, user.id, (req.params as { id: string }).id);
  });

  app.get("/admin/funnel", { config: { access: { own: "Gadaboo's admins" } } }, async (req): Promise<FunnelView> => {
    const user = ctx.user(req);
    if (user.isDemo || !admins.has(user.id)) throw forbidden("Only Gadaboo's admins can see this");
    const { days } = ctx.parse(query, req.query);
    const to = dayOf(Date.now());
    const from = dayOf(Date.now() - (days - 1) * 86_400_000);
    const totals = Object.fromEntries(FUNNEL_STEPS.map((s) => [s, 0])) as Record<FunnelStep, number>;
    const byDay = new Map<string, Partial<Record<FunnelStep, number>>>();
    for (const { day, step, count } of await repos.funnel.range(from, to)) {
      totals[step] += count;
      byDay.set(day, { ...byDay.get(day), [step]: count });
    }
    return { from, to, totals, days: [...byDay].sort((a, b) => b[0].localeCompare(a[0])).map(([day, counts]) => ({ day, counts })) };
  });
}
