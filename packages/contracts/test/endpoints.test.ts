import { describe, expect, expectTypeOf, it } from "vitest";
import { allEndpoints, endpoint, pathOf, type AnswerOf, type Endpoint, type PathParams, type TripDetail } from "../src";

describe("pathOf: an endpoint's path, filled in", () => {
  it("fills and encodes parameters and query values", () =>
    expect(pathOf("/cities/:code/areas", { code: "São Paulo" }, { tripId: "t 1" })).toBe("/cities/S%C3%A3o%20Paulo/areas?tripId=t%201"));

  it("encodes a slash in a parameter once", () => expect(pathOf("/cities/:code/wikivoyage", { code: "A/B" })).toBe("/cities/A%2FB/wikivoyage"));

  it("keeps a file ending after a parameter", () => expect(pathOf("/routes/:id/export.txt", { id: "r1" })).toBe("/routes/r1/export.txt"));

  it("fills every parameter, and never one that a value spells", () =>
    expect(pathOf("/stops/:id/plans/:activityId", { id: ":activityId", activityId: "a1" })).toBe("/stops/%3AactivityId/plans/a1"));

  it("leaves out undefined and null, and sends an empty string and false", () =>
    expect(pathOf("/hubs", {}, { q: "", city: undefined, kind: null, railOnly: false })).toBe("/hubs?q=&railOnly=false"));

  it("has no question mark when nothing in the query is sent", () => expect(pathOf("/hubs", {}, { q: undefined })).toBe("/hubs"));

  it("keeps the query in the order it is given", () => expect(pathOf("/paths", {}, { to: "OSA", from: "TYO", by: "minutes" })).toBe("/paths?to=OSA&from=TYO&by=minutes"));

  it("puts a value with a $ in as it is", () => expect(pathOf("/cities/:code/areas", { code: "$&$1" }, { tripId: "$&$1" })).toBe("/cities/%24%26%241/areas?tripId=%24%26%241"));

  it("sends a 0 in the query", () => expect(pathOf("/trips/:id/activities/page", { id: "t1" }, { offset: 0 })).toBe("/trips/t1/activities/page?offset=0"));

  it("throws for a parameter that is missing, and names it and the path", () => {
    // @ts-expect-error activityId is required
    expect(() => pathOf("/stops/:id/plans/:activityId", { id: "s1" })).toThrow('No "activityId" for the path /stops/:id/plans/:activityId');
  });
});

describe("the types an endpoint carries", () => {
  it("types parameters from the path", () => {
    expectTypeOf<PathParams<"/stops/:id/plans/:activityId">>().toEqualTypeOf<{ id: string; activityId: string }>();
    expectTypeOf<PathParams<"/routes/:id/export.txt">>().toEqualTypeOf<{ id: string }>();
    // eslint-disable-next-line @typescript-eslint/no-empty-object-type -- a path with no parameters needs exactly nothing
    expectTypeOf<PathParams<"/trips">>().toEqualTypeOf<{}>();
  });

  it("types the answer from the endpoint", () => {
    expectTypeOf<AnswerOf<Endpoint<"/trips/:id", { answer: TripDetail }>>>().toEqualTypeOf<TripDetail>();
    expectTypeOf<AnswerOf<Endpoint<"/trips/:id", { answer: void }>>>().toEqualTypeOf<void>();
  });
});

describe("naming an endpoint", () => {
  it("won't compile without its types", () => {
    // @ts-expect-error the types are required
    expect(endpoint()("GET", "/bare/:id")).toEqual({ method: "GET", path: "/bare/:id" });
    expect(endpoint<{ answer: TripDetail }>()("GET", "/trips/:id")).toEqual({ method: "GET", path: "/trips/:id" });
  });
});

describe("the table", () => {
  it("no method and path is in the table twice", () => {
    const seen = allEndpoints().map((e) => `${e.method} ${e.path}`);
    expect(new Set(seen).size).toBe(seen.length);
  });
});
