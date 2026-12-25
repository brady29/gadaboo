"use client";

import { endpoints, type TripDetail } from "@gadaboo/contracts";
import { TRIP_SHAPES, TRIP_SHAPE_LABEL, tripShape, type TripShape } from "@gadaboo/rules";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { CityField } from "@/components/city-field";
import { useConfirm } from "@/components/confirm";
import { DownIcon } from "@/components/icons";
import { useToast } from "@/components/toast";
import { Button, Input } from "@/components/ui";
import { call } from "@/lib/call";
import { refreshAfter } from "@/lib/query-keys";

/** Owner sets how many people are travelling; it drives every group budget. */
function GroupSize({ tripId, travellers }: { tripId: string; travellers: number }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [value, setValue] = useState(String(travellers));
  const save = useMutation({
    mutationFn: (n: number) => call(endpoints.trips.update, { params: { id: tripId }, body: { travellers: n } }),
    onSuccess: () => {
      refreshAfter(qc, { kind: "trip", tripId });
      toast("Group size saved", "ok");
    },
    onError: (e) => toast(e instanceof Error ? e.message : "That didn't save", "error"),
  });
  const n = Number(value);
  const valid = Number.isInteger(n) && n >= 1 && n <= 20;
  return (
    <div>
      <h3 className="text-xs font-semibold text-ink">Group size</h3>
      <form
        className="mt-1.5 flex items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid && n !== travellers) save.mutate(n);
        }}
      >
        <Input
          type="number"
          min={1}
          max={20}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          aria-label="Number of travellers"
          className="h-9 w-20"
        />
        <span className="text-sm text-ink-soft">travellers</span>
        <Button type="submit" size="sm" disabled={!valid || n === travellers || save.isPending} className="ml-auto">
          Save
        </Button>
      </form>
      <p className="mt-1.5 text-xs text-ink-faint">I multiply the per-person estimate by this for group budgets.</p>
    </div>
  );
}

/** What kind of trip this is: a tour, a stay in one place or a day trip. It decides what the trip's pages put first. */
function TripShapePicker({ trip }: { trip: TripDetail }) {
  const qc = useQueryClient();
  const toast = useToast();
  const tripId = trip.trip.id;
  const shape = tripShape(trip.trip);
  const save = useMutation({
    mutationFn: (next: TripShape) => call(endpoints.trips.update, { params: { id: tripId }, body: { shape: next } }),
    onSuccess: () => refreshAfter(qc, { kind: "trip", tripId }),
    onError: (e) => toast(e instanceof Error ? e.message : "That didn't save", "error"),
  });
  return (
    <fieldset data-testid="trip-shape">
      <legend className="text-xs font-semibold text-ink-soft">Kind of trip</legend>
      <div className="mt-1.5 grid grid-cols-3 gap-1" role="group">
        {TRIP_SHAPES.map((s) => (
          <button
            key={s}
            type="button"
            aria-pressed={shape === s}
            disabled={save.isPending}
            title={TRIP_SHAPE_LABEL[s].detail}
            onClick={() => (s === shape ? undefined : save.mutate(s))}
            className={`rounded-md border px-2 py-1.5 text-xs font-medium ${shape === s ? "border-board bg-board text-amber" : "border-line bg-card hover:border-ink-faint"}`}
          >
            {TRIP_SHAPE_LABEL[s].title}
          </button>
        ))}
      </div>
      <p className="mt-1.5 text-xs text-ink-faint">{TRIP_SHAPE_LABEL[shape].detail}.</p>
    </fieldset>
  );
}

/** Where the group flies from: with a city picked, flights there and home are part of the estimate. */
function HomeCity({ trip }: { trip: TripDetail }) {
  const qc = useQueryClient();
  const toast = useToast();
  const tripId = trip.trip.id;
  const save = useMutation({
    mutationFn: (code: string | null) => call(endpoints.trips.update, { params: { id: tripId }, body: { homeCityCode: code } }),
    onSuccess: () => {
      refreshAfter(qc, { kind: "trip", tripId });
      toast("Home city saved", "ok");
    },
    onError: (e) => toast(e instanceof Error ? e.message : "That didn't save", "error"),
  });
  const known = trip.trip.homeCityCode;
  return (
    <div data-testid="home-city">
      <CityField
        id="trip-home-city"
        label="Home city"
        value={null}
        clearOnPick
        onChange={(c) => (c ? save.mutate(c.code) : undefined)}
        placeholder={trip.trip.homeCity ? `${trip.trip.homeCity}${known ? ` (${known})` : ""}` : "Toronto"}
      />
      <p className="mt-1.5 text-xs text-ink-faint">
        {known ? "I've added getting there and back to the cost estimate." : "Pick your city from the list and I'll add getting there and back to the cost estimate."}
      </p>
    </div>
  );
}

/**
 * Putting a trip away, and bringing it back. Archiving takes it off everyone's list of trips (and stops its
 * reminders) with nothing lost; deleting it for good is on My trips, behind a question.
 */
function useArchive(trip: TripDetail) {
  const qc = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: (archived: boolean) => call(endpoints.trips.update, { params: { id: trip.trip.id }, body: { archived } }),
    onSuccess: (_data, archived) => {
      refreshAfter(qc, { kind: "trip", tripId: trip.trip.id });
      toast(archived ? `${trip.trip.name} is archived. It's under Archived on My trips.` : `${trip.trip.name} is back on My trips.`, "ok");
    },
    onError: (e: unknown) => toast(e instanceof Error ? e.message : "That didn't save", "error"),
  });
}

export function ArchivedBanner({ trip }: { trip: TripDetail }) {
  const archive = useArchive(trip);
  if (!trip.trip.archivedAt) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border border-mark/60 bg-mark/10 px-4 py-3 text-sm" data-testid="archived-banner" role="status">
      <p className="min-w-0 flex-1">
        <span className="font-semibold">This trip is archived.</span>{" "}
        <span className="text-ink-soft">It's off everyone's list of trips and sends no reminders. Nothing was deleted.</span>
      </p>
      {trip.role === "owner" ? (
        <Button size="sm" onClick={() => archive.mutate(false)} disabled={archive.isPending} data-testid="restore-trip">
          Bring it back
        </Button>
      ) : null}
    </div>
  );
}

function ArchiveTrip({ trip }: { trip: TripDetail }) {
  const archive = useArchive(trip);
  const confirm = useConfirm();
  if (trip.role !== "owner" || trip.trip.archivedAt) return null;
  return (
    // A once-a-trip action: one quiet line at the foot of the column, not a card asking to be read on every visit.
    // The question it opens says what archiving does.
    <section className="px-1 text-sm" aria-label="Archive">
      <Button
        size="sm"
        variant="ghost"
        className="-ml-2.5 text-ink-faint"
        disabled={archive.isPending}
        data-testid="archive-trip"
        onClick={async () => {
          const yes = await confirm({
            title: `Archive ${trip.trip.name}?`,
            body: "It leaves everyone's list of trips and stops sending reminders. Nothing is deleted: it stays under Archived on My trips, and an owner can bring it back.",
            confirmLabel: "Archive trip",
          });
          if (yes) archive.mutate(true);
        }}
      >
        Archive this trip
      </Button>
    </section>
  );
}

/** What an owner sets once and rarely looks at again, folded away so it doesn't compete with the plan. */
export function TripSettings({ trip, children }: { trip: TripDetail; children?: ReactNode }) {
  if (trip.role !== "owner") return null;
  const tripId = trip.trip.id;
  const people = trip.trip.travellers ?? 1;
  return (
    <details className="group rounded-2xl border border-line bg-card" data-testid="trip-settings">
      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 rounded-2xl px-4 py-2.5 hover:bg-paper/60 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold">Trip settings</span>
          <span className="block text-xs text-ink-soft">Kind of trip, group size, home city</span>
        </span>
        <DownIcon className="h-4 w-4 shrink-0 text-ink-faint transition-transform duration-150 group-open:rotate-180" />
      </summary>
      <div className="space-y-4 border-t border-line p-4">
        <TripShapePicker trip={trip} />
        <GroupSize key={people} tripId={tripId} travellers={people} />
        <HomeCity trip={trip} />
        {children}
        <ArchiveTrip trip={trip} />
      </div>
    </details>
  );
}
