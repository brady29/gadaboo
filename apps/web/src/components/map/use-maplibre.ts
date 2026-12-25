/**
 * The life of a MapLibre map in a component: checking the browser can draw one, making it, starting it again when
 * the theme changes, noticing it has stopped drawing, and clearing it and its markers away. The component says what
 * to draw, and what to do when there can't be a map; MapLibre throws where there is no WebGL, and an error thrown
 * from an effect takes the whole page down.
 * Only import from components loaded with next/dynamic (ssr: false); the types are safe anywhere.
 */
import type maplibregl from "maplibre-gl";
import { useCallback, useEffect, useRef, useState } from "react";
import { webglAvailable } from "./base";

/** Why there is no map: the browser has no WebGL, making the map failed, or it was drawing and stopped. */
export type MapTrouble = "no-webgl" | "failed" | "stopped";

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
 * `draw` has run, for the effects that keep the map's data up to date. `setMarkers` puts a group of markers in place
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
    const draw = () => {
      latest.current.draw(m);
      setDrawn(true);
    };
    const { drawOn } = latest.current;
    if (drawOn) m.on(drawOn, draw);
    else draw();
    // Removing the map gives its context up too, which is no trouble to report.
    m.on("webglcontextlost", () => {
      if (map.current === m) latest.current.onUnavailable("stopped");
    });
    return () => {
      map.current = null;
      groups.forEach((group) => group.forEach((mk) => mk.remove()));
      groups.clear();
      m.remove();
      setDrawn(false);
    };
  }, [options.night]);

  return { container, map, drawn, setMarkers };
}
