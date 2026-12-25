import { applyEdit, type ActivityRef, type AssistantChange, type City, type Hotel, type Hub, type HubRef, type RouteEdit, type RouteView, type RouteWrite } from "@gadaboo/contracts";
import { opsFor, writeFor } from "./ops";

/**
 * The Route a change would leave, without writing it. The change becomes the
 * same operations a run makes (opsFor), each operation the same Route write
 * (writeFor), and each write is shown as the Preview of its Route edit, so
 * what is checked here is what will run.
 */

/** What a Preview shows that a change names only by id or code. */
export interface PreviewFacts {
  /** By code, upper case. */
  cities: Map<string, Pick<City, "code" | "name"> & Partial<City>>;
  /** The hubs new tickets run between, under any key. */
  hubs: Map<string, Hub>;
  hotels?: Map<string, Pick<Hotel, "id" | "name"> & Partial<Hotel>>;
  activities: Pick<ActivityRef, "id" | "title">[];
}

/**
 * The Route edit to preview a write with: the write, and what a Preview needs that a write does not carry (the whole
 * Hub at each end of a Leg, the hotel, the Idea's title, the new Stop's city). Null when a Hub isn't known. Anything
 * else that isn't known gets a stand-in, as the dates come out the same without it.
 */
export function previewEdit(write: RouteWrite, facts: PreviewFacts): RouteEdit | null {
  const hub = (ref: HubRef) => [...facts.hubs.values()].find((h) => h.id === ref.id);
  switch (write.kind) {
    case "patchRoute":
      return { kind: "patchRoute", body: write.body };
    case "addStop": {
      const { cityCode } = write.body;
      const city = { lat: 0, lon: 0, countryIso: "", countryName: "", tz: "", name: cityCode, ...facts.cities.get(cityCode.toUpperCase()), code: cityCode };
      return { kind: "addStop", body: write.body, city };
    }
    case "reorder":
      return { kind: "reorder", stopIds: write.stopIds };
    case "setNights":
      return { kind: "setNights", nights: write.nights };
    case "patchStop":
      return { kind: "patchStop", stopId: write.stopId, body: write.body };
    case "deleteStop":
      return { kind: "deleteStop", stopId: write.stopId };
    case "addLeg":
    case "addHomeLeg": {
      const [from, to] = [hub(write.body.from), hub(write.body.to)];
      if (!from || !to) return null;
      const body = { ...write.body, from, to };
      return write.kind === "addLeg" ? { kind: "addLeg", stopId: write.stopId, body } : { kind: "addHomeLeg", body };
    }
    case "patchLeg": {
      const { from: fromRef, to: toRef, ...rest } = write.body;
      const [from, to] = [fromRef && hub(fromRef), toRef && hub(toRef)];
      if ((fromRef && !from) || (toRef && !to)) return null;
      return { kind: "patchLeg", legId: write.legId, body: { ...rest, ...(from ? { from } : {}), ...(to ? { to } : {}) } };
    }
    case "deleteLeg":
      return { kind: "deleteLeg", legId: write.legId };
    case "setStay": {
      const { status = "shortlist", rooms, arrive, depart, freeCancelUntil } = write.body;
      const hotel = { url: null, priceCadPerNight: null, sleeps: null, areaId: "", areaName: "", lat: null, lon: null, name: "Hotel", ...facts.hotels?.get(write.hotelId), id: write.hotelId };
      return {
        kind: "setStay",
        stopId: write.stopId,
        hotel: hotel as Extract<RouteEdit, { kind: "setStay" }>["hotel"],
        status,
        rooms,
        ...(arrive && depart ? { dates: { arrive, depart } } : {}),
        ...(freeCancelUntil !== undefined ? { freeCancelUntil } : {}),
      };
    }
    case "removeStay":
      return { kind: "removeStay", stopId: write.stopId, hotelId: write.hotelId };
    case "plan": {
      const title = facts.activities.find((a) => a.id === write.activityId)?.title ?? "Activity";
      return { kind: "plan", stopId: write.stopId, activity: { id: write.activityId, title }, ...(write.body ? { body: write.body } : {}) };
    }
    case "unplan":
      return { kind: "unplan", stopId: write.stopId, activityId: write.activityId };
  }
}

/** The Route after one change. Throws StaleChange when the change doesn't fit the Route, as running it would. */
export function previewChange(view: RouteView, change: AssistantChange, facts: PreviewFacts): RouteView {
  return opsFor(change, view, view.route.tripId).reduce((now, op) => {
    const write = writeFor(op, now);
    const edit = write && previewEdit(write, facts);
    return edit ? applyEdit(now, edit) : now;
  }, view);
}
