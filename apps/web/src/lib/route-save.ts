"use client";

import { applyEdit, isPendingId, requestFor, toWrite, type PlanBody, type RouteView, type RouteWrite, type SavedEdit, type StopLibrary } from "@gadaboo/contracts";
import { useMutation, useQueryClient, type QueryClient, type UseMutationOptions } from "@tanstack/react-query";
import { useToast } from "@/components/toast";
import { api, isConflict } from "./api";
import { keys, refreshAfter } from "./query-keys";

/**
 * The one way the browser makes a Route edit: shown at once as a Preview, queued behind the Route's other edits,
 * sent with the version the last one returned, rolled back on a conflict or an error, and followed by a refresh
 * of what the edit made stale.
 */

export type { SavedEdit };

type PlanEdit = Extract<SavedEdit, { kind: "plan" | "unplan" | "planDay" }>;

/** Plans are safe to repeat on the server, so they are sent without the Route's version and can't conflict. */
const isPlan = (edit: SavedEdit): edit is PlanEdit => edit.kind === "plan" || edit.kind === "unplan" || edit.kind === "planDay";

/** Every Stop and Leg id of a Route view. */
const idsOf = (view: RouteView): string[] => [...view.stops.flatMap((s) => [s.id, ...s.legs.map((l) => l.id)]), ...view.homeLegs.map((l) => l.id)];

/**
 * A Stop or Leg shown in a Preview goes by a pending id until the server names it. Edits queued behind the one
 * that adds it name the pending id, so each is sent with the real one, known by then.
 */
const realIds = new WeakMap<QueryClient, Map<string, string>>();
/** The pending id an add edit's Preview gave what it adds. */
const addedAs = new WeakMap<SavedEdit, string>();

function namesFor(qc: QueryClient): Map<string, string> {
  let names = realIds.get(qc);
  if (!names) realIds.set(qc, (names = new Map()));
  return names;
}

/** The edit with real ids in place of pending ones. Throws when the add a pending id came from was never saved. */
export function withRealIds(edit: SavedEdit, names: ReadonlyMap<string, string>): SavedEdit {
  const real = (id: string): string => {
    if (!isPendingId(id)) return id;
    const name = names.get(id);
    if (!name) throw new Error("That wasn't saved yet, so I couldn't change it. Try again.");
    return name;
  };
  const nights = (list: { stopId: string; nights: number }[]) => list.map((n) => ({ ...n, stopId: real(n.stopId) }));
  switch (edit.kind) {
    case "reorder":
      return { ...edit, stopIds: edit.stopIds.map(real) };
    case "setNights":
      return { ...edit, nights: nights(edit.nights) };
    case "addStop":
      return edit.body.alsoNights ? { ...edit, body: { ...edit.body, alsoNights: nights(edit.body.alsoNights) } } : edit;
    case "patchLeg":
    case "deleteLeg":
      return { ...edit, legId: real(edit.legId) };
    case "patchRoute":
    case "addHomeLeg":
      return edit;
    default:
      return { ...edit, stopId: real(edit.stopId) };
  }
}

/** One message for a version conflict, whatever the edit was. */
export const CONFLICT_MESSAGE = "Someone in your group just changed this route. I've loaded the latest version, so try that again.";
const NOT_LOADED = "This route hasn't loaded yet. Try again in a moment.";
const NOT_SAVED = "I couldn't save that. Try again.";

/** Edits to one Route run one after another, whichever component made them. */
export const routeQueue = (routeId: string) => `route-${routeId}`;

interface EditContext {
  previous?: RouteView;
  previousLibrary?: StopLibrary[];
}

/** The Ideas of each Stop mark what is planned: a plan or an unplan shows there too. */
function previewLibrary(library: StopLibrary[], edit: SavedEdit): StopLibrary[] {
  if (edit.kind !== "plan" && edit.kind !== "unplan") return library;
  const id = edit.kind === "plan" ? edit.activity.id : edit.activityId;
  const planned = edit.kind === "plan";
  return library.map((l) => (l.stopId === edit.stopId ? { ...l, activities: l.activities.map((a) => (a.id === id ? { ...a, planned } : a)) } : l));
}

/** Sends a Route write with the Route's version, and answers the Route view after it. Every Route write goes through here. */
export async function sendRouteWrite(version: number, write: RouteWrite): Promise<RouteView> {
  const request = requestFor(version, write);
  return api<RouteView>(request.path, { method: request.method, body: request.body });
}

/**
 * How a Route edit is saved, as mutation options (so it can be tested with a QueryClient and no browser).
 * `toast` says what went wrong.
 */
export function routeEditOptions(
  qc: QueryClient,
  toast: (message: string, tone: "error") => void,
  routeId: string,
): UseMutationOptions<RouteView, Error, SavedEdit, EditContext> {
  const routeKey = keys.route(routeId);
  const libraryKey = keys.library(routeId);
  return {
    // One queue per Route: each edit reads the version the one before it returned.
    scope: { id: routeQueue(routeId) },
    mutationFn: async (edit) => {
      const current = qc.getQueryData<RouteView>(routeKey);
      if (!current && !isPlan(edit)) throw new Error(NOT_LOADED);
      const names = namesFor(qc);
      const view = await sendRouteWrite(current?.route.version ?? 0, toWrite(routeId, withRealIds(edit, names)));
      const pending = addedAs.get(edit);
      if (pending && current) {
        // The version matched, so the one id the answer has that we didn't is what this edit added.
        const known = new Set(idsOf(current));
        const added = idsOf(view).filter((id) => !known.has(id));
        if (added.length === 1) names.set(pending, added[0]!);
      }
      return view;
    },
    onMutate: async (edit) => {
      await qc.cancelQueries({ queryKey: routeKey });
      const previous = qc.getQueryData<RouteView>(routeKey);
      if (previous) {
        const preview = applyEdit(previous, edit);
        const before = new Set(idsOf(previous));
        const pending = idsOf(preview).find((id) => isPendingId(id) && !before.has(id));
        if (pending) {
          addedAs.set(edit, pending);
          // A pending id can come round again: it no longer means what an earlier add was named.
          namesFor(qc).delete(pending);
        }
        qc.setQueryData(routeKey, preview);
      }
      let previousLibrary: StopLibrary[] | undefined;
      if (edit.kind === "plan" || edit.kind === "unplan") {
        await qc.cancelQueries({ queryKey: libraryKey });
        previousLibrary = qc.getQueryData<StopLibrary[]>(libraryKey);
        if (previousLibrary) qc.setQueryData(libraryKey, previewLibrary(previousLibrary, edit));
      }
      return { previous, previousLibrary };
    },
    onError: (error, _edit, context) => {
      if (context?.previous) qc.setQueryData(routeKey, context.previous);
      if (context?.previousLibrary) qc.setQueryData(libraryKey, context.previousLibrary);
      void qc.invalidateQueries({ queryKey: routeKey });
      toast(isConflict(error) ? CONFLICT_MESSAGE : error instanceof Error ? error.message : NOT_SAVED, "error");
    },
    onSuccess: (view, edit) => {
      qc.setQueryData(routeKey, view);
      // A plan also changes the Idea lists: a catalogue place only shows in a Stop's Ideas once the group has
      // engaged with it, so planning one adds a row the cached list does not have, and unplanning can remove it.
      refreshAfter(qc, { kind: isPlan(edit) ? "plans" : "route", tripId: view.route.tripId, routeId }, { holds: [routeKey] });
    },
  };
}

/** Make any Route edit: `edit.mutate({ kind: "setNights", ... })`. See routeEditOptions for what happens to it. */
export function useRouteEdit(routeId: string) {
  const qc = useQueryClient();
  const toast = useToast();
  return useMutation(routeEditOptions(qc, toast, routeId));
}

type RouteEditMutation = ReturnType<typeof useRouteEdit>;
type MutateOptions = Parameters<RouteEditMutation["mutate"]>[1];

/** The same mutation, taking what a caller has to hand and making the Route edit from it. */
function taking<V>(edit: RouteEditMutation, toEdit: (variables: V) => SavedEdit) {
  return {
    ...edit,
    mutate: (variables: V, options?: MutateOptions) => edit.mutate(toEdit(variables), options),
    mutateAsync: (variables: V, options?: MutateOptions) => edit.mutateAsync(toEdit(variables), options),
  };
}

/**
 * Plan an Idea at a Stop (on a day of it, when one is given) or take it off the plan. A plan Route edit, made from
 * the Idea's id and title: the rest of what the Preview shows comes from the Stop's Ideas, when they have loaded.
 */
export function usePlanToggle(routeId: string) {
  const qc = useQueryClient();
  return taking(useRouteEdit(routeId), ({ stopId, activityId, planned, title, day }: { stopId: string; activityId: string; planned: boolean; title: string; day?: number }) => {
    if (!planned) return { kind: "unplan", stopId, activityId };
    const idea = qc
      .getQueryData<StopLibrary[]>(keys.library(routeId))
      ?.flatMap((l) => l.activities)
      .find((a) => a.id === activityId);
    return {
      kind: "plan",
      stopId,
      activity: { id: activityId, title, when: idea?.when ?? null, costCad: idea?.costCad ?? null },
      ...(day ? { body: { day } } : {}),
    };
  });
}

/** Put a planned Idea on a day of its Stop, with an optional start time and length. A planDay Route edit. */
export function usePlanDay(routeId: string) {
  return taking(useRouteEdit(routeId), ({ stopId, activityId, body }: { stopId: string; activityId: string; body: PlanBody }) => ({
    kind: "planDay",
    stopId,
    activityId,
    body,
  }));
}
