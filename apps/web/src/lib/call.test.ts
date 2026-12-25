import { endpoints, type LibraryActivity, type TripDetail } from "@gadaboo/contracts";
import { beforeEach, describe, expect, expectTypeOf, it, vi } from "vitest";
import { api, API_URL } from "./api";
import { call } from "./call";

// The real api(), watched, so a test can also answer in its place as the component tests do.
vi.mock("./api", async (importOriginal) => {
  const real = await importOriginal<typeof import("./api")>();
  return { ...real, api: vi.fn(real.api) };
});

const fetch = vi.fn<typeof globalThis.fetch>();

beforeEach(() => {
  vi.clearAllMocks();
  fetch.mockImplementation(async (_url, init) => (init?.method === "DELETE" ? new Response(null, { status: 204 }) : Response.json({ role: "owner" })));
  vi.stubGlobal("fetch", fetch);
});

describe("call: an endpoint from the table, called", () => {
  it("calls the endpoint's method and path, and answers the parsed body", async () => {
    const trip = await call(endpoints.trips.get, { params: { id: "t1" } });
    expectTypeOf(trip).toEqualTypeOf<TripDetail>();
    expect(trip).toEqual({ role: "owner" });
    expect(fetch).toHaveBeenCalledWith(`${API_URL}/trips/t1`, expect.objectContaining({ method: "GET" }));
  });

  it("sends the body as JSON", async () => {
    const idea = await call(endpoints.activities.vote, { params: { id: "a1" }, body: { value: 1 } });
    expectTypeOf(idea).toEqualTypeOf<LibraryActivity | null>();
    expect(fetch).toHaveBeenCalledWith(`${API_URL}/activities/a1/vote`, expect.objectContaining({ method: "PUT", body: '{"value":1}' }));
  });

  it("answers undefined for a 204", async () => {
    const gone = await call(endpoints.expenses.remove, { params: { id: "e1" } });
    expectTypeOf(gone).toEqualTypeOf<void>();
    expect(gone).toBeUndefined();
  });

  it("needs no arguments when the endpoint takes none", async () => {
    await call(endpoints.trips.list);
    expect(fetch).toHaveBeenCalledWith(`${API_URL}/trips`, expect.objectContaining({ method: "GET" }));
  });

  // Every component test replaces api() alone, so call must have no other way out.
  it("reaches the network only through api(), with the path, method, body, signal and token", async () => {
    const { signal } = new AbortController();
    const answer = { items: [] };
    vi.mocked(api).mockResolvedValueOnce(answer);
    expect(await call(endpoints.search.ideas, { params: { id: "t/1" }, query: { q: "tea house", km: 2 }, signal, token: "tok" })).toBe(answer);
    vi.mocked(api).mockResolvedValueOnce(answer);
    await call(endpoints.activities.update, { params: { id: "a1" }, body: { title: "Tea" } });
    // toStrictEqual: an option that isn't given isn't sent as undefined either.
    expect(vi.mocked(api).mock.calls).toStrictEqual([
      ["/trips/t%2F1/search?q=tea%20house&km=2", { method: "GET", signal, token: "tok" }],
      ["/activities/a1", { method: "PATCH", body: { title: "Tea" } }],
    ]);
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("what won't compile", () => {
  it("a call without the parameters the path names, which is refused before anything is sent", async () => {
    // @ts-expect-error params is required
    await expect(call(endpoints.trips.get)).rejects.toThrow('No "id" for the path /trips/:id');
    expect(fetch).not.toHaveBeenCalled();
  });

  it("a call without its body or query, or with one the endpoint doesn't take", () => {
    // Only the types are tested, so nothing here is run.
    const _never = () => [
      // @ts-expect-error body is required
      call(endpoints.activities.vote, { params: { id: "a1" } }),
      // @ts-expect-error a vote is 1, 0 or -1
      call(endpoints.activities.vote, { params: { id: "a1" }, body: { value: 2 } }),
      // @ts-expect-error query is required
      call(endpoints.trips.compare),
      // @ts-expect-error the endpoint takes no body
      call(endpoints.trips.get, { params: { id: "t1" }, body: {} }),
      // @ts-expect-error the path has no parameters
      call(endpoints.trips.list, { params: { id: "t1" } }),
      // The query may be left out when every key in it may.
      call(endpoints.activities.page, { params: { id: "t1" } }),
    ];
  });
});
