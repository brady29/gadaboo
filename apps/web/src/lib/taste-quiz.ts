"use client";

import { endpoints, type Taste, type TasteInput, type TasteView } from "@gadaboo/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "./auth";
import { call } from "./call";
import { keys, refreshAfter } from "./query-keys";

/** The taste quiz (spec feature 6): the signed-in person's answers, the "this or that" pairs, and a trip's members. */

export function useMyTaste() {
  const { status, me } = useAuth();
  return useQuery({
    queryKey: keys.taste.mine,
    queryFn: () => call(endpoints.taste.mine),
    enabled: status === "signedIn" && !me?.isDemo,
    staleTime: 5 * 60_000,
  });
}

/** The answers that say something (not "Not now"), or null. */
export function answeredTaste(view: TasteView | undefined): Taste | null {
  return view?.taste && !view.taste.skipped ? view.taste : null;
}

export function useTastePairs(enabled: boolean) {
  return useQuery({ queryKey: keys.taste.pairs, queryFn: () => call(endpoints.taste.pairs), enabled, staleTime: 10 * 60_000 });
}

export function useSaveTaste() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: TasteInput) => call(endpoints.taste.save, { body }),
    onSuccess: (view) => {
      qc.setQueryData(keys.taste.mine, view);
      refreshAfter(qc, { kind: "taste" });
    },
  });
}

export function useTripTastes(tripId: string) {
  return useQuery({ queryKey: keys.taste.trip(tripId), queryFn: () => call(endpoints.taste.trip, { params: { id: tripId } }), enabled: Boolean(tripId), staleTime: 5 * 60_000 });
}
