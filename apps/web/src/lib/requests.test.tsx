import type { ChatMessage, ExploreQuery } from "@gadaboo/contracts";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BookTarget } from "./booking";

/**
 * What the data layer sends where a request is put together with any logic: an optional query value, a list, a body
 * with a part left out, a method or a path picked by a condition. The hooks are real and only api() and upload() are
 * faked, so each test pins the method, the path, the query (decoded, in order) and the body that reach them.
 */

interface Options {
  method?: string;
  body?: unknown;
  signal?: AbortSignal;
  token?: string;
}
const api = vi.fn<(path: string, options?: Options) => Promise<unknown>>();
const upload = vi.fn<(path: string, form: FormData) => Promise<unknown>>();
vi.mock("./api", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  api: (path: string, options?: Options) => api(path, options),
  upload: (path: string, form: FormData) => upload(path, form),
}));
const booking = { id: "demo", name: "Demo" };
vi.mock("./auth", () => ({ useAuth: () => ({ status: "signedIn", me: { id: "ana", name: "Ana" }, config: { booking }, offline: false }) }));
vi.mock("@/components/toast", () => ({ useToast: () => () => undefined }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => undefined }), useSearchParams: () => new URLSearchParams(), usePathname: () => "/" }));
const enqueue = vi.fn(async (_userId: string, _item: { path: string; method: string; body: unknown }) => undefined);
vi.mock("./outbox", async (importOriginal) => ({ ...(await importOriginal<object>()), enqueue: (...args: Parameters<typeof enqueue>) => enqueue(...args) }));
vi.mock("./image-resize", () => ({ prepareUploads: async (files: File[]) => files }));

const { ApiError } = await import("./api");
const { decideProposal } = await import("./assistant-actions");
const { useBookingOffers } = await import("./booking");
const { useLedgerWrite } = await import("./expenses");
const { useHubSearch, useVoteOn } = await import("./explorer");
const { fetchNeighbours, useGraph } = await import("./graph");
const { useTripGuides } = await import("./guides");
const { loadMedia } = await import("./media");
const { unsubscribe } = await import("./push");
const { useActivityPages, useClimate, useCompare, useCitySearch, usePath, useSearch, useSuggestions } = await import("./queries");
const { useExplore, useToggleSave } = await import("./saved");
const { addSeedIdeas, readSeed } = await import("./seed");
const { useHotelSuggestions, useStayCells } = await import("./stay");
const { useChangeWatch, useWatch } = await import("./watch");

/** A request as the API reads it. */
function sent(call = 0) {
  const [path, options] = api.mock.calls[call]!;
  const url = new URL(path, "http://x");
  return { method: options?.method ?? "GET", path: decodeURIComponent(url.pathname), query: [...url.searchParams], body: options?.body };
}
const get = (path: string, ...query: [string, string][]) => ({ method: "GET", path, query, body: undefined });

const client = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });
function hook<T>(use: () => T) {
  const qc = client();
  return renderHook(use, { wrapper: ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider> });
}
/** Mounts a query and answers the one request it sends. */
async function asked(use: () => unknown) {
  hook(use);
  await waitFor(() => expect(api).toHaveBeenCalled());
  expect(api).toHaveBeenCalledTimes(1);
  return sent();
}
/** Runs a mutation and answers the one request it sends. */
async function done<V>(use: () => { mutateAsync: (value: V) => Promise<unknown> }, value: V) {
  const { result } = hook(use);
  await act(async () => void (await result.current.mutateAsync(value)));
  expect(api).toHaveBeenCalledTimes(1);
  return sent();
}

beforeEach(() => {
  api.mockReset();
  api.mockResolvedValue({ items: {} });
  upload.mockReset();
  enqueue.mockClear();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("the library, search and suggestions leave out what isn't set", () => {
  it("useActivityPages drops an empty string, false and undefined, and sends a 0", async () => {
    api.mockResolvedValue({ items: [], total: 0, nextOffset: null });
    expect(
      await asked(() => useActivityPages("t1", { scope: "all", city: "", q: "tea house", tag: undefined, minScore: 0, fixedDates: false, unvoted: true, voted: false, sort: "score" })),
    ).toEqual(get("/trips/t1/activities/page", ["scope", "all"], ["q", "tea house"], ["minScore", "0"], ["unvoted", "true"], ["sort", "score"], ["offset", "0"]));
  });

  it("useActivityPages sends only the offset when nothing is filtered, and the next one for more", async () => {
    api.mockResolvedValueOnce({ items: [], total: 60, nextOffset: 50 }).mockResolvedValueOnce({ items: [], total: 60, nextOffset: null });
    const { result } = hook(() => useActivityPages("t1", {}));
    await waitFor(() => expect(result.current.hasNextPage).toBe(true));
    await act(async () => void (await result.current.fetchNextPage()));
    expect([sent(0), sent(1)]).toEqual([get("/trips/t1/activities/page", ["offset", "0"]), get("/trips/t1/activities/page", ["offset", "50"])]);
  });

  it.each([true, false])("useActivityPages sends indoor when it is %s", async (indoor) => {
    api.mockResolvedValue({ items: [], total: 0, nextOffset: null });
    expect(await asked(() => useActivityPages("t1", { indoor, includeUnlisted: false }))).toEqual(get("/trips/t1/activities/page", ["indoor", String(indoor)], ["offset", "0"]));
  });

  it("useActivityPages keeps a filter's own offset in its place, with the page's value", async () => {
    api.mockResolvedValue({ items: [], total: 0, nextOffset: null });
    expect(await asked(() => useActivityPages("t1", { offset: 7, q: "a&b=c+d" }))).toEqual(get("/trips/t1/activities/page", ["offset", "0"], ["q", "a&b=c+d"]));
  });

  it("useSearch drops what is empty, and can be cancelled", async () => {
    expect(await asked(() => useSearch("t1", { q: "quiet café", city: "", tag: undefined, near: "34.67,135.5", km: 2, limit: 0 }))).toEqual(
      get("/trips/t1/search", ["q", "quiet café"], ["near", "34.67,135.5"], ["km", "2"], ["limit", "0"]),
    );
    expect(api.mock.calls[0]![1]?.signal).toBeInstanceOf(AbortSignal);
  });

  it("useSuggestions sends indoor: false, and no query when nothing is asked for", async () => {
    expect(await asked(() => useSuggestions("t1", "s1", { limit: 6, bestTime: undefined, indoor: false }))).toEqual(get("/stops/s1/suggestions", ["limit", "6"], ["indoor", "false"]));
    expect(api.mock.calls[0]![1]?.signal).toBeInstanceOf(AbortSignal);
    api.mockClear();
    expect(await asked(() => useSuggestions("t1", "s1"))).toEqual(get("/stops/s1/suggestions"));
    expect(api.mock.calls[0]![0]).toBe("/stops/s1/suggestions");
  });
});

describe("look-ups", () => {
  it("useClimate sends its cities once each, sorted, as one list", async () => {
    expect(await asked(() => useClimate(["TYO", "OSA", "TYO"]))).toEqual(get("/climate", ["cities", "OSA,TYO"]));
  });

  it("useCompare and useCitySearch", async () => {
    expect(await asked(() => useCompare("r1", "r2"))).toEqual(get("/compare", ["a", "r1"], ["b", "r2"]));
    api.mockClear();
    expect(await asked(() => useCitySearch(""))).toEqual(get("/cities", ["q", ""], ["limit", "8"]));
    api.mockClear();
    expect(await asked(() => useCitySearch("São P"))).toEqual(get("/cities", ["q", "São P"], ["limit", "8"]));
  });

  it.each([true, false])("usePath sends railOnly when it is %s", async (railOnly) => {
    expect(await asked(() => usePath({ from: "TYO", to: "OSA", by: "minutes", railOnly }))).toEqual(
      get("/paths", ["from", "TYO"], ["to", "OSA"], ["by", "minutes"], ["railOnly", String(railOnly)]),
    );
  });

  it("useHubSearch sends an empty search, and a city and kind only when given", async () => {
    expect(await asked(() => useHubSearch("", ""))).toEqual(get("/hubs", ["q", ""], ["limit", "10"]));
    api.mockClear();
    expect(await asked(() => useHubSearch("kansai air", "OSA", "airport"))).toEqual(get("/hubs", ["q", "kansai air"], ["limit", "10"], ["city", "OSA"], ["kind", "airport"]));
  });

  it("useTripGuides sends a city only when there is one", async () => {
    expect(await asked(() => useTripGuides("t1", "CTU"))).toEqual(get("/trips/t1/guides", ["city", "CTU"]));
    for (const city of [undefined, ""]) {
      api.mockClear();
      expect(await asked(() => useTripGuides("t1", city))).toEqual(get("/trips/t1/guides"));
    }
  });
});

describe("the map", () => {
  it("useExplore sends a 0 and an empty string, joins its tags and leaves out what isn't set", async () => {
    expect(await asked(() => useExplore("t1", { lat: 0, lon: 135.5, km: 5, tags: ["food", "nature"], limit: undefined }))).toEqual(
      get("/trips/t1/explore", ["lat", "0"], ["lon", "135.5"], ["km", "5"], ["tags", "food,nature"]),
    );
    expect(api.mock.calls[0]![1]?.signal).toBeInstanceOf(AbortSignal);
    for (const [tags, text] of [[[], ""], ["", ""], ["food", "food"]] as const) {
      api.mockClear();
      expect(await asked(() => useExplore("t1", { lat: 1, lon: 2, tags, km: null } as ExploreQuery))).toEqual(get("/trips/t1/explore", ["lat", "1"], ["lon", "2"], ["tags", text]));
    }
  });

  it("useToggleSave saves with PUT and unsaves with DELETE", async () => {
    expect(await done(useToggleSave, { activityId: "a/1", saved: true, title: "Tea" })).toEqual({ method: "PUT", path: "/activities/a/1/save", query: [], body: undefined });
    expect(api.mock.calls[0]![0]).toBe("/activities/a%2F1/save");
    api.mockClear();
    expect(await done(useToggleSave, { activityId: "a1", saved: false })).toEqual({ method: "DELETE", path: "/activities/a1/save", query: [], body: undefined });
  });

  it("useGraph sends the Route or the city only for its own scope", async () => {
    const cases = [
      ["trip", "r1", "OSA", []],
      ["route", "r1", "OSA", [["routeId", "r1"]]],
      ["route", null, "OSA", []],
      ["route", "", null, []],
      ["city", "r1", "OSA", [["city", "OSA"]]],
      ["city", "r1", null, []],
    ] as const;
    for (const [scope, routeId, city, more] of cases) {
      api.mockClear();
      expect(await asked(() => useGraph("t1", scope, routeId, city))).toEqual({ ...get("/trips/t1/graph"), query: [["scope", scope], ...more] });
    }
  });

  it("fetchNeighbours encodes the node once", async () => {
    await fetchNeighbours("t1", "city:CKG");
    expect(sent()).toEqual(get("/trips/t1/graph/nodes/city:CKG/neighbours", ["limit", "50"]));
    expect(api.mock.calls[0]![0]).toContain("/nodes/city%3ACKG/");
  });

  it("useStayCells and useHotelSuggestions send their limits, and the viewport as one value", async () => {
    expect(await asked(() => useStayCells("t1", { minLon: 135, minLat: -34.5, maxLon: 135.6, maxLat: 0 }, true))).toEqual(
      get("/trips/t1/stay/cells", ["bbox", "135.0,-34.5,135.6,0.0"], ["limit", "1500"]),
    );
    api.mockClear();
    expect(await asked(() => useHotelSuggestions("ar1", true))).toEqual(get("/areas/ar1/hotel-suggestions", ["limit", "30"]));
  });

  it("loadMedia asks for up to 20 Ideas at a time, in one list", async () => {
    const ids = Array.from({ length: 21 }, (_, i) => `a${i}`);
    await Promise.all(ids.map((id) => loadMedia("t1", id)));
    expect(api).toHaveBeenCalledTimes(2);
    expect([sent(0), sent(1)]).toEqual([get("/trips/t1/media", ["ids", ids.slice(0, 20).join(",")]), get("/trips/t1/media", ["ids", "a20"])]);
  });
});

describe("a path picked by what it is for", () => {
  it.each(["hotels", "areas"] as const)("useVoteOn votes on %s", async (kind) => {
    for (const value of [1, 0, -1] as const) {
      api.mockClear();
      expect(await done(() => useVoteOn(kind), { id: "x1", value })).toEqual({ method: "PUT", path: `/${kind}/x1/vote`, query: [], body: { value } });
    }
  });

  it.each(["legs", "areas"] as const)("a watch on %s is read, set and stopped", async (kind) => {
    const path = `/${kind}/x1/watch`;
    expect(await asked(() => useWatch(kind, "x1"))).toEqual(get(path));
    api.mockClear();
    const body = { thresholdPct: 10, targetCad: null };
    expect(await done(() => useChangeWatch(kind, "x1"), { on: true, body })).toEqual({ method: "PUT", path, query: [], body });
    api.mockClear();
    expect(await done(() => useChangeWatch(kind, "x1"), { on: false })).toEqual({ method: "DELETE", path, query: [], body: undefined });
  });

  it("useBookingOffers asks for an activity's offers with its date, or a hotel's", async () => {
    const activity: BookTarget = { kind: "activity", tripId: "t1", activityId: "a1", stopId: "s1", title: "Tea", date: "2027-04-11" };
    expect(await asked(() => useBookingOffers(activity, 2, true))).toEqual(get("/activities/a1/offers", ["people", "2"], ["date", "2027-04-11"]));
    for (const date of [null, ""]) {
      api.mockClear();
      expect(await asked(() => useBookingOffers({ ...activity, date }, 3, true))).toEqual(get("/activities/a1/offers", ["people", "3"]));
    }
    api.mockClear();
    expect(await asked(() => useBookingOffers({ kind: "stay", tripId: "t1", stopId: "s1", hotelId: "h1", title: "Inn" }, 4, true))).toEqual(get("/stops/s1/stays/h1/offers", ["people", "4"]));
    // An id with a space is encoded once.
    api.mockClear();
    expect(await asked(() => useBookingOffers({ ...activity, activityId: "a 1" }, 2, true))).toEqual(get("/activities/a 1/offers", ["people", "2"], ["date", "2027-04-11"]));
    expect(api.mock.calls[0]![0]).toContain("/activities/a%201/offers?");
  });

  it.each(["apply", "dismiss"] as const)("decideProposal: %s, in the Assistant and in chat", async (action) => {
    const proposal = { id: "p/1", kind: "add_stop", status: "open", summary: "", routeId: "r1", version: 1 } as never;
    api.mockResolvedValue({ proposal: { id: "p/1", status: "dismissed" }, message: { id: "m1", proposals: [] } });
    await decideProposal(client(), { in: "assistant", tripId: "t1" }, proposal, action);
    await decideProposal(client(), { in: "chat", message: { id: "m1", tripId: "t1", proposals: [] } as unknown as ChatMessage, onMessage: () => undefined }, proposal, action);
    expect(api.mock.calls.map(([path, options]) => [options?.method, path, options?.body])).toEqual([
      ["POST", `/trips/t1/assistant/proposals/p%2F1/${action}`, undefined],
      ["POST", `/messages/m1/proposals/p%2F1/${action}`, undefined],
    ]);
  });
});

describe("a body put together, or kept for later", () => {
  const expense = { title: "Ramen", amount: 6000, currency: "JPY", paidBy: "ana", date: "2027-05-01", category: "food", split: { mode: "equal", people: ["ana"] } } as const;

  it("a new expense is sent as it is, and kept with the same path when there is no connection", async () => {
    const body = { ...expense, split: { mode: "equal" as const, people: ["ana"] } };
    expect(await done(() => useLedgerWrite("t1").create, body)).toEqual({ method: "POST", path: "/trips/t1/expenses", query: [], body });
    expect(enqueue).not.toHaveBeenCalled();
    api.mockReset();
    api.mockRejectedValue(new ApiError(0, "network", "offline"));
    await done(() => useLedgerWrite("t1").create, body);
    expect(enqueue).toHaveBeenCalledWith("ana", expect.objectContaining({ tripId: "t1", method: "POST", path: "/trips/t1/expenses", body: { ...body, clientRef: expect.stringMatching(/^ob/) } }));
  });

  it("the ledger's other writes send their value under its name", async () => {
    expect(await done(() => useLedgerWrite("t1").addGuest, "Sam")).toEqual({ method: "POST", path: "/trips/t1/ledger/guests", query: [], body: { name: "Sam" } });
    api.mockClear();
    expect(await done(() => useLedgerWrite("t1").removeGuest, "g1")).toEqual({ method: "DELETE", path: "/trips/t1/ledger/guests/g1", query: [], body: undefined });
    api.mockClear();
    expect(await done(() => useLedgerWrite("t1").setCurrency, "JPY")).toEqual({ method: "PUT", path: "/trips/t1/ledger", query: [], body: { currency: "JPY" } });
  });

  it("readSeed sends a link or text as JSON", async () => {
    await readSeed({ text: "https://example.com/a" });
    await readSeed({ text: "ten days in Japan", url: "https://example.com/b" });
    expect([sent(0), sent(1)]).toEqual([
      { method: "POST", path: "/seed", query: [], body: { url: "https://example.com/a" } },
      { method: "POST", path: "/seed", query: [], body: { url: "https://example.com/b", text: "ten days in Japan" } },
    ]);
    expect(upload).not.toHaveBeenCalled();
  });

  it("readSeed uploads a file, with the text and link beside it only when given", async () => {
    const file = new File(["x"], "shot.png", { type: "image/png" });
    await readSeed({ file, text: "note", url: "https://example.com/b" });
    await readSeed({ file });
    expect(upload.mock.calls.map(([path, form]) => [path, [...form.entries()].map(([key, value]) => [key, typeof value === "string" ? value : value.name])])).toEqual([
      ["/seed", [["file", "shot.png"], ["text", "note"], ["url", "https://example.com/b"]]],
      ["/seed", [["file", "shot.png"]]],
    ]);
    expect(api).not.toHaveBeenCalled();
  });

  it("addSeedIdeas sends the link only when there is one", async () => {
    await addSeedIdeas("t1", { places: [], more: [], url: "https://example.com/a" });
    await addSeedIdeas("t1", { places: [], more: [], url: null });
    expect([sent(0), sent(1)]).toStrictEqual([
      { method: "POST", path: "/trips/t1/seed", query: [], body: { places: [], more: [], url: "https://example.com/a" } },
      { method: "POST", path: "/trips/t1/seed", query: [], body: { places: [], more: [] } },
    ]);
  });

  it("unsubscribe names this browser's endpoint, and doesn't wait for ever", async () => {
    const subscription = { endpoint: "https://push.example/1", unsubscribe: async () => true };
    vi.stubGlobal("navigator", { serviceWorker: { getRegistration: async () => ({ pushManager: { getSubscription: async () => subscription } }) } });
    await unsubscribe();
    expect(sent()).toEqual({ method: "DELETE", path: "/me/push-subscriptions", query: [], body: { endpoint: "https://push.example/1" } });
    expect(api.mock.calls[0]![1]?.signal).toBeInstanceOf(AbortSignal);
  });
});
