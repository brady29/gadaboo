import { describe, expect, it } from "vitest";
import { parseWrite, requestFor, toWrite, type City, type EditRequest, type Hub, type RouteWrite, type SavedEdit, type StopStay } from "../src";

const hub = (id: string, name: string): Hub => ({ kind: "airport", id, name, lat: 35, lon: 139, cityCode: id, cityName: name, code: id });
const hubA = hub("HND", "Tokyo Haneda");
const hubB = hub("ITM", "Osaka Itami");
const city: City = { code: "OSA", name: "Osaka", lat: 34.69, lon: 135.5, countryIso: "JP", countryName: "Japan" };
const hotel: StopStay["hotel"] = { id: "h1", name: "Inn", url: null, priceCadPerNight: 90, priceBasis: "room", sleeps: 2, areaId: "a1", areaName: "Gion", lat: 35, lon: 135.7 };
/** A Leg as a write carries it: a Hub by kind and id. */
const leg = { mode: "flight" as const, from: { kind: hubA.kind, id: hubA.id }, to: { kind: hubB.kind, id: hubB.id } };

describe("toWrite: a Route edit as the server takes it", () => {
  it("drops what only a Preview needs", () => {
    expect(toWrite("r1", { kind: "addStop", body: { cityCode: "OSA", nights: 2 }, city })).toEqual({ kind: "addStop", routeId: "r1", body: { cityCode: "OSA", nights: 2 } });
    expect(toWrite("r1", { kind: "addLeg", stopId: "s1", body: { mode: "flight", from: hubA, to: hubB } })).toEqual({ kind: "addLeg", stopId: "s1", body: leg });
    expect(toWrite("r1", { kind: "setStay", stopId: "s1", hotel, status: "booked", dates: { arrive: "2027-04-01", depart: "2027-04-03" } })).toEqual({
      kind: "setStay",
      stopId: "s1",
      hotelId: hotel.id,
      body: { status: "booked", arrive: "2027-04-01", depart: "2027-04-03" },
    });
    expect(toWrite("r1", { kind: "plan", stopId: "s1", activity: { id: "a1", title: "Tea" } })).toEqual({ kind: "plan", stopId: "s1", activityId: "a1" });
  });

  it("a planDay edit is a plan write", () => {
    expect(toWrite("r1", { kind: "planDay", stopId: "s1", activityId: "a1", body: { day: 2 } })).toEqual({ kind: "plan", stopId: "s1", activityId: "a1", body: { day: 2 } });
  });
});

describe("requestFor: the one place a Route write becomes a request", () => {
  const all: [SavedEdit, EditRequest][] = [
    [{ kind: "reorder", stopIds: ["kyo", "tyo"] }, { method: "PUT", path: "/routes/r1/order", body: { stopIds: ["kyo", "tyo"], version: 7 } }],
    [{ kind: "addStop", body: { cityCode: "OSA", nights: 2 }, city }, { method: "POST", path: "/routes/r1/stops", body: { cityCode: "OSA", nights: 2, version: 7 } }],
    [{ kind: "patchStop", stopId: "kyo", body: { notes: "Temples" } }, { method: "PATCH", path: "/stops/kyo", body: { notes: "Temples", version: 7 } }],
    [{ kind: "setNights", nights: [{ stopId: "kyo", nights: 5 }] }, { method: "PUT", path: "/routes/r1/nights", body: { nights: [{ stopId: "kyo", nights: 5 }], version: 7 } }],
    [{ kind: "deleteStop", stopId: "kyo" }, { method: "DELETE", path: "/stops/kyo?version=7" }],
    [{ kind: "patchRoute", body: { name: "Plan B" } }, { method: "PATCH", path: "/routes/r1", body: { name: "Plan B", version: 7 } }],
    [
      { kind: "addLeg", stopId: "kyo", body: { mode: "flight", from: hubA, to: hubB, number: "NH 15" } },
      { method: "POST", path: "/stops/kyo/legs", body: { mode: "flight", from: { kind: "airport", id: "HND" }, to: { kind: "airport", id: "ITM" }, number: "NH 15", version: 7 } },
    ],
    [
      { kind: "addHomeLeg", body: { mode: "flight", from: hubB, to: hubA } },
      { method: "POST", path: "/routes/r1/home-legs", body: { mode: "flight", from: { kind: "airport", id: "ITM" }, to: { kind: "airport", id: "HND" }, version: 7 } },
    ],
    [{ kind: "patchLeg", legId: "lg1", body: { priceCad: null, to: hubB } }, { method: "PATCH", path: "/legs/lg1", body: { priceCad: null, to: { kind: "airport", id: "ITM" }, version: 7 } }],
    [{ kind: "deleteLeg", legId: "lg1" }, { method: "DELETE", path: "/legs/lg1?version=7" }],
    [{ kind: "setStay", stopId: "kyo", hotel, status: "chosen" }, { method: "PUT", path: "/stops/kyo/stays/h1", body: { status: "chosen", version: 7 } }],
    [
      { kind: "setStay", stopId: "kyo", hotel, status: "booked", rooms: 2, dates: { arrive: "2027-05-14", depart: "2027-05-16" }, freeCancelUntil: null },
      { method: "PUT", path: "/stops/kyo/stays/h1", body: { status: "booked", rooms: 2, arrive: "2027-05-14", depart: "2027-05-16", freeCancelUntil: null, version: 7 } },
    ],
    [{ kind: "removeStay", stopId: "kyo", hotelId: "h1" }, { method: "DELETE", path: "/stops/kyo/stays/h1?version=7" }],
    // Plans are safe to repeat, so they carry no version.
    [{ kind: "plan", stopId: "kyo", activity: { id: "a1", title: "Tea" } }, { method: "PUT", path: "/stops/kyo/plans/a1" }],
    [{ kind: "plan", stopId: "kyo", activity: { id: "a1", title: "Tea" }, body: { day: 2 } }, { method: "PUT", path: "/stops/kyo/plans/a1", body: { day: 2 } }],
    [{ kind: "unplan", stopId: "kyo", activityId: "a1" }, { method: "DELETE", path: "/stops/kyo/plans/a1" }],
    [{ kind: "planDay", stopId: "kyo", activityId: "a1", body: { day: 1, startTime: null } }, { method: "PUT", path: "/stops/kyo/plans/a1", body: { day: 1, startTime: null } }],
  ];

  it.each(all)("$kind", (edit, request) => {
    expect(requestFor(7, toWrite("r1", edit))).toEqual(request);
  });
});

describe("parseWrite: a write checked with its endpoint's own schema", () => {
  /** The fields a refusal names. */
  const refused = (write: RouteWrite, version: unknown) => {
    const result = parseWrite(write, version);
    return result.success ? [] : Object.keys(result.error.flatten().fieldErrors);
  };

  it("refuses what the endpoint refuses, and names the same field", () => {
    const bad = parseWrite({ kind: "patchStop", stopId: "s1", body: { nights: 500 } }, 3);
    expect(!bad.success && bad.error.flatten().fieldErrors).toHaveProperty("nights");
    const noVersion = parseWrite({ kind: "patchStop", stopId: "s1", body: { nights: 2 } }, undefined);
    expect(!noVersion.success && noVersion.error.flatten().fieldErrors).toHaveProperty("version");
  });

  it.each<[RouteWrite, string]>([
    [{ kind: "patchRoute", routeId: "r1", body: { name: "" } }, "name"],
    [{ kind: "addStop", routeId: "r1", body: { cityCode: "OSA", position: -1 } }, "position"],
    [{ kind: "reorder", routeId: "r1", stopIds: [] }, "stopIds"],
    [{ kind: "setNights", routeId: "r1", nights: [] }, "nights"],
    [{ kind: "addLeg", stopId: "s1", body: { ...leg, seq: 99 } }, "seq"],
    [{ kind: "addHomeLeg", routeId: "r1", body: { ...leg, departAt: "tomorrow" } }, "departAt"],
    [{ kind: "patchLeg", legId: "lg1", body: { durationMin: -5 } }, "durationMin"],
    [{ kind: "setStay", stopId: "s1", hotelId: "h1", body: { status: "booked", arrive: "2027-04-03", depart: "2027-04-01" } }, "depart"],
    [{ kind: "plan", stopId: "s1", activityId: "a1", body: { startTime: "9am" } }, "startTime"],
  ])("$kind names the field that is wrong", (write, field) => {
    expect(refused(write, 3)).toEqual([field]);
  });

  /** One good write of each kind that needs the Route's version, as it comes back. */
  const versioned: RouteWrite[] = [
    { kind: "patchRoute", routeId: "r1", body: { name: "Plan B" } },
    { kind: "addStop", routeId: "r1", body: { cityCode: "OSA", nights: 2, arriveMode: "train" } },
    { kind: "reorder", routeId: "r1", stopIds: ["s2", "s1"] },
    { kind: "setNights", routeId: "r1", nights: [{ stopId: "s1", nights: 5 }] },
    { kind: "patchStop", stopId: "s1", body: { nights: 2 } },
    { kind: "deleteStop", stopId: "s1" },
    { kind: "addLeg", stopId: "s1", body: { ...leg, status: "held" } },
    { kind: "addHomeLeg", routeId: "r1", body: { ...leg, status: "idea" } },
    { kind: "patchLeg", legId: "lg1", body: { priceCad: null } },
    { kind: "deleteLeg", legId: "lg1" },
    { kind: "setStay", stopId: "s1", hotelId: "h1", body: { status: "chosen" } },
    { kind: "removeStay", stopId: "s1", hotelId: "h1" },
  ];

  it.each(versioned)("$kind comes back without the version in its body, and needs one", (write) => {
    expect(parseWrite(write, 3)).toEqual({ success: true, write, version: 3 });
    expect(refused(write, undefined)).toEqual(["version"]);
  });

  it("fills in what the endpoint fills in, and reads a delete's version from its query", () => {
    expect(parseWrite({ kind: "addStop", routeId: "r1", body: { cityCode: "OSA" } }, 3)).toMatchObject({ write: { body: { cityCode: "OSA", nights: 2, arriveMode: "flight" } } });
    expect(parseWrite({ kind: "deleteStop", stopId: "s1" }, "3")).toMatchObject({ success: true, version: 3 });
  });

  it("a plan needs no version, and a field it leaves out stays out", () => {
    const ok = parseWrite({ kind: "plan", stopId: "s1", activityId: "a1", body: { day: 2 } }, undefined);
    expect(ok.success && ok.write).toStrictEqual({ kind: "plan", stopId: "s1", activityId: "a1", body: { day: 2 } });
    expect(parseWrite({ kind: "plan", stopId: "s1", activityId: "a1" }, undefined)).toStrictEqual({
      success: true,
      write: { kind: "plan", stopId: "s1", activityId: "a1" },
      version: undefined,
    });
  });

  it("an unplan has nothing to check", () => {
    const write: RouteWrite = { kind: "unplan", stopId: "s1", activityId: "a1" };
    expect(parseWrite(write, undefined)).toEqual({ success: true, write, version: undefined });
  });
});
