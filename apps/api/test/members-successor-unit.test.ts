import { describe, expect, it, vi } from "vitest";
import { forbidden, notFound } from "../src/errors";
import { createMemberActions, type MemberActionsContext } from "../src/services/members";

/** A guest's account takes over their session while several of its requests are on their way (services/setup). */
function session(claimedBy: () => Promise<string | null>) {
  const sent: string[] = [];
  const waiting: (() => void)[] = [];
  const ctx = {
    // The account's token takes a moment to sign, which is when a request could go out with the wrong one.
    auth: { issue: async ({ id }: { id: string }) => (id === "account" ? new Promise<string>((r) => waiting.push(() => r(id))) : id) },
    inject: async ({ headers }: { headers: { authorization: string } }) => {
      const who = headers.authorization.replace("Bearer ", "");
      sent.push(who);
      const ok = who === "account";
      return { statusCode: ok ? 200 : 403, json: () => (ok ? { who } : { error: { code: "forbidden", message: "Not on this trip" } }) };
    },
    routeEdits: {
      view: async (editor: { id: string }) => {
        sent.push(`view ${editor.id}`);
        if (editor.id !== "account") throw notFound("Route");
        return { route: { id: "r1", version: 1 }, stops: [] };
      },
      apply: async (editor: { id: string }) => {
        sent.push(`apply ${editor.id}`);
        if (editor.id !== "account") throw forbidden("Not on this trip");
        return { view: { route: { id: "r1", version: 2 }, stops: [] }, added: null };
      },
    },
    live: { hold: (work: () => Promise<unknown>) => work() },
    repos: { access: { stopRole: async () => ({ routeId: "r1", role: "editor" }) } },
  } as unknown as MemberActionsContext;
  return { sent, waiting, owner: createMemberActions(ctx).as({ id: "guest", name: null }, { successor: claimedBy }) };
}

describe("a session whose guest signed up", () => {
  it("sends every refused request again as the account, however they overlap", async () => {
    const claimedBy = vi.fn(async () => "account");
    const { sent, waiting, owner } = session(claimedBy);
    const s = await owner;
    const early = [s.read("/a"), s.read("/b")];
    await vi.waitFor(() => expect(waiting.length).toBeGreaterThan(0));
    // Refused while the account's token is still being signed.
    const late = s.read("/c");
    await new Promise((r) => setTimeout(r, 10));
    waiting.forEach((go) => go());
    expect(await Promise.all([...early, late])).toEqual([{ who: "account" }, { who: "account" }, { who: "account" }]);
    // Each was refused once as the guest and sent once more, and the account was looked up once.
    expect(sent).toEqual(["guest", "guest", "guest", "account", "account", "account"]);
    expect(claimedBy).toHaveBeenCalledOnce();
    expect(s.member.id).toBe("account");
  });

  it.each([
    ["reads the Route", { kind: "patchRoute", routeId: "r1", body: { name: "Slow" } }, ["view guest", "view account", "apply account"]],
    ["makes the write", { kind: "plan", stopId: "s1", activityId: "a1", body: {} }, ["apply guest", "apply account"]],
  ] as const)("%s again as the account when that is what was refused", async (_what, write, expected) => {
    const { sent, waiting, owner } = session(async () => "account");
    const s = await owner;
    const done = s.write(write, "latest");
    await vi.waitFor(() => expect(waiting.length).toBe(1));
    waiting[0]!();
    expect((await done).version).toBe(2);
    expect(sent).toEqual(expected);
  });

  it("passes the refusal on when nobody took over", async () => {
    const { sent, owner } = session(async () => null);
    await expect((await owner).read("/a")).rejects.toThrow("Not on this trip");
    expect(sent).toEqual(["guest"]);
  });
});
