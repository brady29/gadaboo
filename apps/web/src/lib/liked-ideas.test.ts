// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => vi.fn());
vi.mock("./api", () => ({ api, storage: { get: () => null, set: () => undefined } }));
const { matchIdeas, saveLikedIdeas, takeLikedIdeas, voteForLiked } = await import("./liked-ideas");

const tower = { cityCode: "LIS", title: "Belém Tower" };
const fado = { cityCode: "LIS", title: "Fado in Alfama" };

beforeEach(() => {
  api.mockReset();
  window.sessionStorage.clear();
});

describe("liked ideas on their way to the trip", () => {
  it("wait for their own trip, and are taken once", () => {
    saveLikedIdeas("t1", [tower]);
    expect(takeLikedIdeas("t2")).toEqual([]);
    expect(takeLikedIdeas("t1")).toEqual([tower]);
    expect(takeLikedIdeas("t1")).toEqual([]);
  });

  it("match the library by city and title, whatever the accents and marks", () => {
    const library = [{ id: "a", title: "Belem tower", cityCode: "LIS" }, { id: "b", title: "Fado in Alfama", cityCode: "OPO" }];
    expect(matchIdeas([tower, fado], library)).toEqual({ found: [{ idea: tower, id: "a" }], missing: [fado] });
  });

  it("vote for what is there and add what isn't", async () => {
    api.mockImplementation(async (path: string, options?: { method?: string }) => {
      if ((options?.method ?? "GET") === "GET") return [{ id: "a", title: "Belém Tower", cityCode: "LIS" }];
      return { id: "new" };
    });
    await voteForLiked("t1", [tower, fado], [0]);
    const writes = api.mock.calls.filter(([, o]) => (o?.method ?? "GET") !== "GET").map(([path]) => path as string);
    expect(writes.some((p) => p.includes("/a/vote"))).toBe(true);
    expect(writes.some((p) => p.includes("/new/vote"))).toBe(true);
  });
});
