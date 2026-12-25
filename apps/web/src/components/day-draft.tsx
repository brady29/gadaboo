"use client";

import { MUST_DOS_PER_CITY, type DayDraftView, type RouteView } from "@gadaboo/contracts";
import { dayDate, hopLabel, type DraftItem, type LeftOut, type StopDraft, type TripPace } from "@gadaboo/rules";
import Link from "next/link";
import { useState } from "react";
import { useConfirm } from "@/components/confirm";
import { Button, ErrorNote, Label, Select, Spinner } from "@/components/ui";
import { useApplyDraft, useClearDraft, useDayDraft } from "@/lib/group";

const PACE: Record<TripPace, string> = { relaxed: "Relaxed: up to 3 a day", balanced: "Balanced: up to 5 a day", packed: "Packed: up to 7 a day" };
const ROLE: Partial<Record<DraftItem["role"], string>> = { lunch: "Lunch", dinner: "Dinner", day_trip: "Day trip" };
const KIND: Record<StopDraft["days"][number]["kind"], string | null> = { arrival: "You arrive, so it starts late", leaving: "You leave, so it ends early", full: null, away: "Travelling" };

function DraftRow({ item }: { item: DraftItem }) {
  return (
    <li className="flex gap-3 text-sm" data-testid="draft-item" data-activity={item.activityId}>
      <span className="w-12 shrink-0 font-mono text-xs leading-5 text-ink-soft">{item.startTime ?? "Any"}</span>
      <span className="min-w-0 flex-1">
        {item.travel ? <span className="block text-xs text-ink-faint">{hopLabel(item.travel)}</span> : null}
        <span className="font-medium">{item.title}</span>
        {ROLE[item.role] ? <span className="text-ink-soft"> · {ROLE[item.role]}</span> : null}
        <span className="block text-xs text-ink-soft">{item.kept ? "You planned this" : item.why}</span>
      </span>
    </li>
  );
}

function LeftOutList({ items }: { items: (LeftOut & { cityName?: string })[] }) {
  return (
    <ul className="mt-1.5 space-y-1.5">
      {items.map((l) => (
        <li key={l.activityId} className="text-sm" data-testid="left-out" data-reason={l.reason}>
          <span className="font-medium">{l.title}</span>
          <span className="block text-xs text-ink-soft">
            {l.message}
            {l.ups ? ` ${l.ups} yes vote${l.ups === 1 ? "" : "s"}.` : ""}
          </span>
        </li>
      ))}
    </ul>
  );
}

/**
 * "Plan our days": what the group's votes make of each day, to look over before anything is written. Nothing a person
 * planned is moved. Below the days it says which liked ideas didn't fit and why, and who has nothing of theirs in it.
 */
export function DayDraftPanel({ tripId, route, canEdit, onClose }: { tripId: string; route: RouteView; canEdit: boolean; onClose: () => void }) {
  const routeId = route.route.id;
  const [pace, setPace] = useState<TripPace | undefined>(undefined);
  const [fill, setFill] = useState(true);
  const [trips, setTrips] = useState<Record<string, boolean>>({});
  const ask = { ...(pace ? { pace } : {}), fill, yes: Object.keys(trips).filter((id) => trips[id]), no: Object.keys(trips).filter((id) => trips[id] === false) };
  const draft = useDayDraft(routeId, ask, true);
  const apply = useApplyDraft(tripId, routeId);
  const clear = useClearDraft(tripId, routeId);
  const confirm = useConfirm();
  const d: DayDraftView | undefined = draft.data;
  const total = d?.stops.reduce((n, s) => n + s.days.reduce((m, x) => m + x.items.length, 0), 0) ?? 0;
  const leftOut = d?.stops.filter((s) => s.leftOut.length) ?? [];
  const missed = leftOut.reduce((n, s) => n + s.leftOut.length, 0) + (d?.elsewhere.length ?? 0);
  return (
    <section className="rounded-2xl border border-line bg-card" aria-labelledby="day-draft" data-testid="day-draft" aria-busy={draft.isFetching}>
      <header className="flex items-start justify-between gap-3 p-4 pb-2">
        <div>
          <h2 id="day-draft" className="font-semibold">
            Plan our days
          </h2>
          <p className="mt-0.5 text-sm text-ink-soft">
            I put the group&apos;s favourites on days near each other, around opening hours, daylight and meals. Anything you planned yourselves stays where it is.
          </p>
        </div>
        <Button size="sm" variant="ghost" onClick={onClose}>
          Close
        </Button>
      </header>
      <div className="flex flex-wrap items-end gap-x-4 gap-y-2 px-4 pb-3">
        <div>
          <Label htmlFor="draft-pace">Pace</Label>
          <Select id="draft-pace" value={pace ?? d?.pace ?? "balanced"} onChange={(e) => setPace(e.target.value as TripPace)}>
            {(Object.keys(PACE) as TripPace[]).map((p) => (
              <option key={p} value={p}>
                {PACE[p]}
              </option>
            ))}
          </Select>
        </div>
        <label className="flex min-h-10 items-center gap-2 text-sm">
          <input type="checkbox" className="h-4 w-4 accent-ink" checked={fill} onChange={(e) => setFill(e.target.checked)} />
          Fill gaps with well-known places
        </label>
      </div>
      {draft.isPending ? (
        <div className="px-4 pb-4">
          <Spinner label="Planning your days" />
        </div>
      ) : draft.error ? (
        <div className="px-4 pb-4">
          <ErrorNote error={draft.error} />
        </div>
      ) : d ? (
        <>
          {d.unlucky.you || d.unlucky.others ? (
            <p className="mx-4 mb-3 rounded-lg bg-warn/10 px-3 py-2 text-sm" data-testid="unlucky">
              {d.unlucky.you
                ? `None of your favourites are in this plan yet${d.unlucky.others ? `, nor are those of ${d.unlucky.others} other${d.unlucky.others === 1 ? "" : "s"}` : ""}.`
                : `${d.unlucky.others} of you ${d.unlucky.others === 1 ? "has" : "have"} none of their favourites in this plan yet.`}{" "}
              A must do vote ({MUST_DOS_PER_CITY} in each city) moves an idea to the front.
            </p>
          ) : null}
          {total === 0 ? (
            <p className="px-4 pb-4 text-sm text-ink-soft" data-testid="draft-empty">
              There&apos;s nothing to plan yet.{" "}
              <Link href={`/trips/${tripId}/swipe`} className="font-medium text-sky hover:underline">
                Vote on some ideas
              </Link>{" "}
              first.
            </p>
          ) : (
            <div className="max-h-[34rem] space-y-4 overflow-y-auto border-y border-line px-4 py-3" tabIndex={0} aria-label="The days it would make" role="group">
              {d.stops.map((s) => (
                <div key={s.stopId}>
                  <h3 className="text-sm font-semibold">{s.cityName}</h3>
                  {s.dayTrips.map((t) => (
                    <div key={t.activityId} className="mt-1.5 rounded-lg border border-dashed border-line p-2.5 text-sm" data-testid="day-trip">
                      <p>
                        <span className="font-medium">{t.title}</span> is about {Math.round(t.km)} km out, so it needs a day of its own ({dayDate(t.date)}).
                        {t.ups ? ` ${t.ups} yes vote${t.ups === 1 ? "" : "s"}.` : ""}
                      </p>
                      <div className="mt-1.5 flex gap-1.5">
                        <Button size="sm" onClick={() => setTrips((x) => ({ ...x, [t.activityId]: true }))}>
                          Give it a day
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => setTrips((x) => ({ ...x, [t.activityId]: false }))}>
                          Not this time
                        </Button>
                      </div>
                    </div>
                  ))}
                  <ol className="mt-1.5 space-y-3">
                    {s.days
                      .filter((x) => x.items.length)
                      .map((x) => (
                        <li key={x.date} data-testid="draft-day" data-date={x.date}>
                          <p className="text-xs font-semibold text-ink-soft">
                            {dayDate(x.date)}
                            {KIND[x.kind] ? <span className="font-normal"> · {KIND[x.kind]}</span> : null}
                          </p>
                          <ul className="mt-1 space-y-1.5">
                            {x.items.map((i) => (
                              <DraftRow key={i.activityId} item={i} />
                            ))}
                          </ul>
                          {x.openMeals.length ? <p className="mt-1 pl-15 text-xs text-ink-faint">Nothing picked for {x.openMeals.join(" or ")}.</p> : null}
                        </li>
                      ))}
                  </ol>
                </div>
              ))}
            </div>
          )}
          {ask.yes.length || ask.no.length ? (
            <p className="px-4 pt-2 text-xs text-ink-soft">
              <button type="button" className="font-medium text-sky hover:underline" onClick={() => setTrips({})}>
                Ask me about the day trips again
              </button>
            </p>
          ) : null}
          {missed ? (
            <details className="px-4 py-3" data-testid="left-out-list">
              <summary className="min-h-8 cursor-pointer text-sm font-medium">
                {missed} idea{missed === 1 ? "" : "s"} you voted on {missed === 1 ? "isn't" : "aren't"} in it. See why
              </summary>
              {leftOut.map((s) => (
                <div key={s.stopId} className="mt-2">
                  <h3 className="text-xs font-semibold text-ink-soft">{s.cityName}</h3>
                  <LeftOutList items={s.leftOut} />
                </div>
              ))}
              {d.elsewhere.length ? (
                <div className="mt-2">
                  <h3 className="text-xs font-semibold text-ink-soft">Not on this route</h3>
                  <LeftOutList items={d.elsewhere} />
                </div>
              ) : null}
            </details>
          ) : null}
          {canEdit ? (
            <footer className="flex flex-wrap items-center gap-2 px-4 pb-4 pt-2">
              <Button
                variant="primary"
                disabled={!total || apply.isPending || draft.isFetching}
                onClick={() => apply.mutate({ version: d.version, pace: d.pace, fill, yes: ask.yes, no: ask.no }, { onSuccess: onClose })}
              >
                {apply.isPending ? "Saving" : d.drafted ? "Redo our days" : "Use these days"}
              </Button>
              {d.drafted ? (
                <Button
                  disabled={clear.isPending}
                  onClick={async () => {
                    if (await confirm({ title: "Take my days off the plan?", body: "Everything I put there comes off. What you planned or moved yourselves stays.", confirmLabel: "Take them off", danger: true })) clear.mutate();
                  }}
                >
                  Take them off
                </Button>
              ) : null}
            </footer>
          ) : (
            <p className="px-4 pb-4 pt-2 text-xs text-ink-faint">An editor can put these days on the plan.</p>
          )}
        </>
      ) : null}
    </section>
  );
}
