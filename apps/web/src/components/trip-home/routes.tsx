"use client";

import type { RouteSummary, RouteView, TripDetail } from "@gadaboo/contracts";
import { hasRole, requestFor } from "@gadaboo/contracts";
import { shortDate } from "@gadaboo/rules";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { roughCad } from "@/components/budget-panel";
import { useConfirm } from "@/components/confirm";
import { DownIcon } from "@/components/icons";
import { useToast } from "@/components/toast";
import { ActionMenu, Button, ChecksBadge, Input, Tag, type MenuAction } from "@/components/ui";
import { api } from "@/lib/api";
import { keys, useCreateRoute } from "@/lib/queries";
import { refreshAfter } from "@/lib/query-keys";
import { routeHref } from "@/lib/routes";

function RouteTags({ route }: { route: RouteSummary }) {
  const tags = route.tags.filter((t) => !(route.isCurrent && t === "current"));
  if (!route.isCurrent && tags.length === 0) return null;
  return (
    <span className="flex flex-wrap gap-1">
      {route.isCurrent ? <Tag tone="dark">current</Tag> : null}
      {tags.map((t) => (
        <Tag key={t}>{t}</Tag>
      ))}
    </span>
  );
}

/** A labelled number; the label sits above it on wide screens and beside it on phones. */
function Cell({ label, children, testId }: { label: string; children: ReactNode; testId?: string }) {
  return (
    <div className="flex items-baseline gap-1.5 @[36rem]:block">
      <span className="text-xs text-ink-faint @[36rem]:hidden">{label}</span>
      <span className="font-mono text-sm" data-testid={testId}>
        {children}
      </span>
    </div>
  );
}

/** One route in the list: name, its stops, the numbers to compare it by, and its actions. */
function RouteRow({
  route,
  trip,
  selected,
  onSelect,
}: {
  route: RouteSummary;
  trip: TripDetail;
  selected: boolean;
  onSelect: (checked: boolean) => void;
}) {
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const tripId = trip.trip.id;
  const canEdit = hasRole(trip.role, "editor");
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(route.name);
  const [tags, setTags] = useState(route.tags.join(", "));

  // Everything the Route edit reaches, bar the Route itself: a rename's answer is put in the cache as it arrives, and
  // a deleted Route must not be asked for again.
  const refresh = () => refreshAfter(qc, { kind: "route", tripId, routeId: route.id }, { holds: [keys.route(route.id)] });
  const onError = (e: unknown) => toast(e instanceof Error ? e.message : "That didn't save", "error");

  const patch = useMutation({
    mutationFn: (body: { name?: string; tags?: string[]; isCurrent?: true }) => {
      const request = requestFor(route.version, { kind: "patchRoute", routeId: route.id, body });
      return api<RouteView>(request.path, { method: request.method, body: request.body });
    },
    onSuccess: (view) => {
      qc.setQueryData(keys.route(route.id), view);
      setEditing(false);
      void refresh();
    },
    onError: (e) => {
      onError(e);
      void qc.invalidateQueries({ queryKey: keys.trip(tripId) });
    },
  });
  const duplicate = useCreateRoute(tripId);
  const remove = useMutation({
    mutationFn: () => api(`/routes/${route.id}`, { method: "DELETE" }),
    onSuccess: () => void refresh(),
    onError,
  });

  const actions: MenuAction[] = canEdit
    ? [
        {
          label: "Duplicate",
          onSelect: () =>
            duplicate.mutate({ fromRouteId: route.id }, { onSuccess: (view) => toast(`Created "${view.route.name}"`, "ok"), onError }),
          disabled: duplicate.isPending,
        },
        ...(!route.isCurrent ? [{ label: "Set as current", onSelect: () => patch.mutate({ isCurrent: true }), disabled: patch.isPending }] : []),
        { label: "Rename or tag", onSelect: () => setEditing(true) },
        ...(trip.role === "owner"
          ? [
              {
                label: "Delete",
                danger: true,
                disabled: remove.isPending,
                onSelect: async () => {
                  const yes = await confirm({
                    title: `Delete "${route.name}"?`,
                    body: "Its stops, and the plans and tickets on them, go with it. This can't be undone.",
                    confirmLabel: "Delete route",
                    danger: true,
                  });
                  if (yes) remove.mutate();
                },
              },
            ]
          : []),
      ]
    : [];

  return (
    <li
      data-testid="route-card"
      className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-3 gap-y-2 px-4 py-3.5 hover:bg-paper/60 @[36rem]:grid-cols-[auto_minmax(0,1fr)_3.5rem_4.25rem_5rem_7.25rem_2rem] @[36rem]:items-center"
    >
      {/* The label is the target: the box alone is 16px, with nothing beside it to tap instead. */}
      <label className="-m-2 grid cursor-pointer place-items-center p-2">
        <input
          type="checkbox"
          aria-label={`Select ${route.name} to compare`}
          checked={selected}
          onChange={(e) => onSelect(e.target.checked)}
          className="mt-1 h-4 w-4 accent-accent @[36rem]:mt-0"
        />
      </label>
      <div className="min-w-0">
        {editing ? (
          <form
            className="space-y-2"
            onSubmit={(e) => {
              e.preventDefault();
              patch.mutate({
                name: name.trim() || route.name,
                tags: tags
                  .split(",")
                  .map((t) => t.trim().toLowerCase())
                  .filter(Boolean),
              });
            }}
          >
            <Input aria-label="Route name" value={name} onChange={(e) => setName(e.target.value)} />
            <Input aria-label="Tags, comma separated" value={tags} onChange={(e) => setTags(e.target.value)} placeholder="budget, older" />
            <div className="flex gap-2">
              <Button size="sm" type="submit" variant="primary" disabled={patch.isPending}>
                Save
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
                Cancel
              </Button>
            </div>
          </form>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <Link href={routeHref(tripId, route.id)} className="font-semibold hover:underline">
                {route.name}
              </Link>
              <RouteTags route={route} />
            </div>
            <p className="mt-0.5 line-clamp-1 text-xs text-ink-soft" title={route.cities.join(" → ")}>
              {route.cities.join(" → ") || "No stops yet"}
            </p>
            {route.derivedFrom ? <p className="text-[11px] text-ink-faint">Duplicated from {route.derivedFrom.name}</p> : null}
          </>
        )}
      </div>
      <div className="col-start-3 row-start-1 @[36rem]:order-last @[36rem]:col-start-auto @[36rem]:row-start-auto">
        {actions.length ? (
          <ActionMenu label={`More actions for ${route.name}`} actions={actions} />
        ) : (
          <Link href={routeHref(tripId, route.id)} className="text-xs font-medium text-sky hover:underline @[36rem]:sr-only">
            Open
          </Link>
        )}
      </div>
      {/* In a narrow list these wrap under the name; in a wide one they become table columns. */}
      <div className="col-span-3 flex flex-wrap items-center gap-x-4 gap-y-1 pl-7 @[36rem]:col-span-1 @[36rem]:contents @[36rem]:pl-0">
        <Cell label="Nights">{route.totalNights}</Cell>
        <Cell label="Home">{shortDate(route.returnDate)}</Cell>
        <Cell label="Per person, about" testId="route-per-person">
          {roughCad(route.estimatePerPersonCad ?? route.perPersonCad)}
        </Cell>
        <div>
          <ChecksBadge level={route.checksLevel} />
        </div>
      </div>
    </li>
  );
}

/** Starts an empty route and opens it. */
export function NewRouteButton({ tripId }: { tripId: string }) {
  const toast = useToast();
  const create = useCreateRoute(tripId);
  const make = () =>
    create.mutate(
      { name: "New route" },
      { onError: (e) => toast(e instanceof Error ? e.message : "I couldn't make the route. Try again.", "error") },
    );
  return (
    <Button onClick={make} disabled={create.isPending}>
      <span aria-hidden>+</span> New route
    </Button>
  );
}

/**
 * Every Route of the Trip, to compare, rename or duplicate. Choosing between Routes is planning work: from booking
 * on the list folds to one line, so it stops pushing the rest of Home down the page.
 */
export function AllRoutes({ trip, folded }: { trip: TripDetail; folded: boolean }) {
  const tripId = trip.trip.id;
  const router = useRouter();
  // The stage is known a moment after the page: follow it until someone opens or folds the list themselves.
  const [choice, setChoice] = useState<boolean | null>(null);
  const open = choice ?? !folded;
  const [selected, setSelected] = useState<string[]>([]);
  const canEdit = hasRole(trip.role, "editor");
  const compareReady = selected.length === 2;
  const n = trip.routes.length;
  return (
    // Its own container: the rows turn into a table when the list is wide enough, wherever it sits.
    <section aria-labelledby="routes-heading" className="@container overflow-visible rounded-2xl border border-line bg-card">
      <h2 id="routes-heading">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={open ? "all-routes" : undefined}
          onClick={() => setChoice(!open)}
          className="flex min-h-12 w-full items-center gap-2 rounded-2xl px-4 py-2.5 text-left hover:bg-paper/60"
          data-testid="all-routes-toggle"
        >
          <span className="text-sm font-semibold">All routes</span>
          <span className="text-xs font-normal text-ink-soft">{n === 0 ? "None yet" : n === 1 ? "1 route" : `${n} to compare`}</span>
          <DownIcon className={`ml-auto h-4 w-4 shrink-0 text-ink-faint transition-transform duration-150 ${open ? "rotate-180" : ""}`} />
        </button>
      </h2>
      {open ? (
        <div id="all-routes" className="border-t border-line">
          {n ? (
            <>
              <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
                <p className="mr-auto text-xs text-ink-soft">{n > 1 ? "Tick two to compare them side by side." : "Make a second route to compare them."}</p>
                {n > 1 ? (
                  <Button
                    size="sm"
                    variant={compareReady ? "primary" : "secondary"}
                    disabled={!compareReady}
                    onClick={() => router.push(`/trips/${tripId}/compare?a=${selected[0]}&b=${selected[1]}`)}
                  >
                    {compareReady ? "Compare selected" : `Compare (pick ${2 - selected.length} more)`}
                  </Button>
                ) : null}
                {canEdit ? <NewRouteButton tripId={tripId} /> : null}
              </div>
              <div
                className="hidden grid-cols-[auto_minmax(0,1fr)_3.5rem_4.25rem_5rem_7.25rem_2rem] gap-x-3 border-b border-line px-4 py-2 text-xs text-ink-faint @[36rem]:grid"
                aria-hidden
              >
                <span className="w-4" />
                <span>Route</span>
                <span>Nights</span>
                <span>Home</span>
                <span>Per person</span>
                <span>Checks</span>
                <span />
              </div>
              <ul className="divide-y divide-line">
                {trip.routes.map((r) => (
                  <RouteRow
                    key={`${r.id}-${r.version}`}
                    route={r}
                    trip={trip}
                    selected={selected.includes(r.id)}
                    onSelect={(checked) =>
                      setSelected((s) => (checked ? [...s.filter((x) => x !== r.id), r.id].slice(-2) : s.filter((x) => x !== r.id)))
                    }
                  />
                ))}
              </ul>
            </>
          ) : (
            <div className="flex flex-col items-center gap-3 px-4 py-6 text-center text-sm text-ink-soft">
              <p>No routes yet.</p>
              {canEdit ? <NewRouteButton tripId={tripId} /> : null}
            </div>
          )}
        </div>
      ) : null}
    </section>
  );
}
