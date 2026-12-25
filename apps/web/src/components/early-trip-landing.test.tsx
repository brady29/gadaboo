import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api";
import { heldEarlyTrip, holdEarlyTrip, type EarlyTrip } from "@/lib/early-trip";
import { EMPTY_DRAFT, loadDraft, saveDraft } from "@/lib/signup-draft";
import { EarlyTripLanding } from "./first-trip";

const api = vi.hoisted(() => vi.fn());
const replace = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api", async (real) => ({ ...(await real<typeof import("@/lib/api")>()), api }));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ me: { id: "ana", name: "Ana" } }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));

const early: EarlyTrip = { token: "guest-token", tripId: "t1", answers: "{}", savedAt: Date.now() };
const onGone = vi.fn();
const open = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <EarlyTripLanding early={early} onGone={onGone} />
    </QueryClientProvider>,
  );

beforeEach(() => {
  window.localStorage.clear();
  api.mockReset();
  replace.mockReset();
  onGone.mockReset();
  holdEarlyTrip(early);
  saveDraft({ ...EMPTY_DRAFT, travellers: 3 });
});
afterEach(cleanup);

describe("opening the trip that was started before sign-up", () => {
  it("keeps the trip and the answers until it has moved, then forgets both", async () => {
    let moved = () => {};
    api.mockImplementation(() => new Promise<void>((r) => (moved = r)));
    open();
    await waitFor(() => expect(api).toHaveBeenCalled());
    // Reloading now finds the same trip again.
    expect(heldEarlyTrip()).toEqual(early);
    moved();
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/trips/t1/setup"));
    expect(heldEarlyTrip()).toBeNull();
    expect(loadDraft()).toBeNull();
  });

  it("offers another try when the claim is turned away for now", async () => {
    api.mockRejectedValueOnce(new ApiError(429, "rate_limited", "Too many requests"));
    open();
    const again = await screen.findByRole("button", { name: "Try again" });
    expect(onGone).not.toHaveBeenCalled();
    expect(heldEarlyTrip()).toEqual(early);
    api.mockResolvedValue(undefined);
    fireEvent.click(again);
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/trips/t1/setup"));
  });

  it("makes the trip from the answers when its guest is gone", async () => {
    api.mockRejectedValueOnce(new ApiError(400, "bad_request", "That guest session has expired"));
    open();
    await waitFor(() => expect(onGone).toHaveBeenCalled());
    expect(heldEarlyTrip()).toBeNull();
    expect(loadDraft()).not.toBeNull();
  });
});
