"use client";

import { endpoints, type WatchBody } from "@gadaboo/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "./auth";
import { call } from "./call";
import { keys } from "./query-keys";

/** What a watch is on: a flight leg, or an area's typical stay price. */
export type WatchKind = "legs" | "areas";

export function useWatch(kind: WatchKind, id: string, enabled = true) {
  const ready = useAuth().status === "signedIn";
  return useQuery({
    queryKey: keys.watch(kind, id),
    queryFn: () => (kind === "legs" ? call(endpoints.watches.leg, { params: { id } }) : call(endpoints.watches.area, { params: { id } })),
    enabled: ready && enabled,
    staleTime: 60_000,
  });
}

/** Start, change or stop a watch. The trip's flight lines are refreshed too, since they show who watches. */
export function useChangeWatch(kind: WatchKind, id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (change: { on: true; body: WatchBody } | { on: false }) => {
      if (kind === "legs") return change.on ? call(endpoints.watches.setLeg, { params: { id }, body: change.body }) : call(endpoints.watches.removeLeg, { params: { id } });
      return change.on ? call(endpoints.watches.setArea, { params: { id }, body: change.body }) : call(endpoints.watches.removeArea, { params: { id } });
    },
    onSuccess: (data) => {
      qc.setQueryData(keys.watch(kind, id), data);
      if (kind === "legs") void qc.invalidateQueries({ queryKey: keys.flightPrices.trips });
    },
  });
}

const inDollars = (n: number) => `$${Math.round(n).toLocaleString("en-CA")}`;

/** "Tell me if it drops 15% or reaches $900": what a watch is waiting for, in a line. */
export function watchSummary(watch: { thresholdPct: number; targetCad: number | null; baselineCad: number | null }, unit = "", money: (n: number) => string = inDollars): string {
  const per = unit ? ` ${unit}` : "";
  const drop = watch.baselineCad != null ? `drops ${watch.thresholdPct}% below ${money(watch.baselineCad)}${per}` : `drops ${watch.thresholdPct}% from the first price found`;
  return watch.targetCad != null ? `You'll hear if it ${drop}, or reaches ${money(watch.targetCad)}${per}.` : `You'll hear if it ${drop}.`;
}

/** The other people watching, by first name: "Sam and Rae also watch this." Empty when nobody else does. */
export function othersWatching(watchers: { name: string; mine: boolean }[]): string {
  const names = watchers.filter((w) => !w.mine).map((w) => w.name.split(" ")[0] || w.name);
  if (!names.length) return "";
  const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
  const mineToo = watchers.some((w) => w.mine);
  return `${list} ${mineToo ? "also " : ""}watch${names.length === 1 ? "es" : ""} this.`;
}
