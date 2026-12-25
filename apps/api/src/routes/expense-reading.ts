import type { PayDetailsView, ReceiptReading, StatementReading } from "@gadaboo/contracts";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { AppContext } from "../app";
import type { AuthUser } from "../auth";
import { AppError, notFound } from "../errors";
import { nowIso } from "../ids";
import { ExpenseReaderError, type ExpenseImage } from "../services/expense-reader";
import { buildLedger } from "../services/ledger";
import { multipartScope, readUploads, uploadBodyLimit, UPLOAD_RULES } from "../services/uploads";

const idParams = z.object({ id: z.string().min(1) });

/**
 * Reading expenses from a picture: a bank or card screenshot into rows, or a receipt into items. Both only answer with
 * what was read, for the person to check; nothing is saved here and the picture is dropped. Adding them goes through
 * POST /trips/:id/expenses like any other. Each picture is one "read" from the day's AI allowance.
 *
 * Also how to pay back the people you owe.
 */
export function expenseReadingRoutes(app: FastifyInstance, ctx: AppContext) {
  const { repos, guards } = ctx;

  async function read<T>(req: FastifyRequest, work: (image: ExpenseImage, at: { tripId: string; currency: string; user: AuthUser }) => Promise<T>): Promise<T> {
    const user = ctx.user(req);
    const { id } = ctx.parse(idParams, req.params);
    await guards.trip(user, id, "editor");
    if (!ctx.expenseReader) throw new AppError(503, "unavailable", "Reading pictures needs the AI, which isn't set up here. You can still type it in.");
    const { files } = await readUploads(req, UPLOAD_RULES.expenseImage);
    const image = files[0];
    if (!image) throw new AppError(400, "file_rejected", "Choose a picture to read.");
    const settings = await repos.expenses.settings(id);
    if (!settings) throw notFound("Trip");
    try {
      return await ctx.ai.guard(user, "read", () => work({ mimeType: image.mimeType, base64: image.bytes.toString("base64") }, { tripId: id, currency: settings.currency, user }));
    } catch (error) {
      if (error instanceof ExpenseReaderError) throw new AppError(502, "unavailable", error.message);
      throw error;
    }
  }
  const options = { bodyLimit: uploadBodyLimit(UPLOAD_RULES.expenseImage), config: { demoMessage: "The demo can't read pictures" } };

  multipartScope(app, (scope) => {
    scope.post("/trips/:id/expenses/read-statement", options, (req): Promise<StatementReading> =>
      read(req, async (image, { tripId, currency }) => {
        const { rows, skipped } = await ctx.expenseReader!.statement(image, { today: nowIso().slice(0, 10), currency });
        const have = await repos.expenses.list(tripId);
        const already = (r: (typeof rows)[number]) => have.some((e) => e.kind === "expense" && e.amount === r.amount && e.currency === r.currency && (!r.date || e.date === r.date));
        return { rows: rows.map((r) => ({ ...r, already: already(r) })), skipped };
      }),
    );
    scope.post("/trips/:id/expenses/read-receipt", options, (req): Promise<ReceiptReading> =>
      read(req, (image, { currency }) => ctx.expenseReader!.receipt(image, { today: nowIso().slice(0, 10), currency })),
    );
  });

  /** How to pay the people this member owes when the group settles up now. Nobody else's details, not even that they exist. */
  app.get("/trips/:id/pay-details", async (req, reply): Promise<PayDetailsView> => {
    const user = ctx.user(req);
    const { id } = ctx.parse(idParams, req.params);
    await guards.trip(user, id, "viewer");
    reply.header("cache-control", "private, no-store");
    if (user.isDemo || user.inProcess) return { people: [] };
    const [members, settings, expenses] = await Promise.all([repos.trips.members(id), repos.expenses.settings(id), repos.expenses.list(id)]);
    if (!settings) throw notFound("Trip");
    const people = [...members.map((m) => ({ id: m.id, name: m.name, kind: "member" as const })), ...settings.guests];
    const { settleUp } = buildLedger(id, settings.currency, people, expenses, false);
    // An editor could write down a debt to someone just to read their details, so what the caller recorded or changed
    // doesn't count: without it they must still owe, and the other person still be owed.
    const { balances } = buildLedger(id, settings.currency, people, await repos.expenses.notBy(id, user.id), false);
    const net = new Map(balances.map((b) => [b.personId, b.net]));
    const owed = settleUp.filter((t) => t.from === user.id && (net.get(user.id) ?? 0) < 0 && (net.get(t.to) ?? 0) > 0);
    return { people: await repos.profiles.payFor(id, [...new Set(owed.map((t) => t.to))]) };
  });
}
