import type { Role } from "@gadaboo/contracts";
import type { FastifyRequest } from "fastify";
import { describe, expect, expectTypeOf, it, vi } from "vitest";
import { checkAccess, checkDeclared, RESOURCES, type Access } from "../src/access";
import type { AuthUser } from "../src/auth";
import { AppError, unauthorized } from "../src/errors";
import type { Guards } from "../src/services/guards";

/** What a route declares, checked against made-up requests and guards. */

const ANNA = { id: "anna", name: "Anna" } as AuthUser;
const signedIn = () => ANNA;
const signedOut = () => {
  throw unauthorized();
};
const request = (parts: { params?: unknown; query?: unknown; body?: unknown }) => ({ params: {}, query: {}, ...parts }) as FastifyRequest;

/** Guards that let everyone in as an owner, and keep what they were asked. */
function fakeGuards() {
  const asked: [string, string, string, Role][] = [];
  const guards = Object.fromEntries(
    RESOURCES.map((resource) => [
      resource,
      async (user: { id: string }, id: string, minimum: Role) => {
        asked.push([resource, user.id, id, minimum]);
        return { tripId: "trip-1", role: "owner" };
      },
    ]),
  ) as unknown as Guards;
  return { guards, asked };
}

const refusal = (work: Promise<unknown>) => work.then(() => null, (e: unknown) => e as AppError);

describe("checkAccess: the four kinds of declaration", () => {
  it("public asks for nothing, not even who is calling", async () => {
    const { guards, asked } = fakeGuards();
    const user = vi.fn(signedOut);
    expect(await checkAccess("public", request({}), guards, user)).toBeNull();
    expect(user).not.toHaveBeenCalled();
    expect(asked).toEqual([]);
  });

  it.each<[string, Access]>([
    ["user", "user"],
    ["own", { own: "the author" }],
  ])("%s needs someone signed in and asks no guard", async (_kind, access) => {
    const { guards, asked } = fakeGuards();
    expect(await checkAccess(access, request({}), guards, signedIn)).toBeNull();
    expect(await refusal(checkAccess(access, request({}), guards, signedOut))).toMatchObject({ status: 401 });
    expect(asked).toEqual([]);
  });

  it.each(RESOURCES)("a guarded %s asks its own guard, and gives back the answer", async (resource) => {
    const { guards, asked } = fakeGuards();
    const access = { [resource]: "editor" } as unknown as Access;
    expect(await checkAccess(access, request({ params: { id: "x-1" } }), guards, signedIn)).toEqual({ tripId: "trip-1", role: "owner" });
    expect(asked).toEqual([[resource, "anna", "x-1", "editor"]]);
  });

  it("passes on the guard's refusal", async () => {
    const { guards } = fakeGuards();
    guards.trip = async () => {
      throw new AppError(404, "not_found", "Trip not found");
    };
    expect(await refusal(checkAccess({ trip: "viewer" }, request({ params: { id: "x-1" } }), guards, signedIn))).toMatchObject({ status: 404 });
  });

  it("refuses to run a declaration that names nothing to check", async () => {
    const { guards } = fakeGuards();
    await expect(checkAccess({} as Access, request({ params: { id: "x-1" } }), guards, signedIn)).rejects.toThrow("names nothing to check");
  });
});

describe("checkAccess: where the id is", () => {
  const everywhere = { params: { id: "in-id", stopId: "in-params" }, query: { tripId: "in-query" }, body: { tripId: "in-body" } };

  it.each<[string, Access, string]>([
    ["params.id when nothing is said", { trip: "viewer" }, "in-id"],
    ["another path parameter", { stop: "viewer", from: "params.stopId" }, "in-params"],
    ["the query", { trip: "viewer", from: "query.tripId" }, "in-query"],
    ["the body", { trip: "viewer", from: "body.tripId" }, "in-body"],
  ])("reads %s", async (_where, access, id) => {
    const { guards, asked } = fakeGuards();
    await checkAccess(access, request(everywhere), guards, signedIn);
    expect(asked.map((a) => a[2])).toEqual([id]);
  });

  it.each<[string, unknown]>([
    ["no body", undefined],
    ["a null body", null],
    ["a body that is text", "tripId"],
    ["no such field", {}],
    ["an empty string", { tripId: "" }],
    ["a number", { tripId: 7 }],
    ["a list", { tripId: ["a", "b"] }],
    ["null", { tripId: null }],
  ])("answers a bad request that names the field, for %s", async (_what, body) => {
    const { guards, asked } = fakeGuards();
    const error = await refusal(checkAccess({ trip: "viewer", from: "body.tripId" }, request({ body }), guards, signedIn));
    expect(error).toMatchObject({
      status: 400,
      code: "bad_request",
      message: "Invalid request",
      details: { formErrors: [], fieldErrors: { tripId: ["Required"] } },
    });
    expect(asked).toEqual([]);
  });

  it("asks who is calling before it looks for the id", async () => {
    const { guards } = fakeGuards();
    expect(await refusal(checkAccess({ trip: "viewer", from: "query.tripId" }, request({}), guards, signedOut))).toMatchObject({ status: 401 });
  });
});

describe("the Access type", () => {
  it("takes each good shape", () => {
    expectTypeOf<"public">().toExtend<Access>();
    expectTypeOf<"user">().toExtend<Access>();
    expectTypeOf<{ own: string }>().toExtend<Access>();
    expectTypeOf<{ trip: "viewer" }>().toExtend<Access>();
    expectTypeOf<{ route: "editor" }>().toExtend<Access>();
    expectTypeOf<{ stop: "editor"; from: "params.stopId" }>().toExtend<Access>();
    expectTypeOf<{ activity: "viewer" }>().toExtend<Access>();
    expectTypeOf<{ leg: "editor" }>().toExtend<Access>();
    expectTypeOf<{ area: "viewer"; from: "query.areaId" }>().toExtend<Access>();
    expectTypeOf<{ hotel: "owner"; from: "body.hotelId" }>().toExtend<Access>();
  });

  it("refuses a guard beside `own`, which would skip the guard", () => {
    expectTypeOf<{ trip: "editor"; own: string }>().not.toExtend<Access>();
    // @ts-expect-error a guard and `own` at once
    const both: Access = { trip: "editor", own: "x" };
    expect(() => checkDeclared(both, "GET /x")).toThrow();
  });

  it("refuses two guards, where only one would be checked", () => {
    expectTypeOf<{ trip: "editor"; route: "viewer" }>().not.toExtend<Access>();
    // @ts-expect-error two guards at once
    const both: Access = { trip: "editor", route: "viewer" };
    expect(() => checkDeclared(both, "GET /x")).toThrow();
  });

  it("refuses `from` with nothing to guard", () => {
    expectTypeOf<{ own: string; from: "body.tripId" }>().not.toExtend<Access>();
    expectTypeOf<{ from: "body.tripId" }>().not.toExtend<Access>();
  });
});

describe("checkDeclared: a declaration as it is when the route registers", () => {
  it.each<[string, unknown]>([
    ["public", "public"],
    ["user", "user"],
    ["own", { own: "the author" }],
    ...RESOURCES.map((resource): [string, unknown] => [resource, { [resource]: "viewer" }]),
    ["a place in the path", { stop: "editor", from: "params.stopId" }],
    ["a place in the query", { trip: "viewer", from: "query.tripId" }],
    ["a place in the body", { trip: "owner", from: "body.tripId" }],
  ])("takes %s", (_what, access) => {
    expect(() => checkDeclared(access, "GET /x")).not.toThrow();
  });

  it.each<[string, unknown]>([
    ["null", null],
    ["false", false],
    ["an empty string", ""],
    ["another word", "everyone"],
    ["a role alone", "editor"],
    ["a list", ["user"]],
    ["nothing named", {}],
    ["only `from`", { from: "body.tripId" }],
    ["two guards", { trip: "editor", route: "viewer" }],
    ["a guard and own", { trip: "editor", own: "x" }],
    ["a guard and an own left undefined", { trip: "editor", own: undefined }],
    ["a kind of thing with no guard", { expense: "editor" }],
    ["a name every object has", { constructor: "editor" }],
    ["a guard and a key nobody reads", { trip: "editor", form: "body.tripId" }],
    ["no such role", { trip: "admin" }],
    ["an undefined role", { trip: undefined }],
    ["an empty own", { own: "" }],
    ["a blank own", { own: " " }],
    ["own that is not text", { own: true }],
    ["own with from", { own: "x", from: "body.tripId" }],
    ["from another place", { trip: "editor", from: "headers.trip" }],
    ["from with no name", { trip: "editor", from: "body." }],
    ["from with no place", { trip: "editor", from: "tripId" }],
    ["from with a name inside another", { trip: "editor", from: "body.trip.id" }],
    ["from with a space after the name", { trip: "editor", from: "body.tripId " }],
    ["from with a line break after the name", { trip: "editor", from: "body.tripId\n" }],
    ["from that is not text", { trip: "editor", from: 7 }],
  ])("refuses %s, and names the route", (_what, access) => {
    expect(() => checkDeclared(access, "GET /x/:id")).toThrow("GET /x/:id");
  });
});
