import { act, cleanup, render } from "@testing-library/react";
import type maplibregl from "maplibre-gl";
import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let webgl = true;
vi.mock("./base", () => ({ webglAvailable: () => webgl }));
const { COME_BACK_MS, useMapLibre } = await import("./use-maplibre");

/** A map that only remembers what was done to it, and fires what the test tells it to. */
class FakeMap {
  handlers = new Map<string, (() => void)[]>();
  removed = false;
  on(event: string, fn: () => void) {
    this.handlers.set(event, [...(this.handlers.get(event) ?? []), fn]);
  }
  fire(event: string) {
    act(() => this.handlers.get(event)?.forEach((fn) => fn()));
  }
  remove() {
    this.removed = true;
    // The real one gives its context up as it goes.
    this.handlers.get("webglcontextlost")?.forEach((fn) => fn());
  }
}

let maps: FakeMap[] = [];
let makeFails = false;
const draw = vi.fn();
const unavailable = vi.fn();
const pins: { on: FakeMap; removed: boolean }[] = [];

function Host({ night = false, stops = 1, drawOn }: { night?: boolean; stops?: number; drawOn?: "load" | "style.load" }) {
  const { container, map, drawn, setMarkers } = useMapLibre({
    night,
    make: () => {
      if (makeFails) throw new Error("Failed to initialize WebGL");
      const m = new FakeMap();
      maps.push(m);
      return m as unknown as maplibregl.Map;
    },
    draw,
    ...(drawOn ? { drawOn } : {}),
    onUnavailable: unavailable,
  });
  useEffect(() => {
    if (!map.current || !drawn) return;
    const on = map.current as unknown as FakeMap;
    const made = Array.from({ length: stops }, () => {
      const pin = { on, removed: false, remove: () => void (pin.removed = true) };
      pins.push(pin);
      return pin as unknown as maplibregl.Marker;
    });
    setMarkers("stops", made);
  }, [stops, map, drawn, setMarkers]);
  return <div ref={container} data-drawn={drawn} />;
}
/** Puts the page in the background, or back on screen. */
function hide(hidden: boolean) {
  Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
  act(() => void document.dispatchEvent(new Event("visibilitychange")));
}
const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
const showing = () => pins.filter((p) => !p.removed);

beforeEach(() => {
  webgl = true;
  makeFails = false;
  maps = [];
  pins.length = 0;
  draw.mockReset();
  unavailable.mockReset();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  hide(false);
});

describe("a MapLibre map's life", () => {
  it("draws once the map has loaded, or at once when it needn't wait", () => {
    render(<Host drawOn="load" />);
    expect(draw).not.toHaveBeenCalled();
    maps[0]!.fire("load");
    expect(draw).toHaveBeenCalledWith(maps[0]);
    expect(showing()).toHaveLength(1);
    render(<Host />);
    expect(draw).toHaveBeenCalledWith(maps[1]);
  });

  it("says there is no map, and throws nothing, without WebGL or when making it fails", () => {
    webgl = false;
    render(<Host />);
    expect(maps).toHaveLength(0);
    expect(unavailable.mock.calls).toEqual([["no-webgl"]]);
    webgl = true;
    makeFails = true;
    render(<Host />);
    expect(unavailable.mock.calls).toEqual([["no-webgl"], ["failed"]]);
    expect(draw).not.toHaveBeenCalled();
  });

  it("says when a map stops drawing and doesn't come back", () => {
    vi.useFakeTimers();
    render(<Host />);
    maps[0]!.fire("webglcontextlost");
    wait(COME_BACK_MS - 1);
    expect(unavailable).not.toHaveBeenCalled();
    wait(1);
    expect(unavailable.mock.calls).toEqual([["stopped"]]);
  });

  it("keeps a map that comes back, brings it up to date, and draws its layers only once", () => {
    vi.useFakeTimers();
    const view = render(<Host drawOn="style.load" />);
    maps[0]!.fire("style.load");
    expect(showing()).toHaveLength(1);
    maps[0]!.fire("webglcontextlost");
    // Nothing touches the map while it has no style; what changed meanwhile is put on it afterwards.
    view.rerender(<Host drawOn="style.load" stops={3} />);
    expect(showing()).toHaveLength(1);
    maps[0]!.fire("style.load");
    expect(showing()).toHaveLength(3);
    wait(COME_BACK_MS * 2);
    expect(unavailable).not.toHaveBeenCalled();
    expect(draw).toHaveBeenCalledTimes(1);
    expect(maps).toHaveLength(1);
  });

  it("gives a map in the background as long as it takes, and starts counting when the page is back", () => {
    vi.useFakeTimers();
    render(<Host />);
    hide(true);
    maps[0]!.fire("webglcontextlost");
    wait(COME_BACK_MS * 10);
    expect(unavailable).not.toHaveBeenCalled();
    hide(false);
    wait(COME_BACK_MS);
    expect(unavailable.mock.calls).toEqual([["stopped"]]);
  });

  it("says nothing more about a map that was taken away while it was lost", () => {
    vi.useFakeTimers();
    const view = render(<Host />);
    maps[0]!.fire("webglcontextlost");
    view.unmount();
    wait(COME_BACK_MS * 2);
    expect(unavailable).not.toHaveBeenCalled();
  });

  it("starts again for a change of theme, with its markers, and doesn't call that a map that stopped", () => {
    const view = render(<Host drawOn="load" stops={2} />);
    maps[0]!.fire("load");
    view.rerender(<Host drawOn="load" stops={2} night />);
    expect(maps.map((m) => m.removed)).toEqual([true, false]);
    expect(showing()).toHaveLength(0);
    maps[1]!.fire("load");
    expect(showing().map((p) => p.on)).toEqual([maps[1], maps[1]]);
    // Only the theme restarts it.
    view.rerender(<Host drawOn="load" stops={3} night />);
    expect(maps).toHaveLength(2);
    expect(showing()).toHaveLength(3);
    view.unmount();
    expect(maps[1]!.removed).toBe(true);
    expect(showing()).toHaveLength(0);
    expect(unavailable).not.toHaveBeenCalled();
  });
});
