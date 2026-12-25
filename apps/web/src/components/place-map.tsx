"use client";

import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef } from "react";
import { useNight } from "@/lib/use-night";
import { mapStyle } from "./map/base";
import { useMapLibre, type MapTrouble } from "./map/use-maplibre";

/** A small map with one draggable pin, for nudging an activity's location. */
export default function PlaceMap({
  lat,
  lon,
  label,
  onMove,
  onUnavailable,
}: {
  lat: number;
  lon: number;
  label: string;
  onMove?: (point: { lat: number; lon: number }) => void;
  onUnavailable: (trouble: MapTrouble) => void;
}) {
  const marker = useRef<maplibregl.Marker | null>(null);
  const moved = useRef(onMove);
  moved.current = onMove;
  const night = useNight();
  const { container, map, setMarkers } = useMapLibre({
    night,
    // Where the pin is now, so a map started again by a change of theme opens there too.
    make: (el) => {
      const m = new maplibregl.Map({ container: el, style: mapStyle(night), center: [lon, lat], zoom: 15, attributionControl: { compact: true } });
      m.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
      return m;
    },
    draw: (m) => {
      const pin = new maplibregl.Marker({ draggable: Boolean(onMove), color: "#c2410c" }).setLngLat([lon, lat]).addTo(m);
      pin.getElement().setAttribute("aria-label", `Pin for ${label}`);
      pin.on("dragend", () => {
        const p = pin.getLngLat();
        moved.current?.({ lat: Number(p.lat.toFixed(6)), lon: Number(p.lng.toFixed(6)) });
      });
      marker.current = pin;
      setMarkers("pin", [pin]);
    },
    onUnavailable,
  });

  useEffect(() => {
    marker.current?.setLngLat([lon, lat]);
    map.current?.easeTo({ center: [lon, lat] });
  }, [lat, lon, map]);

  return <div ref={container} className="h-48 w-full overflow-hidden rounded-lg border border-line bg-paper-2" role="region" aria-label={`Map of ${label}`} />;
}
