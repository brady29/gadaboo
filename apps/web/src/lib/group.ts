"use client";

import type { BudgetLimitView, DayDraftBody, DayDraftResult, DayDraftView, PollAnswer, PollOptionBody, PollsView, RainSwapView, RouteView, VotesView } from "@gadaboo/contracts";
import type { TripPace } from "@gadaboo/rules";
import { useMutation, useQuery, useQueryClient, type QueryKey } from "@tanstack/react-query";
import { useToast } from "@/components/toast";
import { api, isConflict } from "./api";
import { useAuth } from "./auth";
import { keys, refreshAfter } from "./query-keys";

/** Deciding as a group: who has voted, polls, each person's limit, and the days made from the votes. */

const useReady = () => useAuth().status === "signedIn";
const failed = (e: unknown, otherwise: string) => (e instanceof Error ? e.message : otherwise);

/** A write whose answer is the whole new view: kept as the cached one. */
function useWrite<V, A>(key: QueryKey, send: (a: A) => Promise<V>, otherwise: string) {
  const qc = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: send,
    onSuccess: (view) => qc.setQueryData(key, view),
    onError: (e) => toast(failed(e, otherwise), "error"),
  });
}

export function useVotes(tripId: string, enabled = true) {
  const ready = useReady();
  return useQuery({ queryKey: keys.votes(tripId), queryFn: () => api<VotesView>(`/trips/${tripId}/votes`), enabled: ready && enabled });
}
export function useVoteDone(tripId: string) {
  const qc = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: (done: boolean) => api<VotesView>(`/trips/${tripId}/votes/done`, { method: "PUT", body: { done } }),
    onSuccess: (view) => {
      const before = qc.getQueryData<VotesView>(keys.votes(tripId));
      qc.setQueryData(keys.votes(tripId), view);
      // The last one done ends the vote, and the days are in the plan already.
      if (before?.round && !view.round) {
        toast("Everyone has voted. I turned the votes into days.", "ok");
        refreshAfter(qc, { kind: "plans", tripId });
      }
    },
    onError: (e) => toast(failed(e, "That didn't save"), "error"),
  });
}
export const useVoteRound = (tripId: string) =>
  useWrite(keys.votes(tripId), (start: boolean) => api<VotesView>(`/trips/${tripId}/votes/round`, start ? { method: "POST", body: { hours: 24 } } : { method: "DELETE" }), "That didn't save");
export function useVoteRemind(tripId: string) {
  const toast = useToast();
  return useMutation({
    mutationFn: (memberId: string | null) => api<{ sent: number; already: number; unreachable: number }>(`/trips/${tripId}/votes/remind`, { method: "POST", body: { memberId } }),
    onSuccess: ({ sent, already, unreachable }) => {
      const people = (n: number) => `${n} ${n === 1 ? "person" : "people"}`;
      if (sent) toast(`Reminded ${people(sent)}${unreachable ? `. I can't reach ${people(unreachable)}: they have notifications off` : ""}`, "ok");
      else if (already) toast("They've had today's reminder. You can send another tomorrow.");
      else toast("I can't reach them: they have notifications and email off. Best to ask them yourself.");
    },
    onError: (e) => toast(failed(e, "I couldn't send that"), "error"),
  });
}

export function usePolls(tripId: string) {
  const ready = useReady();
  return useQuery({ queryKey: keys.polls(tripId), queryFn: () => api<PollsView>(`/trips/${tripId}/polls`), enabled: ready });
}
export const useAddOption = (tripId: string) => useWrite(keys.polls(tripId), (body: PollOptionBody) => api<PollsView>(`/trips/${tripId}/polls`, { method: "POST", body }), "I couldn't add that");
export const useAnswerOption = (tripId: string) =>
  useWrite(keys.polls(tripId), ({ id, answer }: { id: string; answer: PollAnswer | null }) => api<PollsView>(`/poll-options/${id}/answer`, { method: "PUT", body: { answer } }), "That didn't save");
export const useRemoveOption = (tripId: string) => useWrite(keys.polls(tripId), (id: string) => api<PollsView>(`/poll-options/${id}`, { method: "DELETE" }), "I couldn't remove that");
export function useChooseOption(tripId: string) {
  const qc = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: ({ id }: { id: string; said: string }) => api<{ tripId: string; routeId: string | null }>(`/poll-options/${id}/choose`, { method: "POST" }),
    onSuccess: ({ routeId }, { said }) => {
      toast(said, "ok");
      refreshAfter(qc, { kind: "trip", tripId });
      if (routeId) refreshAfter(qc, { kind: "route", tripId, routeId });
    },
    onError: (e) => toast(failed(e, "That didn't save"), "error"),
  });
}

export function useBudgetLimit(tripId: string) {
  const ready = useReady();
  return useQuery({ queryKey: keys.budgetLimit(tripId), queryFn: () => api<BudgetLimitView>(`/trips/${tripId}/budget-limit`), enabled: ready });
}
export const useSetBudgetLimit = (tripId: string) =>
  useWrite(keys.budgetLimit(tripId), (amountCad: number | null) => api<BudgetLimitView>(`/trips/${tripId}/budget-limit`, { method: "PUT", body: { amountCad } }), "That didn't save");

// --- the day draft --------------------------------------------------------------------------------

export interface DraftAsk {
  pace?: TripPace;
  fill: boolean;
  yes: string[];
  no: string[];
}

export function useDayDraft(routeId: string, ask: DraftAsk, enabled: boolean) {
  const ready = useReady();
  const qs = new URLSearchParams({ fill: String(ask.fill), ...(ask.pace ? { pace: ask.pace } : {}), ...(ask.yes.length ? { yes: ask.yes.join(",") } : {}), ...(ask.no.length ? { no: ask.no.join(",") } : {}) }).toString();
  return useQuery({
    queryKey: keys.dayDraft(routeId, qs),
    queryFn: () => api<DayDraftView>(`/routes/${routeId}/day-draft?${qs}`),
    enabled: ready && enabled && Boolean(routeId),
    // Changing the pace keeps the last days on screen until the new ones are in.
    placeholderData: (last) => last,
  });
}
export function useApplyDraft(tripId: string, routeId: string) {
  const qc = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: (body: DayDraftBody) => api<DayDraftResult>(`/routes/${routeId}/day-draft`, { method: "PUT", body }),
    onSuccess: ({ view }) => {
      qc.setQueryData(keys.route(routeId), view);
      refreshAfter(qc, { kind: "plans", tripId, routeId }, { holds: [keys.route(routeId)] });
      toast("Your days are planned. Move anything you like.", "ok");
    },
    onError: (e) => {
      if (isConflict(e)) {
        refreshAfter(qc, { kind: "route", tripId, routeId });
        toast("Someone changed the route just now, so I've redone the days. Have another look.");
      } else toast(failed(e, "I couldn't plan the days"), "error");
    },
  });
}
export function useClearDraft(tripId: string, routeId: string) {
  const qc = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: () => api<RouteView>(`/routes/${routeId}/day-draft`, { method: "DELETE" }),
    onSuccess: (view) => {
      qc.setQueryData(keys.route(routeId), view);
      refreshAfter(qc, { kind: "plans", tripId, routeId }, { holds: [keys.route(routeId)] });
      toast("Taken off. Everything you planned yourselves is still there.", "ok");
    },
    onError: (e) => toast(failed(e, "That didn't save"), "error"),
  });
}
/** Puts the indoor place in the outdoor one's slot. */
export function useRainSwap(tripId: string, routeId: string) {
  const qc = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: async (s: RainSwapView) => {
      await api<RouteView>(`/stops/${s.stopId}/plans/${s.inId}`, { method: "PUT", body: { day: s.stopDay, startTime: s.startTime, durationMin: s.durationMin } });
      return api<RouteView>(`/stops/${s.stopId}/plans/${s.outId}`, { method: "DELETE" });
    },
    onSuccess: (view, s) => {
      qc.setQueryData(keys.route(routeId), view);
      toast(`${s.inTitle} is on the plan instead of ${s.outTitle}`, "ok");
    },
    onError: (e) => toast(failed(e, "That didn't save"), "error"),
    onSettled: () => refreshAfter(qc, { kind: "plans", tripId, routeId }),
  });
}
export function useRainSwaps(routeId: string, enabled: boolean) {
  const ready = useReady();
  return useQuery({ queryKey: keys.rainSwaps(routeId), queryFn: () => api<RainSwapView[]>(`/routes/${routeId}/rain-swaps`), enabled: ready && enabled && Boolean(routeId) });
}
