"use client";

import type { DocumentPatch, DocumentsView, DocumentView, FileUrl, GoodToKnowView, HandyBody, HandyView, PackingItemBody, PackingItemPatch, PackingItemView, PackingView } from "@gadaboo/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/components/toast";
import { api, upload } from "./api";
import { useAuth } from "./auth";
import { keys, refreshAfter } from "./query-keys";

/** What a Trip keeps for the road: packing lists, documents, the details to keep at hand and facts about the countries. */

export const errorText = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong");

const useReady = () => useAuth().status === "signedIn";

export function usePacking(tripId: string) {
  const qc = useQueryClient();
  const toast = useToast();
  const key = keys.packing(tripId);
  const query = useQuery({ queryKey: key, queryFn: () => api<PackingView>(`/trips/${tripId}/packing`), enabled: useReady() && Boolean(tripId) });
  const onSettled = () => refreshAfter(qc, { kind: "packing", tripId });
  const onError = (e: unknown) => toast(errorText(e), "error");
  return {
    query,
    add: useMutation({ mutationFn: (body: PackingItemBody) => api<PackingItemView>(`/trips/${tripId}/packing`, { method: "POST", body }), onSettled, onError }),
    patch: useMutation({ mutationFn: ({ id, body }: { id: string; body: PackingItemPatch }) => api<PackingItemView>(`/packing/${id}`, { method: "PATCH", body }), onSettled, onError }),
    // Ticks show straight away; the answer (or a refetch after an error) settles it.
    check: useMutation({
      mutationFn: ({ id, packed }: { id: string; packed: boolean }) => api<PackingItemView>(`/packing/${id}/check`, { method: "POST", body: { packed } }),
      onMutate: async ({ id, packed }) => {
        await qc.cancelQueries({ queryKey: key });
        const tick = (list: PackingItemView[]) => list.map((i) => (i.id === id ? { ...i, packed } : i));
        qc.setQueryData<PackingView>(key, (old) => (old ? { ...old, shared: tick(old.shared), mine: tick(old.mine) } : old));
      },
      onSettled,
      onError,
    }),
    remove: useMutation({ mutationFn: (id: string) => api<void>(`/packing/${id}`, { method: "DELETE" }), onSettled, onError }),
  };
}

export function useDocuments(tripId: string) {
  const qc = useQueryClient();
  const onSettled = () => refreshAfter(qc, { kind: "documents", tripId });
  return {
    query: useQuery({ queryKey: keys.documents(tripId), queryFn: () => api<DocumentsView>(`/trips/${tripId}/documents`), enabled: useReady() && Boolean(tripId) }),
    add: useMutation({ mutationFn: (form: FormData) => upload<DocumentView>(`/trips/${tripId}/documents`, form), onSettled }),
    patch: useMutation({ mutationFn: ({ id, body }: { id: string; body: DocumentPatch }) => api<DocumentView>(`/documents/${id}`, { method: "PATCH", body }), onSettled }),
    remove: useMutation({ mutationFn: (id: string) => api<void>(`/documents/${id}`, { method: "DELETE" }), onSettled }),
  };
}

/**
 * Opens a stored file in a new tab. The tab is opened at once, while the browser still counts it as the person's own
 * click, and sent to the file's short-lived address when that arrives.
 */
export async function openFile(fileId: string): Promise<void> {
  const tab = window.open("", "_blank");
  if (tab) tab.opener = null;
  try {
    const { url } = await api<FileUrl>(`/files/${fileId}`);
    if (tab) tab.location.href = url;
    else window.location.href = url;
  } catch (error) {
    tab?.close();
    throw error;
  }
}

export function useHandy(tripId: string) {
  const qc = useQueryClient();
  const onSettled = () => refreshAfter(qc, { kind: "handy", tripId });
  return {
    query: useQuery({ queryKey: keys.handy(tripId), queryFn: () => api<HandyView>(`/trips/${tripId}/handy`), enabled: useReady() && Boolean(tripId) }),
    save: useMutation({
      mutationFn: ({ id, body }: { id?: string; body: HandyBody }) => (id ? api<HandyView>(`/handy/${id}`, { method: "PUT", body }) : api<HandyView>(`/trips/${tripId}/handy`, { method: "POST", body })),
      onSettled,
    }),
    remove: useMutation({ mutationFn: (id: string) => api<HandyView>(`/handy/${id}`, { method: "DELETE" }), onSettled }),
  };
}

export function useGoodToKnow(routeId: string, version: number | undefined) {
  const ready = useReady();
  return useQuery({
    queryKey: keys.goodToKnow(routeId, version ?? 0),
    queryFn: () => api<GoodToKnowView>(`/routes/${routeId}/good-to-know`),
    enabled: ready && Boolean(routeId) && version !== undefined,
    staleTime: 60 * 60_000,
  });
}

/** Copies text; false when the browser won't allow it. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
