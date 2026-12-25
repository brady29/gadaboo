import { channel } from "node:diagnostics_channel";
import type { AuthToken } from "@gadaboo/contracts";
import type { FastifyInstance, HTTPMethods } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SIGN_UP_MESSAGE } from "../src/services/guests/access";
import { signIn, startHarness, type Harness } from "./harness";

/** Which routes a guest may call: each one is asked, so this holds whatever way a route says it needs an account. */

const NEEDS_ACCOUNT = [
  "DELETE /routes/:id/share",
  "DELETE /trips/:id/calendar",
  "DELETE /trips/:id/instagram/accounts/:igsid",
  "DELETE /trips/:id/telegram/chats/:chatId",
  "GET /trips/:id/calendar",
  "GET /trips/:id/instagram",
  "GET /trips/:id/telegram",
  "POST /auth/claim",
  "POST /invites/:token/accept",
  "POST /routes/:id/share",
  "POST /trips/:id/calendar",
  "POST /trips/:id/inbox/address",
  "POST /trips/:id/instagram/code",
  "POST /trips/:id/invites",
  "POST /trips/:id/telegram/code",
  "POST /trips/:id/votes/remind",
  "PUT /trips/:id/members/:userId",
];

const WRITES = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const routes = new Set<string>();
/** Fastify announces each app it makes, which is the only moment to ask to hear about its routes. */
const made = channel("fastify.initialization");
const listen = (message: unknown) =>
  (message as { fastify: FastifyInstance }).fastify.addHook("onRoute", (route) => {
    for (const method of [route.method].flat()) routes.add(`${method} ${route.url}`);
  });

let h: Harness;
let guest: string;
let member: string;

/** Calls a route with made-up ids and no body: a refusal for being a guest comes before either is looked at. */
async function call(route: string, token: string) {
  const [method, pattern] = route.split(" ") as [HTTPMethods, string];
  const res = await h.app.inject({ method: method as "GET", url: pattern.replace(/:\w+/g, "none-such-id"), headers: { authorization: `Bearer ${token}` } });
  let body: { error?: { code?: string; message?: string } } | null = null;
  try {
    body = res.json();
  } catch {
    body = null;
  }
  return { status: res.statusCode, code: body?.error?.code, message: body?.error?.message };
}

beforeAll(async () => {
  made.subscribe(listen);
  try {
    h = await startHarness({ env: { BOOKING_PROVIDER: "none" } });
  } finally {
    made.unsubscribe(listen);
  }
  guest = ((await h.app.inject({ method: "POST", url: "/auth/guest", payload: {} })).json() as AuthToken).token;
  member = (await signIn(h.app, "Has An Account")).token;
});
afterAll(async () => {
  await h?.close();
});

describe("routes that need an account", () => {
  it.each(NEEDS_ACCOUNT)("%s asks a guest to sign up, and not a member", async (route) => {
    expect(routes).toContain(route);
    expect(await call(route, guest)).toEqual({ status: 403, code: "sign_up_needed", message: SIGN_UP_MESSAGE });
    expect((await call(route, member)).code).not.toBe("sign_up_needed");
  });
});

describe("routes open to guests", () => {
  /**
   * Every route that changes something and doesn't ask a guest to sign up first. A new one fails this test until
   * someone decides: add it here, or give it `config: { needsAccount: true }` (inviting, sharing, linking an outside
   * account, or sending to other people).
   */
  it("are the ones decided on", async () => {
    const open: string[] = [];
    for (const route of routes) {
      if (WRITES.has(route.split(" ")[0]!) && (await call(route, guest)).code !== "sign_up_needed") open.push(route);
    }
    expect(open.sort()).toMatchInlineSnapshot(`
      [
        "DELETE /activities/:id",
        "DELETE /activities/:id/save",
        "DELETE /areas/:id",
        "DELETE /areas/:id/watch",
        "DELETE /documents/:id",
        "DELETE /expenses/:id",
        "DELETE /guides/:id",
        "DELETE /handy/:id",
        "DELETE /hotels/:id",
        "DELETE /legs/:id",
        "DELETE /legs/:id/watch",
        "DELETE /mcp",
        "DELETE /me",
        "DELETE /me/ai-apps",
        "DELETE /me/push-subscriptions",
        "DELETE /messages/:id",
        "DELETE /packing/:id",
        "DELETE /poll-options/:id",
        "DELETE /routes/:id",
        "DELETE /routes/:id/day-draft",
        "DELETE /stops/:id",
        "DELETE /stops/:id/plans/:activityId",
        "DELETE /stops/:id/stays/:hotelId",
        "DELETE /todos/:id",
        "DELETE /trips/:id",
        "DELETE /trips/:id/assistant",
        "DELETE /trips/:id/ledger/guests/:guestId",
        "DELETE /trips/:id/members/:userId",
        "DELETE /trips/:id/votes/round",
        "PATCH /activities/:id",
        "PATCH /activities/:id/place",
        "PATCH /areas/:id",
        "PATCH /documents/:id",
        "PATCH /expenses/:id",
        "PATCH /guides/:id",
        "PATCH /hotels/:id",
        "PATCH /legs/:id",
        "PATCH /me",
        "PATCH /me/notifications",
        "PATCH /messages/:id",
        "PATCH /packing/:id",
        "PATCH /routes/:id",
        "PATCH /stops/:id",
        "PATCH /todos/:id",
        "PATCH /trips/:id",
        "POST /activities",
        "POST /activities/:id/comments",
        "POST /activities/:id/lookup",
        "POST /admin/guides/:id/review",
        "POST /areas",
        "POST /auth/demo",
        "POST /auth/dev-login",
        "POST /auth/guest",
        "POST /bookings/checkout",
        "POST /camera",
        "POST /changesets/:id/undo",
        "POST /cities",
        "POST /funnel",
        "POST /guides/:id/report",
        "POST /hotels",
        "POST /inbound/postmark",
        "POST /inbox/:id/accept",
        "POST /inbox/:id/dismiss",
        "POST /inbox/:id/lookup",
        "POST /inbox/:id/undo",
        "POST /instagram/webhook",
        "POST /mcp",
        "POST /me/agreement",
        "POST /me/ai-apps",
        "POST /me/inbox/:id/assign",
        "POST /me/inbox/:id/dismiss",
        "POST /me/notifications/test",
        "POST /me/push-subscriptions",
        "POST /messages/:id/proposals/:proposalId/apply",
        "POST /messages/:id/proposals/:proposalId/dismiss",
        "POST /packing/:id/check",
        "POST /poll-options/:id/choose",
        "POST /routes/:id/home-legs",
        "POST /routes/:id/stops",
        "POST /seed",
        "POST /shares/:slug/copy",
        "POST /stops/:id/legs",
        "POST /telegram/webhook",
        "POST /todos/:id/check",
        "POST /trips",
        "POST /trips/:id/assistant",
        "POST /trips/:id/assistant/proposals/:proposalId/apply",
        "POST /trips/:id/assistant/proposals/:proposalId/dismiss",
        "POST /trips/:id/chat",
        "POST /trips/:id/chat/suggestions",
        "POST /trips/:id/chat/transcribe",
        "POST /trips/:id/documents",
        "POST /trips/:id/expenses",
        "POST /trips/:id/expenses/read-receipt",
        "POST /trips/:id/expenses/read-statement",
        "POST /trips/:id/guides",
        "POST /trips/:id/guides/write-up",
        "POST /trips/:id/handy",
        "POST /trips/:id/inbox",
        "POST /trips/:id/inbox/upload",
        "POST /trips/:id/ledger/guests",
        "POST /trips/:id/ledger/merge",
        "POST /trips/:id/packing",
        "POST /trips/:id/polls",
        "POST /trips/:id/routes",
        "POST /trips/:id/saved/:activityId",
        "POST /trips/:id/seed",
        "POST /trips/:id/settlements",
        "POST /trips/:id/setup",
        "POST /trips/:id/todos",
        "POST /trips/:id/votes/round",
        "POST /webhooks/booking/:provider",
        "PUT /activities/:id/save",
        "PUT /activities/:id/vote",
        "PUT /areas/:id/vote",
        "PUT /areas/:id/watch",
        "PUT /handy/:id",
        "PUT /hotels/:id/vote",
        "PUT /legs/:id/watch",
        "PUT /me/pay-details",
        "PUT /me/taste",
        "PUT /poll-options/:id/answer",
        "PUT /routes/:id/day-draft",
        "PUT /routes/:id/nights",
        "PUT /routes/:id/order",
        "PUT /stops/:id/plans/:activityId",
        "PUT /stops/:id/stays/:hotelId",
        "PUT /trips/:id/assistant/settings",
        "PUT /trips/:id/budget-limit",
        "PUT /trips/:id/chat/read",
        "PUT /trips/:id/ledger",
        "PUT /trips/:id/reminders",
        "PUT /trips/:id/telegram/chats/:chatId/mirror",
        "PUT /trips/:id/votes/done",
      ]
    `);
  });
});
