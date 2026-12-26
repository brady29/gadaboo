import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SignupDraft } from "./signup-draft";

const NOW = new Date("2027-01-10T12:00:00Z").getTime();
const answers: SignupDraft = {
  home: null,
  places: [{ kind: "country", country: { iso: "JP", name: "Japan", cities: 200 } }],
  startDate: "2027-05-03",
  latestReturn: "",
  travellers: 4,
  shape: null, style: null, finished: false,
  savedAt: NOW - 60_000,
};
const DRAFT = "trippr.signup-draft";
const NOTE = "trippr.first-trip";

/** The device's storage, shared by every tab. */
const memory = () => {
  const kept = new Map<string, string>();
  return {
    getItem: vi.fn((k: string) => kept.get(k) ?? null),
    setItem: vi.fn((k: string, v: string) => void kept.set(k, v)),
    removeItem: vi.fn((k: string) => void kept.delete(k)),
  };
};
/** Web Locks as the browser runs them: one holder at a time, the rest queued. */
const fakeLocks = () => {
  let tail: Promise<unknown> = Promise.resolve();
  return {
    request: <T>(_name: string, run: () => T | Promise<T>): Promise<T> => {
      const next = tail.then(run);
      tail = next.catch(() => undefined);
      return next;
    },
  };
};

/** Another tab: its own copy of the module, on the same storage. */
async function openTab() {
  vi.resetModules();
  return import("./first-trip-once");
}

let device: ReturnType<typeof memory>;
beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  device = memory();
  device.setItem(DRAFT, JSON.stringify(answers));
  vi.stubGlobal("window", { localStorage: device });
  vi.stubGlobal("navigator", { locks: fakeLocks() });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Runs until everything is settled, as long as that takes on the clock. */
async function settle<T>(...running: Promise<T>[]) {
  const all = Promise.allSettled(running);
  await vi.advanceTimersByTimeAsync(120_000);
  return all;
}
const takes = (ms: number, id = "trip1") => vi.fn(() => new Promise<{ id: string }>((r) => setTimeout(() => r({ id }), ms)));
const never = () => new Promise<{ id: string }>(() => undefined);

describe.each([
  ["with Web Locks", () => ({ locks: fakeLocks() })],
  ["without Web Locks", () => ({})],
  ["with Web Locks refused", () => ({ locks: { request: () => Promise.reject(new Error("SecurityError")) } })],
])("one trip from the answers, %s", (_what, nav) => {
  beforeEach(() => vi.stubGlobal("navigator", nav()));

  it("is made by one of two tabs asking together, and the other hears which trip", async () => {
    const [a, b] = [await openTab(), await openTab()];
    const send = takes(800);
    const results = await settle(a.makeFirstTrip(answers, send), b.makeFirstTrip(answers, send, { onlyIfWaiting: true }));
    expect(send).toHaveBeenCalledTimes(1);
    expect(results.map((r) => r.status === "fulfilled" && r.value.outcome).sort()).toEqual(["made", "used"]);
    expect(device.getItem(DRAFT)).toBeNull();
    // Only the tab that didn't make it is told about it.
    expect([a.tripMadeElsewhere(answers), b.tripMadeElsewhere(answers)].sort()).toEqual([null, "trip1"].sort());
  });

  it("goes to the tab that is waiting when the first one fails", async () => {
    const [a, b] = [await openTab(), await openTab()];
    const second = takes(100, "trip2");
    const first = a.makeFirstTrip(answers, () => new Promise<{ id: string }>((_, no) => setTimeout(() => no(new Error("500")), 500)));
    await vi.advanceTimersByTimeAsync(100);
    const [failed, made] = await settle(first, b.makeFirstTrip(answers, second));
    expect(failed!.status).toBe("rejected");
    expect(made).toMatchObject({ value: { outcome: "made", trip: { id: "trip2" } } });
    expect(a.tripMadeElsewhere(answers)).toBe("trip2");
  });

  it("isn't blocked for good by a tab that crashed while making it", async () => {
    const [a, b] = [await openTab(), await openTab()];
    void a.makeFirstTrip(answers, never);
    await vi.advanceTimersByTimeAsync(100);
    const send = takes(10);
    void b.makeFirstTrip(answers, send);
    await vi.advanceTimersByTimeAsync(a.HOLD_MS - 1_000);
    expect(send).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2_000);
    expect(send).toHaveBeenCalledTimes(1);
  });
});

describe("the answers", () => {
  it("go back unchanged when the trip isn't made", async () => {
    const tab = await openTab();
    const [result] = await settle(tab.makeFirstTrip(answers, () => Promise.reject(new Error("500"))));
    expect(result).toMatchObject({ status: "rejected", reason: new Error("500") });
    expect(tab.waitingAnswers()).toEqual(answers);
    expect(device.getItem(NOTE)).toBeNull();
  });

  it("are not waiting while a tab has them, and are again once that tab is given up on", async () => {
    const [a, b] = [await openTab(), await openTab()];
    void a.makeFirstTrip(answers, never);
    await vi.advanceTimersByTimeAsync(100);
    expect(b.waitingAnswers()).toBeNull();
    await vi.advanceTimersByTimeAsync(b.HOLD_MS);
    expect(b.waitingAnswers()).toEqual(answers);
    b.dropAnswers();
    expect(b.waitingAnswers()).toBeNull();
  });

  it("are not taken unasked once they are gone from the device", async () => {
    const tab = await openTab();
    tab.dropAnswers();
    const send = takes(10);
    const [auto] = await settle(tab.makeFirstTrip(answers, send, { onlyIfWaiting: true }));
    expect(auto).toMatchObject({ value: { outcome: "gone" } });
    expect(send).not.toHaveBeenCalled();
    // Pressing Create is asking.
    const [asked] = await settle(tab.makeFirstTrip(answers, send));
    expect(asked).toMatchObject({ value: { outcome: "made" } });
  });

  it("make another trip when they are new ones, given later", async () => {
    const [a, b] = [await openTab(), await openTab()];
    await settle(a.makeFirstTrip(answers, takes(10)));
    const later = { ...answers, savedAt: NOW + 1 };
    const [result] = await settle(b.makeFirstTrip(later, takes(10, "trip2")));
    expect(result).toMatchObject({ value: { outcome: "made", trip: { id: "trip2" } } });
  });

  it("leave newer answers on the device alone", async () => {
    const tab = await openTab();
    const newer = { ...answers, travellers: 6, savedAt: NOW };
    device.setItem(DRAFT, JSON.stringify(newer));
    await settle(tab.makeFirstTrip(answers, takes(10)));
    expect(tab.waitingAnswers()).toEqual(newer);
  });

  it("go to one tab when two write their note at the same moment without Web Locks", async () => {
    vi.stubGlobal("navigator", {});
    const [a, b] = [await openTab(), await openTab()];
    const send = takes(10);
    const first = a.makeFirstTrip(answers, send);
    // Tab B looked before tab A's note reached it.
    device.getItem.mockImplementationOnce(() => null);
    await settle(first, b.makeFirstTrip(answers, send));
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("still make a trip with storage blocked", async () => {
    const refuse = () => {
      throw new Error("SecurityError");
    };
    vi.stubGlobal("window", { localStorage: { getItem: refuse, setItem: refuse, removeItem: refuse } });
    const tab = await openTab();
    const [result] = await settle(tab.makeFirstTrip(answers, takes(10)));
    expect(result).toMatchObject({ value: { outcome: "made" } });
    expect(tab.tripMadeElsewhere(answers)).toBeNull();
  });
});
