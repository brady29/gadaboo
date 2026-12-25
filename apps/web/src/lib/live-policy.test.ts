import { describe, expect, it } from "vitest";
import { backoffAfter, FIRST_RETRY_MS, LONGEST_RETRY_MS, mayConnect, nextRetry, retriesAfterEnd, STEADY_MS } from "./live-policy";

describe("the live stream's retry timing", () => {
  it("waits 2 seconds first, then twice as long each time, up to 30 seconds", () => {
    const waits: number[] = [];
    let backoff = FIRST_RETRY_MS;
    for (let i = 0; i < 7; i++) {
      const next = nextRetry(backoff, false);
      waits.push(next.wait);
      backoff = next.backoff;
    }
    expect(waits).toEqual([2000, 4000, 8000, 16_000, 30_000, 30_000, 30_000]);
    expect(backoff).toBe(LONGEST_RETRY_MS);
  });

  it("starts over at 2 seconds only after a stream that held, so one that keeps dropping is tried ever more slowly", () => {
    expect(backoffAfter(16_000, STEADY_MS)).toBe(FIRST_RETRY_MS);
    expect(backoffAfter(16_000, STEADY_MS - 1)).toBe(16_000);
    expect(backoffAfter(16_000, 0)).toBe(16_000);
  });

  it("reconnects at once when you came back before the stream had closed, and keeps the backoff where it was", () => {
    expect(nextRetry(8000, true)).toEqual({ wait: 0, backoff: 8000 });
  });
});

describe("when the live stream listens", () => {
  it("connects only for a page that is still there and in view", () => {
    expect(mayConnect({ stopped: false, visible: true })).toBe(true);
    expect(mayConnect({ stopped: true, visible: true })).toBe(false);
    expect(mayConnect({ stopped: false, visible: false })).toBe(false);
  });

  it("retries a dropped connection, but not one stopped because you're away or the page has gone", () => {
    expect(retriesAfterEnd({ stopped: false, away: false, visible: true })).toBe(true);
    expect(retriesAfterEnd({ stopped: false, away: true, visible: true })).toBe(false);
    expect(retriesAfterEnd({ stopped: false, away: false, visible: false })).toBe(false);
    expect(retriesAfterEnd({ stopped: true, away: false, visible: true })).toBe(false);
  });
});
