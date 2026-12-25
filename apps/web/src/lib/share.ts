"use client";

import { endpoints, type CopyShareBody, type ShareSettingsBody, type ShareState } from "@gadaboo/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "./auth";
import { call } from "./call";
import { keys, refreshAfter } from "./query-keys";

/** A route's public link (feature 13): the link, its settings and counts, and whether I can change it. */
export function useRouteShare(routeId: string, enabled = true) {
  const ready = useAuth().status === "signedIn";
  return useQuery({
    queryKey: keys.routeShare(routeId),
    queryFn: () => call(endpoints.shares.get, { params: { id: routeId } }),
    enabled: ready && enabled && Boolean(routeId),
  });
}

/** Make the public link, or change whether it shows names or is listed in the gallery. */
export function useSaveShare(routeId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: ShareSettingsBody) => call(endpoints.shares.save, { params: { id: routeId }, body }),
    onSuccess: (share) => qc.setQueryData<ShareState>(keys.routeShare(routeId), (was) => (was ? { ...was, share } : was)),
  });
}

/** Revoke the link: the page then says the trip isn't shared any more. */
export function useRevokeShare(routeId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => call(endpoints.shares.revoke, { params: { id: routeId } }),
    onSuccess: () => qc.setQueryData<ShareState>(keys.routeShare(routeId), (was) => (was ? { ...was, share: null } : was)),
  });
}

/** Copy a shared trip into a new trip of my own. */
export function useCopyShare(slug: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CopyShareBody) => call(endpoints.shares.copy, { params: { slug }, body }),
    onSuccess: () => refreshAfter(qc, { kind: "tripList" }),
  });
}
