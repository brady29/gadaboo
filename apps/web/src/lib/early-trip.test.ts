// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "./api";
import { EMPTY_DRAFT, loadDraft, saveDraft, type SignupDraft } from "./signup-draft";

const api = vi.hoisted(() => vi.fn());
vi.mock("./api", async (real) => ({ ...(await real<typeof import("./api")>()), api }));
const { claimEarlyTrip, claimIsGone, heldEarlyTrip, readyEarlyTrip, settleEarlyTrip, startEarlyTrip } = await import("./early-trip");

const draft: SignupDraft = { ...EMPTY_DRAFT, places: [{ kind: "country", country: { iso: "JP", name: "Japan", cities: 20 } }], travellers: 3 };
const calls = () => api.mock.calls.map(([path, o]) => `${o?.method ?? "GET"} ${path} ${o?.token}`);
const guest = vi.fn(async () => "guest-token");
let made = 0;

beforeEach(() => {
  made = 0;
  window.localStorage.clear();
  guest.mockClear();
  api.mockReset();
  api.mockImplementation(async (path: string) => (path === "/trips" ? { id: `t${++made}` } : undefined));
});
afterEach(() => vi.useRealTimers());

describe("starting the trip before there is an account", () => {
  it("makes it as a guest, starts the planning, and keeps it for after sign-up", async () => {
    expect(await startEarlyTrip(draft, guest)).toBe(true);
    expect(calls()).toEqual(["POST /trips guest-token", "POST /trips/t1/setup guest-token"]);
    // The AI planner or nothing: a guest over the limit mustn't settle for the rules' plan.
    expect(api.mock.calls[1]![1].body).toEqual({ modelOnly: true });
    expect(await readyEarlyTrip()).toMatchObject({ token: "guest-token", tripId: "t1" });
  });

  it("leaves it be when the answers are the same, and replaces it, as the same guest, when they change", async () => {
    await startEarlyTrip(draft, guest);
    await startEarlyTrip({ ...draft, savedAt: 99 }, guest);
    // Liking an idea in the demo isn't a new answer: it becomes a vote later.
    await startEarlyTrip({ ...draft, ideas: [{ cityCode: "TYO", title: "Senso-ji" }] }, guest);
    expect(made).toBe(1);
    await startEarlyTrip({ ...draft, travellers: 5 }, guest);
    expect(guest).toHaveBeenCalledOnce();
    expect(calls()).toContain("DELETE /trips/t1 guest-token");
    expect(heldEarlyTrip()?.tripId).toBe("t2");
  });

  it("replaces a trip that is already gone", async () => {
    await startEarlyTrip(draft, guest);
    api.mockImplementationOnce(async () => {
      throw new ApiError(404, "not_found", "Gone");
    });
    expect(await startEarlyTrip({ ...draft, travellers: 5 }, guest)).toBe(true);
    expect(heldEarlyTrip()?.tripId).toBe("t2");
  });

  it("fails quietly, keeping nothing, so the trip is made after sign-up instead", async () => {
    guest.mockRejectedValueOnce(new Error("Too many guests"));
    expect(await startEarlyTrip(draft, guest)).toBe(false);
    expect(await readyEarlyTrip()).toBeNull();
    // Planning that is refused doesn't lose the trip (its setup page starts it), and isn't said to be under way.
    api.mockImplementation(async (path: string) => {
      if (path === "/trips") return { id: "t1" };
      throw new ApiError(429, "ai_busy", "Gadaboo is busy, sign in to keep going.");
    });
    expect(await startEarlyTrip(draft, guest)).toBe(false);
    expect(await readyEarlyTrip()).toMatchObject({ tripId: "t1" });
  });

  it("doesn't wait for the plan, only long enough to hear a refusal", async () => {
    vi.useFakeTimers();
    api.mockImplementation((path: string) => (path === "/trips" ? Promise.resolve({ id: "t1" }) : new Promise(() => {})));
    const start = startEarlyTrip(draft, guest);
    await vi.advanceTimersByTimeAsync(1_500);
    expect(await start).toBe(true);
  });

  it("stays held while it is claimed, so leaving half way opens the same trip next time", async () => {
    await startEarlyTrip(draft, guest);
    const early = (await readyEarlyTrip())!;
    api.mockImplementationOnce(() => new Promise(() => {}));
    void claimEarlyTrip(early);
    await vi.waitFor(() => expect(api).toHaveBeenLastCalledWith("/auth/claim", { method: "POST", body: { guestToken: "guest-token" } }));
    expect(await readyEarlyTrip()).toEqual(early);
  });

  it("is opened while the saved answers are still the ones it was made from", async () => {
    await startEarlyTrip(draft, guest);
    saveDraft(draft);
    expect(await readyEarlyTrip()).toMatchObject({ answers: expect.any(String), token: "guest-token" });
    // The press that asked for the trip isn't an answer.
    saveDraft({ ...draft, finished: true });
    expect(await readyEarlyTrip()).toMatchObject({ token: "guest-token" });
    expect(calls().some((c) => c.startsWith("DELETE"))).toBe(false);
  });

  it("is thrown away when an answer was changed after it started, and the new answers stay", async () => {
    await startEarlyTrip(draft, guest);
    const { tripId } = heldEarlyTrip()!;
    saveDraft({ ...draft, travellers: 7 });
    expect(await readyEarlyTrip()).toBeNull();
    expect(heldEarlyTrip()).toBeNull();
    expect(calls()).toContain(`DELETE /trips/${tripId} guest-token`);
    expect(loadDraft()?.travellers).toBe(7);
  });

  it("is only gone for good when the guest is, not when the claim is turned away for now", () => {
    for (const status of [400, 403, 404]) expect(claimIsGone(new ApiError(status, "bad_request", "x"))).toBe(true);
    for (const status of [401, 408, 429, 500, 503]) expect(claimIsGone(new ApiError(status, "bad_request", "x"))).toBe(false);
    expect(claimIsGone(new TypeError("Failed to fetch"))).toBe(false);
  });

  it("is waited for by someone quicker than it", async () => {
    let go = (_: { id: string }) => {};
    api.mockImplementationOnce(() => new Promise((r) => (go = r)));
    void startEarlyTrip(draft, guest);
    const taken = readyEarlyTrip();
    await vi.waitFor(() => expect(api).toHaveBeenCalled());
    go({ id: "slow" });
    expect(await taken).toMatchObject({ tripId: "slow" });
  });

  it("is given up on when it is stuck, and thrown away if it turns up later", async () => {
    let go = (_: { id: string }) => {};
    api.mockImplementationOnce(() => new Promise((r) => (go = r)));
    const start = startEarlyTrip(draft, guest);
    await vi.waitFor(() => expect(api).toHaveBeenCalled());
    await settleEarlyTrip(5);
    go({ id: "late" });
    expect(await start).toBe(false);
    expect(calls()).toContain("DELETE /trips/late guest-token");
    expect(heldEarlyTrip()).toBeNull();
  });

  it("is forgotten after a week, or when it can't be read", async () => {
    await startEarlyTrip(draft, guest);
    expect(heldEarlyTrip(Date.now() + 8 * 24 * 60 * 60 * 1000)).toBeNull();
    window.localStorage.setItem("gadaboo.early-trip", "{nope");
    expect(heldEarlyTrip()).toBeNull();
  });
});
