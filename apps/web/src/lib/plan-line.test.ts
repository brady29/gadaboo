import type { AssistantChangeCard, AssistantTurn, RouteView } from "@gadaboo/contracts";
import { describe, expect, it } from "vitest";
import { changedStops } from "./plan-line";

const stop = (id: string, name: string, nights: number) => ({ id, nights, city: { name } });
const view = { route: { id: "r1" }, stops: [stop("s1", "Kyoto", 3), stop("s2", "Busan", 4), stop("s3", "Seoul", 3)] } as unknown as RouteView;
const turn = (change: Partial<AssistantChangeCard>): AssistantTurn => ({
  role: "assistant",
  text: "",
  at: "",
  changes: [{ changeSetId: "c", routeId: "r1", summary: "", lines: [], diffs: [], status: "applied", via: "agent", ...change }],
});
const nights = {
  title: "Route stops · Main route",
  more: null,
  rows: [
    { before: "Kyoto · Oct 8 – Oct 11 · 3 nights", after: "Kyoto · Oct 8 – Oct 11 · 3 nights" },
    { before: "Busan · Oct 15 – Oct 18 · 3 nights", after: "Busan · Oct 15 – Oct 19 · 4 nights" },
    // Only its dates moved.
    { before: "Seoul · Oct 18 – Oct 21 · 3 nights", after: "Seoul · Oct 19 – Oct 22 · 3 nights" },
    { before: "Home · Oct 21", after: "Home · Oct 22" },
  ],
};

describe("the stops a chat changed", () => {
  it("marks stops with other nights, not ones that only moved along", () => {
    expect([...changedStops([turn({ diffs: [nights] })], view)]).toEqual(["s2"]);
  });

  it("marks the stop a hotel, note or ticket change is about", () => {
    expect([...changedStops([turn({ diffs: [{ title: "Hotels in Seoul", rows: [], more: null }] })], view)]).toEqual(["s3"]);
    expect([...changedStops([turn({ diffs: [{ title: "Notes for Kyoto", rows: [], more: null }] })], view)]).toEqual(["s1"]);
  });

  it("marks nothing once it is undone, or for another route", () => {
    expect(changedStops([turn({ diffs: [nights], status: "undone" }), turn({ diffs: [nights], routeId: "r2" })], view).size).toBe(0);
  });
});
