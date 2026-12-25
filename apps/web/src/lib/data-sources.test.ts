import type { SourceReleaseView } from "@gadaboo/contracts";
import { describe, expect, it } from "vitest";
import { ago, dateIn, sourcesLine, sourceStatus } from "./data-sources";

const overture = { id: "overture", name: "Overture Maps Places", version: "2026-11-18.0" };
const bank = { id: "boc_fx", name: "Bank of Canada", version: "2026-09-28" };
const osm = { id: "osm", name: "OpenStreetMap", version: "overpass-2026-11-23" };
const release = (over: Partial<SourceReleaseView> = {}): SourceReleaseView => ({ source: "overture", kind: "release", latest: "2026-12-16.0", checkedAt: "2026-12-24T00:00:00Z", ok: true, ...over });

describe("sourceStatus", () => {
  it("says when the publisher has a newer release, even if today's check failed", () => {
    const newer = { state: "newer", text: "Newer release out: Dec 16, 2026" };
    expect(sourceStatus(overture, [release()])).toEqual(newer);
    expect(sourceStatus(overture, [release({ ok: false })])).toEqual(newer);
  });
  it("compares release numbers as numbers", () => {
    expect(sourceStatus({ ...overture, version: "2026-12-16.9" }, [release({ latest: "2026-12-16.10" })]).state).toBe("newer");
  });
  it("is current only when a check that worked found nothing newer", () => {
    expect(sourceStatus(overture, [release({ latest: "2026-11-18.0" })]).state).toBe("current");
    expect(sourceStatus(overture, [release({ latest: "2026-11-18.0", ok: false })]).state).toBe("failed");
    expect(sourceStatus(overture, [release({ latest: null, ok: false })]).state).toBe("failed");
    expect(sourceStatus({ ...overture, version: null }, [release()]).state).toBe("unchecked");
  });
  it("never compares the bank's live rates with the ones the stay prices were converted at", () => {
    const live = release({ source: "boc_fx", kind: "live", latest: "2026-12-23", checkedAt: null });
    const now = Date.parse("2026-12-24T12:00:00Z");
    expect(sourceStatus(bank, [{ ...live, latest: "2026-04-30" }], now)).toEqual({ state: "failed", text: "Expenses are on old rates, of Apr 30, 2026" });
    // The bank doesn't publish on weekends and holidays.
    expect(sourceStatus(bank, [{ ...live, latest: "2026-12-18" }], now).state).toBe("live");
    expect(sourceStatus(bank, [live], now)).toEqual({ state: "live", text: "Expenses use the rates of Dec 23, 2026" });
    expect(sourceStatus(bank, [{ ...live, latest: null, ok: false }]).state).toBe("failed");
  });
  it("doesn't call a source current when nobody asked its publisher", () => {
    expect(sourceStatus(osm, [release()]).state).toBe("unchecked");
    expect(sourceStatus(overture, null).state).toBe("unchecked");
  });
});

describe("sourcesLine", () => {
  const all = [bank, osm, overture];
  it("names the source with a newer release", () => {
    expect(sourcesLine(all, [release()])).toEqual({ state: "newer", text: "Overture Maps Places has a newer release: Dec 16, 2026" });
  });
  it("speaks only for the publishers that were asked", () => {
    expect(sourcesLine(all, [release({ latest: "2026-11-18.0" })]).text).toBe("Overture Maps Places: newest release loaded");
    expect(sourcesLine(all, [])).toMatchObject({ state: "unchecked" });
    expect(sourcesLine(all, null)).toMatchObject({ state: "failed" });
    expect(sourcesLine(all, [release({ latest: null, ok: false })])).toMatchObject({ state: "failed" });
  });
});

it("reads the date in a version name", () => {
  expect(dateIn("enwikivoyage-2026-11-20")).toBe("Nov 20, 2026");
  expect(dateIn("v3")).toBeNull();
  expect(dateIn(null)).toBeNull();
});

it("counts days since", () => {
  const now = Date.parse("2026-12-24T12:00:00Z");
  expect(ago("2026-12-24T01:00:00Z", now)).toBe("today");
  expect(ago("2026-11-22T12:00:00Z", now)).toBe("32 days ago");
  expect(ago(null, now)).toBe("never");
});
