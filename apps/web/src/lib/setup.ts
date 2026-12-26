"use client";

import { endpoints, type TripSetupResult } from "@gadaboo/contracts";
import { useQuery } from "@tanstack/react-query";
import { ApiError } from "./api";
import { useAuth } from "./auth";
import { call } from "./call";
import { keys } from "./query-keys";

export const PLANNER_NAME: Record<TripSetupResult["planner"], string> = {
  gemini: "Gemini",
  rules: "Gadaboo's built-in rules",
};

/**
 * Plans the trip. Null when it is being planned already (it was started before sign-up, or in another tab): that run is
 * the one to watch, so it is not an error.
 */
export async function runTripSetup(tripId: string): Promise<TripSetupResult | null> {
  try {
    return await call(endpoints.trips.runSetup, { params: { id: tripId }, body: {} });
  } catch (error) {
    if (error instanceof ApiError && error.status === 409) return null;
    throw error;
  }
}

/** The trip's setup status; polled while a run is going. */
export function useTripSetup(tripId: string, poll = false) {
  const { status } = useAuth();
  return useQuery({
    queryKey: keys.tripSetup(tripId),
    queryFn: () => call(endpoints.trips.setup, { params: { id: tripId } }),
    enabled: status === "signedIn" && Boolean(tripId),
    refetchInterval: (q) => (poll || q.state.data?.state === "running" ? 1200 : false),
  });
}

