"use client";

import { endpoints, type CalendarFeedBody } from "@gadaboo/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "./auth";
import { call } from "./call";
import { keys } from "./query-keys";

/** Whether I have a calendar feed for this trip (the link itself is only shown when it's made). */
export function useCalendarFeed(tripId: string, enabled = true) {
  const ready = useAuth().status === "signedIn";
  return useQuery({
    queryKey: keys.calendarFeed(tripId),
    queryFn: () => call(endpoints.calendar.get, { params: { id: tripId } }),
    enabled: ready && enabled && Boolean(tripId),
  });
}

/** Make my link, or a new one (the old one stops working). */
export function useCreateCalendarFeed(tripId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CalendarFeedBody) => call(endpoints.calendar.create, { params: { id: tripId }, body }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: keys.calendarFeed(tripId) }),
  });
}

export function useDeleteCalendarFeed(tripId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => call(endpoints.calendar.remove, { params: { id: tripId } }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: keys.calendarFeed(tripId) }),
  });
}
