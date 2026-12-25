"use client";

import type { PlaceRatingView } from "@gadaboo/contracts";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { keys } from "@/lib/query-keys";
import { ErrorNote, Spinner } from "./ui";

const link = "text-sky hover:underline";

/**
 * What Google says about a place. Asked for only when someone opens it, shown with Google's name beside it (and its
 * own disclosure on an AI summary), and never kept: closing the card drops it.
 */
export function PlaceRatingBody({ activityId, title }: { activityId: string; title: string }) {
  const q = useQuery({
    queryKey: keys.placeRating(activityId),
    queryFn: () => api<PlaceRatingView>(`/activities/${activityId}/rating`),
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
  });
  if (q.isPending) return <Spinner label="Asking Google" />;
  if (q.error) return <ErrorNote error={q.error} />;
  const { status, place } = q.data;
  if (status !== "ok" || !place)
    return <p className="text-xs text-ink-soft">{status === "busy" ? "Today's lookups are used up. Try again tomorrow." : status === "off" ? "Google ratings aren't set up here." : "Google has no match for this place."}</p>;
  return (
    <div className="space-y-1.5 text-sm" data-testid="place-rating">
      <p>
        {place.rating !== null ? (
          <>
            <span className="font-mono font-semibold">{place.rating.toFixed(1)}</span> out of 5
            {place.ratingCount !== null ? <span className="text-ink-soft"> from {place.ratingCount.toLocaleString("en-CA")} ratings</span> : null}
          </>
        ) : (
          <span className="text-ink-soft">No ratings yet</span>
        )}
      </p>
      {/* A wrong match has to be easy to spot. */}
      {place.name && place.name !== title ? <p className="text-xs text-ink-soft">Google calls it {place.name}.</p> : null}
      {place.summary ? (
        <div>
          <p>{place.summary.text}</p>
          <p className="mt-0.5 text-xs text-ink-soft">
            {place.summary.disclosure}
            {place.summary.reviewsUrl ? (
              <>
                {" · "}
                <a href={place.summary.reviewsUrl} target="_blank" rel="noopener noreferrer" className={link}>
                  Read the reviews
                </a>
              </>
            ) : null}
            {place.summary.reportUrl ? (
              <>
                {" · "}
                <a href={place.summary.reportUrl} target="_blank" rel="noopener noreferrer" className={link}>
                  Report this summary
                </a>
              </>
            ) : null}
          </p>
        </div>
      ) : null}
      <p className="text-xs text-ink-soft">
        {place.mapsUrl ? (
          <a href={place.mapsUrl} target="_blank" rel="noopener noreferrer" className={link} translate="no">
            Google Maps
          </a>
        ) : (
          <span translate="no">Google Maps</span>
        )}
      </p>
    </div>
  );
}

/** The button on an idea's card that opens its rating; nothing at all where ratings aren't set up. */
export function PlaceRatingToggle({ activityId, title, startOpen = false }: { activityId: string; title: string; startOpen?: boolean }) {
  const { config, me } = useAuth();
  const [open, setOpen] = useState(startOpen);
  if (!config?.ratings || me?.isDemo) return null;
  return (
    <div className="mt-1">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="-ml-1.5 inline-flex h-8 items-center rounded-lg px-1.5 text-xs text-ink-soft hover:bg-paper-2 hover:text-ink">
        Google rating
      </button>
      {open ? (
        <div className="mt-1 rounded-lg bg-paper p-2.5">
          <PlaceRatingBody activityId={activityId} title={title} />
        </div>
      ) : null}
    </div>
  );
}
