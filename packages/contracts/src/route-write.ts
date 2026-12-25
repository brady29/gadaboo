import type { z } from "zod";
import { createLegBody, patchLegBody, stayBody, type CreateLegBody, type HubRef, type PatchLegBody, type StayBody } from "./explorer";
import type { RouteEdit } from "./route-view";
import {
  addStopBody,
  patchRouteBody,
  patchStopBody,
  planBody,
  reorderBody,
  setNightsBody,
  versionQuery,
  type AddStopBody,
  type PatchRouteBody,
  type PatchStopBody,
  type PlanBody,
} from "./schemas";

/**
 * A Route edit on its way to the server. The browser previews a Route edit, then sends it as a Route write, which
 * names everything by id. The server checks a write with the schema of the endpoint it belongs to.
 */

/** A Route edit that is saved. The comfort sliders are only previewed. They are saved with the Trip. */
export type SavedEdit = Exclude<RouteEdit, { kind: "setStyle" }>;

/**
 * A Route edit as the server takes it: what to change and where, by id. A write to a Stop or a Leg does not name the
 * Route, because the server finds it from the Stop or the Leg.
 */
export type RouteWrite =
  | { kind: "patchRoute"; routeId: string; body: Omit<PatchRouteBody, "version"> }
  | { kind: "addStop"; routeId: string; body: Omit<AddStopBody, "version"> }
  | { kind: "reorder"; routeId: string; stopIds: string[] }
  | { kind: "setNights"; routeId: string; nights: { stopId: string; nights: number }[] }
  | { kind: "patchStop"; stopId: string; body: Omit<PatchStopBody, "version"> }
  | { kind: "deleteStop"; stopId: string }
  | { kind: "addLeg"; stopId: string; body: Omit<CreateLegBody, "version"> }
  | { kind: "addHomeLeg"; routeId: string; body: Omit<CreateLegBody, "version"> }
  | { kind: "patchLeg"; legId: string; body: Omit<PatchLegBody, "version"> }
  | { kind: "deleteLeg"; legId: string }
  | { kind: "setStay"; stopId: string; hotelId: string; body: Omit<StayBody, "version"> }
  | { kind: "removeStay"; stopId: string; hotelId: string }
  /** Plan an Idea at a Stop. Absent fields keep their value, null clears them. */
  | { kind: "plan"; stopId: string; activityId: string; body?: PlanBody }
  | { kind: "unplan"; stopId: string; activityId: string };

type ParsedWrite = { success: true; write: RouteWrite; version: number | undefined } | { success: false; error: z.ZodError };

/** Parses what the endpoint would get, then makes the write again from the parsed body without its version. */
function checked<T extends { version: number }>(schema: z.ZodType<T, z.ZodTypeDef, unknown>, data: unknown, rebuild: (body: Omit<T, "version">) => RouteWrite): ParsedWrite {
  const result = schema.safeParse(data);
  if (!result.success) return { success: false, error: result.error };
  const { version, ...body } = result.data;
  return { success: true, write: rebuild(body), version };
}

/**
 * Checks a write's body and version with its endpoint's own schema (`patchStopBody`, `versionQuery` for the deletes,
 * `planBody` with no version). The error names the same fields as a request to that endpoint gets.
 */
export function parseWrite(write: RouteWrite, version: unknown): ParsedWrite {
  switch (write.kind) {
    case "patchRoute":
      return checked(patchRouteBody, { ...write.body, version }, (body) => ({ ...write, body }));
    case "addStop":
      return checked(addStopBody, { ...write.body, version }, (body) => ({ ...write, body }));
    case "reorder":
      return checked(reorderBody, { stopIds: write.stopIds, version }, (body) => ({ ...write, ...body }));
    case "setNights":
      return checked(setNightsBody, { nights: write.nights, version }, (body) => ({ ...write, ...body }));
    case "patchStop":
      return checked(patchStopBody, { ...write.body, version }, (body) => ({ ...write, body }));
    case "addLeg":
    case "addHomeLeg":
      return checked(createLegBody, { ...write.body, version }, (body) => ({ ...write, body }));
    case "patchLeg":
      return checked(patchLegBody, { ...write.body, version }, (body) => ({ ...write, body }));
    case "setStay":
      return checked(stayBody, { ...write.body, version }, (body) => ({ ...write, body }));
    case "deleteStop":
    case "deleteLeg":
    case "removeStay":
      return checked(versionQuery, { version }, () => write);
    case "plan": {
      if (write.body == null) return { success: true, write, version: undefined };
      const result = planBody.safeParse(write.body);
      return result.success ? { success: true, write: { ...write, body: result.data }, version: undefined } : { success: false, error: result.error };
    }
    case "unplan":
      return { success: true, write, version: undefined };
  }
}

/** A write names a Hub by kind and id. The edit carries the whole Hub for the Preview. */
const refTo = (hub: HubRef): HubRef => ({ kind: hub.kind, id: hub.id });

/** A Route edit without what only its Preview needs. */
export function toWrite(routeId: string, edit: SavedEdit): RouteWrite {
  switch (edit.kind) {
    case "reorder":
      return { kind: "reorder", routeId, stopIds: edit.stopIds };
    case "addStop":
      return { kind: "addStop", routeId, body: edit.body };
    case "patchStop":
      return { kind: "patchStop", stopId: edit.stopId, body: edit.body };
    case "setNights":
      return { kind: "setNights", routeId, nights: edit.nights };
    case "deleteStop":
      return { kind: "deleteStop", stopId: edit.stopId };
    case "patchRoute":
      return { kind: "patchRoute", routeId, body: edit.body };
    case "addLeg":
      return { kind: "addLeg", stopId: edit.stopId, body: { ...edit.body, from: refTo(edit.body.from), to: refTo(edit.body.to) } };
    case "addHomeLeg":
      return { kind: "addHomeLeg", routeId, body: { ...edit.body, from: refTo(edit.body.from), to: refTo(edit.body.to) } };
    case "patchLeg": {
      const { from, to, ...rest } = edit.body;
      return { kind: "patchLeg", legId: edit.legId, body: { ...rest, ...(from ? { from: refTo(from) } : {}), ...(to ? { to: refTo(to) } : {}) } };
    }
    case "deleteLeg":
      return { kind: "deleteLeg", legId: edit.legId };
    case "setStay":
      return {
        kind: "setStay",
        stopId: edit.stopId,
        hotelId: edit.hotel.id,
        body: {
          status: edit.status,
          ...(edit.rooms != null ? { rooms: edit.rooms } : {}),
          ...(edit.dates ? { arrive: edit.dates.arrive, depart: edit.dates.depart } : {}),
          ...(edit.freeCancelUntil !== undefined ? { freeCancelUntil: edit.freeCancelUntil } : {}),
        },
      };
    case "removeStay":
      return { kind: "removeStay", stopId: edit.stopId, hotelId: edit.hotelId };
    case "plan":
      return { kind: "plan", stopId: edit.stopId, activityId: edit.activity.id, ...(edit.body ? { body: edit.body } : {}) };
    case "unplan":
      return { kind: "unplan", stopId: edit.stopId, activityId: edit.activityId };
    case "planDay":
      return { kind: "plan", stopId: edit.stopId, activityId: edit.activityId, body: edit.body };
  }
}

export interface EditRequest {
  method: "POST" | "PUT" | "PATCH" | "DELETE";
  path: string;
  body?: unknown;
}

/**
 * How a Route edit's Route write becomes an HTTP request. `version` is the Route's, as the last answer gave it. The
 * list of Routes sends a rename by itself, as `endpoints.routes.update`.
 */
export function requestFor(version: number, write: RouteWrite): EditRequest {
  switch (write.kind) {
    case "reorder":
      return { method: "PUT", path: `/routes/${write.routeId}/order`, body: { stopIds: write.stopIds, version } };
    case "addStop":
      return { method: "POST", path: `/routes/${write.routeId}/stops`, body: { ...write.body, version } };
    case "patchStop":
      return { method: "PATCH", path: `/stops/${write.stopId}`, body: { ...write.body, version } };
    case "setNights":
      return { method: "PUT", path: `/routes/${write.routeId}/nights`, body: { nights: write.nights, version } };
    case "deleteStop":
      return { method: "DELETE", path: `/stops/${write.stopId}?version=${version}` };
    case "patchRoute":
      return { method: "PATCH", path: `/routes/${write.routeId}`, body: { ...write.body, version } };
    case "addLeg":
      return { method: "POST", path: `/stops/${write.stopId}/legs`, body: { ...write.body, version } };
    case "addHomeLeg":
      return { method: "POST", path: `/routes/${write.routeId}/home-legs`, body: { ...write.body, version } };
    case "patchLeg":
      return { method: "PATCH", path: `/legs/${write.legId}`, body: { ...write.body, version } };
    case "deleteLeg":
      return { method: "DELETE", path: `/legs/${write.legId}?version=${version}` };
    case "setStay":
      return { method: "PUT", path: `/stops/${write.stopId}/stays/${write.hotelId}`, body: { ...write.body, version } };
    case "removeStay":
      return { method: "DELETE", path: `/stops/${write.stopId}/stays/${write.hotelId}?version=${version}` };
    case "plan":
      return { method: "PUT", path: `/stops/${write.stopId}/plans/${write.activityId}`, ...(write.body ? { body: write.body } : {}) };
    case "unplan":
      return { method: "DELETE", path: `/stops/${write.stopId}/plans/${write.activityId}` };
  }
}
