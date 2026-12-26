import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("countStep", () => {
  async function run(nav: object) {
    const fetch = vi.fn(async () => new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetch);
    vi.stubGlobal("window", {});
    vi.stubGlobal("navigator", nav);
    const { countStep } = await import("./funnel");
    countStep("visit");
    countStep("visit");
    countStep("draft_made");
    return fetch.mock.calls as unknown as [string, RequestInit][];
  }

  it("sends each step once, with nothing but its name", async () => {
    const calls = await run({ doNotTrack: null });
    expect(calls.map(([, init]) => init.body)).toEqual(['{"step":"visit"}', '{"step":"draft_made"}']);
    expect(calls[0]![1].credentials).toBe("omit");
    expect(JSON.stringify(calls[0]![1].headers)).not.toMatch(/authorization/i);
  });

  it("sends nothing for Do Not Track or Global Privacy Control", async () => {
    expect(await run({ doNotTrack: "1" })).toEqual([]);
    vi.resetModules();
    expect(await run({ globalPrivacyControl: true })).toEqual([]);
  });
});
