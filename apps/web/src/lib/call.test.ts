import { endpoint, endpoints, type LibraryActivity, type SeedResult, type TripDetail } from "@gadaboo/contracts";
import { beforeEach, describe, expect, expectTypeOf, it, vi } from "vitest";
import { api, API_URL, ApiError, download, upload } from "./api";
import { call, callDownload, callUpload, ideaOrGone } from "./call";

// The real api(), upload() and download(), watched, so a test can also answer in their place as the component tests do.
vi.mock("./api", async (importOriginal) => {
  const real = await importOriginal<typeof import("./api")>();
  return { ...real, api: vi.fn(real.api), upload: vi.fn(real.upload), download: vi.fn(real.download) };
});

const fetch = vi.fn<typeof globalThis.fetch>();

// Endpoints of the kinds the wrappers for files are for, whatever the table holds.
const csv = endpoint<{ query?: { from?: string }; answer: Blob }>()("GET", "/trips/:id/expenses.csv");
const photos = endpoint<{ query?: { via?: string }; body: FormData; answer: string[] }>()("POST", "/trips/:id/inbox/upload");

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

describe("files", () => {
  it("callUpload sends the form through upload(), and answers what the endpoint does", async () => {
    const form = new FormData();
    form.append("text", "a note");
    const seed = await callUpload(endpoints.seed.read, { body: form });
    expectTypeOf(seed).toEqualTypeOf<SeedResult>();
    expect(seed).toEqual({ role: "owner" });
    expect(fetch).toHaveBeenCalledWith(`${API_URL}/seed`, expect.objectContaining({ method: "POST", body: form }));

    const { signal } = new AbortController();
    vi.mocked(upload).mockResolvedValueOnce(["i1"]);
    expect(await callUpload(photos, { params: { id: "t/1" }, query: { via: "share sheet" }, body: form, signal })).toEqual(["i1"]);
    expect(upload).toHaveBeenLastCalledWith("/trips/t%2F1/inbox/upload?via=share%20sheet", form, { signal });
  });

  it("callUpload refuses an endpoint that isn't a POST, before anything is sent", async () => {
    const replace = endpoint<{ body: FormData; answer: string[] }>()("PUT", "/trips/:id/photo");
    await expect(callUpload(replace, { params: { id: "t1" }, body: new FormData() })).rejects.toThrow("callUpload sends a POST, and /trips/:id/photo takes PUT");
    expect(upload).not.toHaveBeenCalled();
  });

  it("callDownload fetches the file through download(), with the name to fall back on", async () => {
    vi.mocked(download).mockResolvedValue(undefined);
    await callDownload(csv, "expenses.csv", { params: { id: "t/1" }, query: { from: "1 May" } });
    await callDownload(csv, "expenses.csv", { params: { id: "t1" } });
    expect(vi.mocked(download).mock.calls).toEqual([
      ["/trips/t%2F1/expenses.csv?from=1%20May", "expenses.csv"],
      ["/trips/t1/expenses.csv", "expenses.csv"],
    ]);
  });
});

describe("ideaOrGone: an Idea read back after a write", () => {
  it("answers the Idea as it is", () => {
    const idea = { id: "a1" } as LibraryActivity;
    const kept = ideaOrGone(idea as LibraryActivity | null);
    expectTypeOf(kept).toEqualTypeOf<LibraryActivity>();
    expect(kept).toBe(idea);
  });

  it("throws what the API answers for an Idea that is gone", () => {
    expect(() => ideaOrGone(null)).toThrow(new ApiError(404, "not_found", "Activity not found"));
    try {
      ideaOrGone(null);
    } catch (error) {
      expect(error).toMatchObject({ name: "ApiError", status: 404, code: "not_found" });
    }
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
      // @ts-expect-error the endpoint answers a file, which is callDownload's
      call(csv, { params: { id: "t1" } }),
      // @ts-expect-error a form is callUpload's
      call(endpoints.seed.read, { body: new FormData() }),
      // @ts-expect-error the endpoint takes only a form
      call(photos, { params: { id: "t1" }, body: {} }),
      // @ts-expect-error the endpoint takes no form
      callUpload(endpoints.activities.vote, { params: { id: "a1" }, body: new FormData() }),
      // @ts-expect-error the endpoint takes no body
      callUpload(endpoints.trips.get, { params: { id: "t1" }, body: new FormData() }),
      // @ts-expect-error params is required
      callUpload(photos, { body: new FormData() }),
      // @ts-expect-error the endpoint doesn't answer a file
      callDownload(endpoints.trips.get, "trip.txt", { params: { id: "t1" } }),
      // @ts-expect-error params is required
      callDownload(csv, "expenses.csv"),
      // The query may be left out when every key in it may.
      call(endpoints.activities.page, { params: { id: "t1" } }),
    ];
  });
});
