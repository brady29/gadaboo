/**
 * The life of a MapLibre map in a component: checking the browser can draw one, making it, starting it again when
 * the theme changes, noticing it has stopped drawing for good, and clearing it and its markers away. The component says what
 * to draw, and what to do when there can't be a map; MapLibre throws where there is no WebGL, and an error thrown
 * from an effect takes the whole page down.
 * Only import from components loaded with next/dynamic (ssr: false); the types are safe anywhere.
 */
import type maplibregl from "maplibre-gl";
import { useCallback, useEffect, useRef, useState } from "react";
import { webglAvailable } from "./base";

/** Why there is no map: the browser has no WebGL, making the map failed, or it was drawing and stopped. */
export type MapTrouble = "no-webgl" | "failed" | "stopped";

/**
 * How long a map that lost its WebGL context may take to come back, while the page is on screen. A phone takes the
 * context from a page in the background, and MapLibre sets the map up again when the browser gives it back.
 */
export const COME_BACK_MS = 4000;

export interface MapLibreOptions {
  /** Makes the map in its element. */
  make(container: HTMLElement): maplibregl.Map;
  /** Draws on the map, once for each map made: at `drawOn`, or as soon as it is made when there is none. */
  draw(map: maplibregl.Map): void;
  drawOn?: "load" | "style.load";
  /** Part of the map's style (day or night), so a change starts the map again. */
  night?: boolean;
  /** There is no map to show, or no longer one: show something else in its place. */
  onUnavailable(trouble: MapTrouble): void;
}

/**
 * `container` is the ref for the map's element. `map` holds the map while there is one, and `drawn` turns true once
 * `draw` has run, for the effects that keep the map's data up to date. While the map has lost its WebGL context it has
 * no style to change, so there is no `map` and `drawn` is false until it is back. `setMarkers` puts a group of markers in place
 * of that group's last ones.
 */
export function useMapLibre(options: MapLibreOptions) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const markers = useRef(new Map<string, maplibregl.Marker[]>());
  const [drawn, setDrawn] = useState(false);
  const latest = useRef(options);
  latest.current = options;

  const setMarkers = useCallback((group: string, next: maplibregl.Marker[]) => {
    markers.current.get(group)?.forEach((mk) => mk.remove());
    markers.current.set(group, next);
  }, []);

  useEffect(() => {
    if (!container.current) return;
    if (!webglAvailable()) return latest.current.onUnavailable("no-webgl");
    let m: maplibregl.Map;
    try {
      m = latest.current.make(container.current);
    } catch {
      return latest.current.onUnavailable("failed");
    }
    map.current = m;
    const groups = markers.current;
    let drew = false;
    const draw = () => {
      // A map that comes back has its sources and layers already, and says its style has loaded once more.
      if (drew) return;
      drew = true;
      latest.current.draw(m);
      setDrawn(true);
    };
    const { drawOn } = latest.current;
    if (drawOn) m.on(drawOn, draw);
    else draw();
    let lost = false;
    let removed = false;
    let giveUp: ReturnType<typeof setTimeout> | undefined;
    // Counted only while the page is on screen: in the background the context stays away.
    const waitForIt = () => {
      clearTimeout(giveUp);
      if (lost && !document.hidden) giveUp = setTimeout(() => latest.current.onUnavailable("stopped"), COME_BACK_MS);
    };
    m.on("webglcontextlost", () => {
      // Removing the map gives its context up too, which is no trouble to report.
      if (removed) return;
      lost = true;
      map.current = null;
      setDrawn(false);
      waitForIt();
    });
    // Once the context is back MapLibre loads the style it had again, and only then can the map be changed.
    m.on("style.load", () => {
      if (!lost) return;
      lost = false;
      clearTimeout(giveUp);
      map.current = m;
      if (drew) setDrawn(true);
    });
    document.addEventListener("visibilitychange", waitForIt);
    return () => {
      removed = true;
      clearTimeout(giveUp);
      document.removeEventListener("visibilitychange", waitForIt);
      map.current = null;
      groups.forEach((group) => group.forEach((mk) => mk.remove()));
      groups.clear();
      m.remove();
      setDrawn(false);
    };
  }, [options.night]);

  return { container, map, drawn, setMarkers };
}
