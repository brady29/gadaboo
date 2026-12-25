/**
 * GET /activities/:id/rating: what Google says about a place, fetched when its drawer opens and never stored. Shown
 * with "Google Maps" beside it, and a summary with its own disclosure and a way to report it, as Google's terms ask.
 */
export interface PlaceRating {
  /** Google's own name for the place, so a wrong match shows. */
  name: string;
  rating: number | null;
  ratingCount: number | null;
  mapsUrl: string | null;
  summary: { text: string; disclosure: string; reviewsUrl: string | null; reportUrl: string | null } | null;
}

export interface PlaceRatingView {
  /** "off": not set up here. "busy": today's lookups are used up. "none": Google has no match. */
  status: "ok" | "none" | "off" | "busy";
  place: PlaceRating | null;
}
