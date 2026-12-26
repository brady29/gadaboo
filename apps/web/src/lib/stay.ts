"use client";

import { endpoints } from "@gadaboo/contracts";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useAuth } from "./auth";
import { bboxParam, type Bbox } from "./bbox";
import { call } from "./call";
import { keys } from "./query-keys";

const useReady = () => useAuth().status === "signedIn";

/** The Area's stay card (score parts, explanation, snapshot date, coverage note). */
export function useAreaStay(areaId: string, enabled = true) {
  const ready = useReady();
  return useQuery({
    queryKey: keys.stay.area(areaId),
    queryFn: () => call(endpoints.stay.area, { params: { id: areaId } }),
    enabled: ready && enabled,
    staleTime: 5 * 60_000,
  });
}

/** Open-data hotels inside the Area's radius. Fetched only once the list is opened. */
export function useHotelSuggestions(areaId: string, enabled: boolean) {
  const ready = useReady();
  return useQuery({
    queryKey: keys.stay.suggestions(areaId),
    queryFn: () => call(endpoints.stay.hotelSuggestions, { params: { id: areaId }, query: { limit: 30 } }),
    enabled: ready && enabled,
    staleTime: 5 * 60_000,
  });
}

/** The "Stay prices" layer's cells for a viewport. The previous cells stay on screen while the next ones load. */
export function useStayCells(tripId: string, bbox: Bbox | null, enabled: boolean) {
  const ready = useReady();
  const param = bbox ? bboxParam(bbox) : "";
  return useQuery({
    queryKey: keys.stay.cells(tripId, param),
    queryFn: () => call(endpoints.stay.cells, { params: { id: tripId }, query: { bbox: param, limit: 1500 } }),
    enabled: ready && enabled && Boolean(bbox),
    staleTime: 10 * 60_000,
    placeholderData: keepPreviousData,
  });
}
