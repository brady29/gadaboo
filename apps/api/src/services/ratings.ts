import type { PlaceRating, PlaceRatingView } from "@gadaboo/contracts";
import type { Repositories } from "../repositories";

/**
 * Google's rating and AI review summary for a place (Places API, New), looked up when someone opens the place. Off
 * unless GOOGLE_PLACES_API_KEY is set. Nothing Google answers is stored or logged: its terms only let an app keep the
 * place id, and this keeps not even that. The field mask asks only for what is shown, since each field sets the price,
 * and GOOGLE_PLACES_DAILY_LIMIT caps the lookups a day across every instance.
 */
export const SEARCH_URL = "https://places.googleapis.com/v1/places:searchText";
export const FIELD_MASK = ["displayName", "rating", "userRatingCount", "googleMapsUri", "reviewSummary"].map((f) => `places.${f}`).join(",");

export interface RatedPlace {
  title: string;
  cityName: string;
  lat?: number | null;
  lon?: number | null;
}

export interface Ratings {
  on: boolean;
  lookup(place: RatedPlace): Promise<PlaceRatingView>;
}

interface GooglePlace {
  displayName?: { text?: string };
  rating?: number;
  userRatingCount?: number;
  googleMapsUri?: string;
  reviewSummary?: { text?: { text?: string }; disclosureText?: { text?: string }; flagContentUri?: string; reviewsUri?: string };
}

/** Links are only ever followed to Google. */
function googleLink(url: string | undefined): string | null {
  try {
    const u = new URL(url ?? "");
    return u.protocol === "https:" && (u.hostname === "google.com" || u.hostname.endsWith(".google.com") || u.hostname === "maps.app.goo.gl") ? u.href : null;
  } catch {
    return null;
  }
}

export function readPlace(p: GooglePlace): PlaceRating {
  const text = p.reviewSummary?.text?.text?.trim();
  return {
    name: p.displayName?.text ?? "",
    rating: typeof p.rating === "number" ? p.rating : null,
    ratingCount: typeof p.userRatingCount === "number" ? p.userRatingCount : null,
    mapsUrl: googleLink(p.googleMapsUri),
    summary: text
      ? {
          text,
          disclosure: p.reviewSummary?.disclosureText?.text ?? "Summarized with Gemini",
          reviewsUrl: googleLink(p.reviewSummary?.reviewsUri),
          reportUrl: googleLink(p.reviewSummary?.flagContentUri),
        }
      : null,
  };
}

export function createRatings(deps: {
  repos: Pick<Repositories, "ratings">;
  fetch: typeof fetch | null;
  apiKey: string | null;
  dailyLimit: number;
  now?: () => Date;
  log?: { warn(obj: unknown, msg?: string): void };
}): Ratings {
  const { repos, apiKey, dailyLimit, log } = deps;
  const now = deps.now ?? (() => new Date());
  const answer = (status: PlaceRatingView["status"], place: PlaceRating | null = null): PlaceRatingView => ({ status, place });
  const on = Boolean(deps.fetch && apiKey);
  return {
    on,
    async lookup(place) {
      if (!deps.fetch || !apiKey) return answer("off");
      // Counted before asking, so several at once can't go past the cap.
      if ((await repos.ratings.take(now().toISOString().slice(0, 10))) > dailyLimit) return answer("busy");
      const pinned = place.lat != null && place.lon != null && !(place.lat === 0 && place.lon === 0);
      // About a kilometre each way: a place of the same name across town isn't this one.
      const dLat = 0.01;
      const dLon = pinned ? Math.min(0.1, 0.01 / Math.max(0.1, Math.cos((place.lat! * Math.PI) / 180))) : 0;
      try {
        const res = await deps.fetch(SEARCH_URL, {
          method: "POST",
          headers: { "content-type": "application/json", "x-goog-api-key": apiKey, "x-goog-fieldmask": FIELD_MASK },
          body: JSON.stringify({
            textQuery: `${place.title}, ${place.cityName}`,
            languageCode: "en",
            pageSize: 1,
            ...(pinned
              ? { locationRestriction: { rectangle: { low: { latitude: place.lat! - dLat, longitude: place.lon! - dLon }, high: { latitude: place.lat! + dLat, longitude: place.lon! + dLon } } } }
              : {}),
          }),
          signal: AbortSignal.timeout(6000),
        });
        if (!res.ok) {
          log?.warn({ status: res.status }, "place ratings: Google refused the lookup");
          return answer("none");
        }
        const found = ((await res.json()) as { places?: GooglePlace[] }).places?.[0];
        const read = found ? readPlace(found) : null;
        return read && (read.rating !== null || read.summary) ? answer("ok", read) : answer("none");
      } catch (error) {
        log?.warn({ err: error instanceof Error ? error.name : "error" }, "place ratings: Google couldn't be reached");
        return answer("none");
      }
    },
  };
}
