import { applyEdit, type ActivityRef, type AssistantChange, type City, type Hotel, type Hub, type RouteEdit, type RouteView } from "@gadaboo/contracts";
import { opsFor, type Op } from "./ops";

/**
 * The Route a change would leave, without writing it. The change becomes the
 * same operations a run makes (opsFor), and each is shown as the Preview of
 * its Route edit, so what is checked here is what will run.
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

/** The Route edit an operation makes; null for one that leaves the Route alone. */
function editFor(op: Op, facts: PreviewFacts): RouteEdit | null {
  switch (op.op) {
    case "patch_stop":
      return { kind: "patchStop", stopId: op.stopId, body: op.fields };
    case "add_stop": {
      const city = { lat: 0, lon: 0, countryIso: "", countryName: "", tz: "", name: op.cityCode, ...facts.cities.get(op.cityCode.toUpperCase()), code: op.cityCode };
      return { kind: "addStop", body: { cityCode: op.cityCode, nights: op.nights, position: op.position }, city };
    }
    case "delete_stop":
      return { kind: "deleteStop", stopId: op.stopId };
    case "order":
      return { kind: "reorder", stopIds: op.stopIds };
    case "nights":
      return { kind: "setNights", nights: op.nights };
    case "plan":
      return { kind: "plan", stopId: op.stopId, activity: { id: op.activityId, title: facts.activities.find((a) => a.id === op.activityId)?.title ?? "Activity" }, body: op.when };
    case "unplan":
      return { kind: "unplan", stopId: op.stopId, activityId: op.activityId };
    case "add_leg": {
      const { from, to, bookingRef: _ref, seat: _seat, ...leg } = op.leg;
      const hub = (id: string) => [...facts.hubs.values()].find((h) => h.id === id);
      const [a, b] = [hub(from.id), hub(to.id)];
      if (!a || !b || !op.stopId) return null;
      return { kind: "addLeg", stopId: op.stopId, body: { ...leg, from: a, to: b } };
    }
    case "patch_leg":
      return { kind: "patchLeg", legId: op.legId, body: op.fields };
    case "delete_leg":
      return { kind: "deleteLeg", legId: op.legId };
    case "set_stay": {
      const hotel = { url: null, priceCadPerNight: null, sleeps: null, areaId: "", areaName: "", lat: null, lon: null, name: "Hotel", ...facts.hotels?.get(op.hotelId), id: op.hotelId };
      return { kind: "setStay", stopId: op.stopId, hotel: hotel as Extract<RouteEdit, { kind: "setStay" }>["hotel"], status: op.stay.status, rooms: op.stay.rooms };
    }
    default:
      return null; // A new idea isn't on a Route, and the rest only run in an undo.
  }
}

/** The Route after one change. Throws StaleChange when the change doesn't fit the Route, as running it would. */
export function previewChange(view: RouteView, change: AssistantChange, facts: PreviewFacts): RouteView {
  return opsFor(change, view, view.route.tripId).reduce((now, op) => {
    const edit = editFor(op, facts);
    return edit ? applyEdit(now, edit) : now;
  }, view);
}
