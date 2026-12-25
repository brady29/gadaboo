// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "./api";
import { EMPTY_DRAFT, type SignupDraft } from "./signup-draft";

const api = vi.hoisted(() => vi.fn());
vi.mock("./api", async (real) => ({ ...(await real<typeof import("./api")>()), api }));
const { heldEarlyTrip, settleEarlyTrip, startEarlyTrip, takeEarlyTrip } = await import("./early-trip");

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
    expect(await takeEarlyTrip()).toMatchObject({ token: "guest-token", tripId: "t1" });
    // Taken once.
    expect(await takeEarlyTrip()).toBeNull();
  });

  it("leaves it be when the answers are the same, and replaces it, as the same guest, when they change", async () => {
    await startEarlyTrip(draft, guest);
    await startEarlyTrip({ ...draft, savedAt: 99 }, guest);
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
    expect(await takeEarlyTrip()).toBeNull();
    // Planning that can't start doesn't lose the trip: its setup page starts it.
    api.mockImplementation(async (path: string) => {
      if (path === "/trips") return { id: "t1" };
      throw new Error("offline");
    });
    expect(await startEarlyTrip(draft, guest)).toBe(true);
  });

  it("is waited for by someone quicker than it", async () => {
    let go = (_: { id: string }) => {};
    api.mockImplementationOnce(() => new Promise((r) => (go = r)));
    void startEarlyTrip(draft, guest);
    const taken = takeEarlyTrip();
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
