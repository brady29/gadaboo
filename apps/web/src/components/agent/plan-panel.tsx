"use client";

import type { AssistantTurn } from "@gadaboo/contracts";
import { shortDate } from "@gadaboo/rules";
import Link from "next/link";
import { useEffect } from "react";
import { changedStops } from "@/lib/plan-line";
import { useRoute, useTrip } from "@/lib/queries";
import { routeHref } from "@/lib/routes";
import { XIcon } from "../icons";
import { ErrorNote, Spinner } from "../ui";

/** The trip's plan beside the conversation: its stops as a line, the ones this chat changed in yellow until undone. */
export function PlanPanel({ tripId, turns, over, onClose }: { tripId: string; turns: AssistantTurn[]; /** Drawn over the conversation, for want of room beside it. */ over: boolean; onClose: () => void }) {
  const trip = useTrip(tripId);
  const routes = trip.data?.routes;
  const current = routes?.find((r) => r.isCurrent) ?? routes?.[0];
  const route = useRoute(current?.id ?? "");
  const view = route.data;
  const changed = view ? changedStops(turns, view) : null;
  const people = trip.data?.trip.travellers ?? 1;
  useEffect(() => {
    if (!over) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose, over]);
  return (
    <aside
      aria-label="The plan"
      data-testid="agent-plan"
      className={`flex shrink-0 flex-col bg-card ${over ? "absolute inset-y-0 right-0 z-30 w-full md:w-80 md:border-l md:border-line md:shadow-2xl" : "w-80 border-l border-line"}`}
    >
      <div className="flex h-14 shrink-0 items-center justify-between border-b border-line pl-[18px] pr-2">
        <h2 className="title text-lg font-bold">The plan</h2>
        <button id="plan-hide" onClick={onClose} aria-label="Close the plan" className="grid h-11 w-11 place-items-center rounded-lg text-ink-soft hover:bg-paper-2 hover:text-ink">
          <XIcon className="h-[18px] w-[18px]" />
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-[18px] py-4 text-[13px] leading-normal text-ink-soft">
        {trip.error || route.error ? <ErrorNote error={trip.error ?? route.error} /> : null}
        {!view && (trip.isPending || (current && route.isPending)) ? <Spinner /> : null}
        {trip.data && !current ? <p>No route yet. Ask Gadaboo to plan one, or start it from the trip.</p> : null}
        {view ? (
          <>
            <p className="mb-3.5">
              {shortDate(view.trip.startDate)} to {shortDate(view.checks.returnDate)}, {people} {people === 1 ? "person" : "people"}
            </p>
            <ol>
              {view.stops.map((s, i) => {
                const mine = changed?.has(s.id);
                const booked = s.stays.some((st) => st.status === "booked");
                return (
                  <li key={s.id} className="relative pb-5 pl-[30px]" data-testid="agent-stop" data-changed={mine || undefined}>
                    {i < view.stops.length - 1 ? <span aria-hidden className="absolute -bottom-1.5 left-2.5 top-3 w-0.5 bg-ink" /> : null}
                    <span aria-hidden className={`absolute left-[5px] top-[5px] h-3 w-3 rounded-full border-[3px] border-ink ${mine ? "bg-accent" : "bg-card"}`} />
                    <span className="flex items-center justify-between gap-2 text-[15px] font-semibold text-ink">
                      <span className="min-w-0 truncate">{s.city.name}</span>
                      <span className={`shrink-0 text-[13px] font-medium tabular-nums ${mine ? "rounded bg-accent px-1.5 text-on-accent" : ""}`}>
                        {s.nights ? `${s.nights} ${s.nights === 1 ? "night" : "nights"}` : "Day visit"}
                        {mine ? <span className="sr-only">, changed in this chat</span> : null}
                      </span>
                    </span>
                    {s.nights ? `${shortDate(s.arrive)} to ${shortDate(s.depart)}` : shortDate(s.arrive)}
                    {s.nights ? <span className={`block ${booked ? "text-ok" : ""}`}>{booked ? "Hotel booked" : "No hotel yet"}</span> : null}
                  </li>
                );
              })}
            </ol>
            <Link href={routeHref(tripId, view.route.id)} className="font-medium text-sky underline-offset-2 hover:underline">
              Open the full plan
            </Link>
          </>
        ) : null}
      </div>
    </aside>
  );
}
