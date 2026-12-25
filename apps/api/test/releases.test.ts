import type { DataReleasesResponse } from "@gadaboo/contracts";
import { afterEach, describe, expect, it } from "vitest";
import { newestOverture } from "../src/services/releases/overture";
import { createReleases } from "../src/services/releases/service";
import { createRepositories } from "../src/repositories";
import { client, startHarness, type Harness } from "./harness";

const listing = (...releases: string[]) =>
  `<?xml version="1.0"?><ListBucketResult><Prefix>release/</Prefix>${releases.map((r) => `<CommonPrefixes><Prefix>release/${r}/</Prefix></CommonPrefixes>`).join("")}</ListBucketResult>`;
const fakeFetch = (answer: () => Response, counter = { n: 0 }) =>
  (async () => {
    counter.n++;
    return answer();
  }) as unknown as typeof fetch;
const BANK = { observations: [{ d: "2026-12-23", FXUSDCAD: { v: "1.4000" } }] };

describe("Overture's release list", () => {
  it("gives the newest release, whatever the order", () => {
    expect(newestOverture(listing("2026-12-16.0", "2026-11-18.0"))).toBe("2026-12-16.0");
    expect(newestOverture(listing("2026-12-16.2", "2026-12-16.10"))).toBe("2026-12-16.10");
  });
  it("is null when there is no release in it", () => {
    expect(newestOverture(listing())).toBeNull();
    expect(newestOverture(listing("beta"))).toBeNull();
    expect(newestOverture("<html>Service unavailable</html>")).toBeNull();
  });
});

describe("GET /data/releases", () => {
  let h: Harness;
  afterEach(async () => h?.close());
  const read = async () => (await client(h.app).get<DataReleasesResponse>("/data/releases")).body.releases;

  it("is public, asks once however many people look at once, and says what the publishers have now", async () => {
    const calls = { n: 0 };
    h = await startHarness({ fetches: { releases: fakeFetch(() => new Response(listing("2026-11-18.0", "2026-12-16.0")), calls), fx: fakeFetch(() => Response.json(BANK)) } });
    const [first] = await Promise.all([read(), read(), read()]);
    expect(first).toEqual([
      { source: "overture", kind: "release", latest: "2026-12-16.0", checkedAt: expect.any(String), ok: true },
      { source: "boc_fx", kind: "live", latest: "2026-12-23", checkedAt: null, ok: true },
    ]);
    await read();
    expect(calls.n).toBe(1);
  });

  it("asks again after a day; a failed check keeps the last answer, says so, and waits an hour", async () => {
    h = await startHarness();
    const repos = createRepositories(h.db);
    const calls = { n: 0 };
    let answer = () => new Response(listing("2026-11-18.0"));
    let at = Date.parse("2026-12-01T00:00:00Z");
    const make = () => createReleases({ repos, fetch: fakeFetch(() => answer(), calls), fx: null, now: () => at });
    const releases = make();
    expect((await releases.current())[0]).toMatchObject({ latest: "2026-11-18.0", ok: true });
    // Another instance reads the stored answer.
    expect((await make().current())[0]).toMatchObject({ latest: "2026-11-18.0", ok: true });
    expect(calls.n).toBe(1);

    at += 25 * 3_600_000;
    answer = () => new Response("busy", { status: 503 });
    const failed = { source: "overture", kind: "release", latest: "2026-11-18.0", checkedAt: "2026-12-01T00:00:00.000Z", ok: false };
    expect((await releases.current())[0]).toEqual(failed);
    expect((await releases.current())[0]).toEqual(failed);
    expect(calls.n).toBe(2);

    at += 61 * 60_000;
    answer = () => new Response(listing("2026-12-16.0"));
    expect((await releases.current())[0]).toMatchObject({ latest: "2026-12-16.0", ok: true });
  });

  it("counts an answer with no release in it as a failed check", async () => {
    h = await startHarness({ fetches: { releases: fakeFetch(() => new Response(listing())), fx: fakeFetch(() => new Response("no", { status: 500 })) } });
    expect(await read()).toEqual([
      { source: "overture", kind: "release", latest: null, checkedAt: null, ok: false },
      { source: "boc_fx", kind: "live", latest: null, checkedAt: null, ok: false },
    ]);
  });

  it("lists nothing when the checks are off", async () => {
    h = await startHarness();
    expect(await read()).toEqual([]);
  });
});
