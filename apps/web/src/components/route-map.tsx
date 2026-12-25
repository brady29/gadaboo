"use client";

import { revealStop } from "@/lib/reveal-stop";
import type { StopView } from "@gadaboo/contracts";
import type { GeoJSONSource } from "maplibre-gl";
import { useEffect } from "react";
import { routeSegments } from "@/lib/map-features";
import { useNight } from "@/lib/use-night";
import { addRouteLayers, createMap, fitTo, mapInk, stopMarker } from "./map/base";
import { useMapLibre, type MapTrouble } from "./map/use-maplibre";

/**
 * The route on a real map: solid lines for trains, dashed arcs for flights,
 * dotted lines for boats and roads. Markers jump to the matching stop card.
 */
export default function RouteMap({
  stops,
  className = "h-64 sm:h-80",
  onUnavailable,
}: {
  stops: StopView[];
  className?: string;
  onUnavailable: (trouble: MapTrouble) => void;
}) {
  // A dark basemap at night. The basemap is the map's style, so switching theme starts the map again.
  const night = useNight();

  const { container, map, drawn, setMarkers } = useMapLibre({
    night,
    // Opens on the stops as they are when it is made (the effect below follows changes).
    make: (el) => createMap(el, { night, points: stops.map((s) => [s.city.lon, s.city.lat]) }),
    drawOn: "load",
    draw: (m) => addRouteLayers(m, "route", night),
    onUnavailable,
  });

  useEffect(() => {
    const m = map.current;
    if (!m || !drawn) return;
    (m.getSource("route") as GeoJSONSource | undefined)?.setData(routeSegments(stops));
    setMarkers(
      "stops",
      stops.map((s, i) =>
        stopMarker(m, { n: i + 1, name: s.city.name, code: s.city.code, lat: s.city.lat, lon: s.city.lon }, () => {
          revealStop(s.id);
          document.getElementById(`stop-${s.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
        }),
      ),
    );
    fitTo(
      m,
      stops.map((s) => [s.city.lon, s.city.lat]),
      { padding: 48, maxZoom: 6 },
    );
  }, [stops, map, drawn, setMarkers]);

  return (
    <div className="relative overflow-hidden rounded-2xl border border-line bg-paper-2">
      <div ref={container} className={`w-full ${className}`} role="region" aria-label="Map of the route" />
      <div className="pointer-events-none absolute bottom-2 left-2 flex gap-3 rounded-md bg-card/90 px-2 py-1 text-[11px] text-ink-soft">
        <span className="flex items-center gap-1">
          <span className="inline-block h-0.5 w-5 bg-rail" /> train
        </span>
        <span className="flex items-center gap-1">
          <span className="inline-block w-5 border-t-2 border-dashed border-sky" /> flight
        </span>
        <span className="flex items-center gap-1">
          <span className="inline-block w-5 border-t-2 border-dotted" style={{ borderColor: mapInk(night).other }} /> boat / road
        </span>
      </div>
    </div>
  );
}
