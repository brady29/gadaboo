import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "./api";

const api = vi.hoisted(() => vi.fn());
vi.mock("./api", async (real) => ({ ...(await real<typeof import("./api")>()), api }));
const { runTripSetup } = await import("./setup");

beforeEach(() => void api.mockReset());

describe("planning a trip from its setup page", () => {
  it("leaves a run that is already going to it", async () => {
    api.mockRejectedValueOnce(new ApiError(409, "conflict", "Trip setup is already running"));
    expect(await runTripSetup("t1")).toBeNull();
    expect(api).toHaveBeenCalledWith("/trips/t1/setup", { method: "POST", body: {} });
  });

  it("passes on any other refusal, and the plan", async () => {
    api.mockRejectedValueOnce(new ApiError(403, "forbidden", "Not on this trip"));
    await expect(runTripSetup("t1")).rejects.toThrow("Not on this trip");
    api.mockResolvedValueOnce({ planner: "rules" });
    expect(await runTripSetup("t1")).toEqual({ planner: "rules" });
  });
});
