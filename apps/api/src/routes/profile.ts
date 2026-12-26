import { deleteMeBody, payDetailsBody, type DeletedAccount, type MyPayDetails } from "@gadaboo/contracts";
import type { FastifyInstance } from "fastify";
import type { AppContext } from "../app";
import { deleteAccount } from "../services/account";

/** The signed-in person's own private settings: how to be paid back, which passports the rules know, and deleting the account. */
export function profileRoutes(app: FastifyInstance, ctx: AppContext, options: { forgetUser(id: string): void }) {
  const { repos } = ctx;
  const demo = { config: { access: "user", demoMessage: "The demo account can't change its profile" } } as const;

  app.get("/me/pay-details", { config: { access: "user" } }, async (req, reply): Promise<MyPayDetails> => {
    const user = ctx.user(req);
    reply.header("cache-control", "private, no-store");
    return { details: user.isDemo ? [] : (await repos.profiles.get(user.id)).pay };
  });

  app.put("/me/pay-details", demo, async (req): Promise<MyPayDetails> => {
    const user = ctx.user(req);
    const { details } = ctx.parse(payDetailsBody, req.body);
    await repos.profiles.set(user.id, { pay: details });
    return { details };
  });

  /** The passport countries the entry checks can be run for. */
  app.get("/passports", { config: { access: "user" } }, async (req, reply): Promise<{ countries: string[] }> => {
    ctx.user(req);
    reply.header("cache-control", "private, max-age=86400");
    return { countries: ctx.countries.passportCountries };
  });

  /**
   * Deletes the account and what Gadaboo has about it (services/account.ts). It can't be undone, so the words are typed
   * to confirm. The sign-in itself lives with the sign-in provider and is deleted there.
   */
  app.delete("/me", { config: { access: "user", demoMessage: "The demo account can't be deleted" } }, async (req): Promise<DeletedAccount> => {
    const user = ctx.user(req);
    ctx.parse(deleteMeBody, req.body);
    const me = await repos.users.upsert({ id: user.id, guest: user.guest });
    const result = await deleteAccount({ repos, files: ctx.files, demoTripId: ctx.config.DEMO_TRIP_ID ?? null }, user.id, me.email ?? null, req.log);
    options.forgetUser(user.id);
    for (const id of result.deleted) ctx.notify(id, { kind: "deleted" }, user.id);
    for (const id of result.left) {
      ctx.notify(id, { kind: "members" }, user.id);
      ctx.notify(id, { kind: "expenses" }, user.id);
    }
    return result;
  });
}
