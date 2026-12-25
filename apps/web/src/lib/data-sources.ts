import type { DataSourceView, SourceReleaseView } from "@gadaboo/contracts";
import { longDate } from "@gadaboo/rules";

/** Words for the Data page's sources: what each one gives the catalogue, and how current it is. */

const GIVES: Record<string, string> = {
  overture: "Names, map pins, addresses, websites and phone numbers",
  foursquare: "A second list of places, to check the first against",
  osm: "Opening hours, and places the big lists miss",
  wikidata: "How well known a sight is, and its local name",
  wikivoyage: "Places that travellers wrote up in city guides",
  insideairbnb: "What a night costs, by area",
  osm_lodging: "Hotels, hostels and guest houses",
  picks: "A starting list for each city, written by AI and labelled so",
  boc_fx: "Exchange rates, for stay prices and shared expenses",
};
export const givesOf = (id: string): string | null => GIVES[id] ?? null;

/** "2026-11-18.0", "enwikivoyage-2026-11-20" or a timestamp, as "Nov 18, 2026"; null when there is no date in it. */
export function dateIn(text: string | null | undefined): string | null {
  const iso = /\d{4}-\d{2}-\d{2}/.exec(text ?? "")?.[0];
  return iso && !Number.isNaN(Date.parse(iso)) ? longDate(iso) : null;
}

/** "3 days ago", from an ISO timestamp. */
export function ago(iso: string | null, now = Date.now()): string {
  if (!iso) return "never";
  const days = Math.floor((now - Date.parse(iso)) / 86_400_000);
  if (!Number.isFinite(days)) return "unknown";
  if (days <= 0) return "today";
  return days === 1 ? "yesterday" : `${days} days ago`;
}

export interface SourceStatus {
  /** newer: the publisher has a release we don't. unchecked: nobody asks this publisher, so we don't know. */
  state: "newer" | "current" | "live" | "failed" | "unchecked";
  /** Empty for a source nobody asks: its row says when it was fetched, and nothing about newer data. */
  text: string;
}

/** The bank skips weekends and holidays; rates older than this mean something is wrong. */
const OLD_RATES_MS = 7 * 86_400_000;

/** How current a source is. `releases` is null when the API couldn't say what the publishers have. */
export function sourceStatus(source: Pick<DataSourceView, "id" | "version">, releases: SourceReleaseView[] | null, now = Date.now()): SourceStatus {
  const release = releases?.find((r) => r.source === source.id);
  if (!release) return { state: "unchecked", text: "" };
  const latest = dateIn(release.latest) ?? release.latest;
  if (release.kind === "live") {
    if (release.ok && latest && now - Date.parse(release.latest!) > OLD_RATES_MS) return { state: "failed", text: `Expenses are on old rates, of ${latest}` };
    return release.ok && latest ? { state: "live", text: `Expenses use the rates of ${latest}` } : { state: "failed", text: "Today's rates couldn't be read" };
  }
  // A newer release stays newer even when today's check failed.
  if (release.latest && source.version && release.latest.localeCompare(source.version, "en", { numeric: true }) > 0) {
    return { state: "newer", text: `Newer release out: ${latest}` };
  }
  if (!release.ok || !release.latest) return { state: "failed", text: "Couldn't check for a newer release" };
  if (!source.version) return { state: "unchecked", text: `Newest release: ${latest}` };
  return { state: "current", text: "Newest release" };
}

/** The page's one line on the sources. It speaks only for the publishers that were asked. */
export function sourcesLine(sources: Pick<DataSourceView, "id" | "name" | "version">[], releases: SourceReleaseView[] | null): SourceStatus {
  const all = sources.map((s) => ({ name: s.name, release: releases?.find((r) => r.source === s.id), ...sourceStatus(s, releases) }));
  const newer = all.filter((s) => s.state === "newer");
  if (newer.length) {
    const one = newer[0]!;
    return {
      state: "newer",
      text: newer.length === 1 ? `${one.name} has a newer release: ${dateIn(one.release!.latest) ?? one.release!.latest}` : `${newer.map((s) => s.name).join(" and ")} have newer releases`,
    };
  }
  const current = all.filter((s) => s.state === "current");
  if (releases === null || all.some((s) => s.state === "failed" && s.release?.kind === "release")) return { state: "failed", text: "Couldn't check the publishers for newer releases just now" };
  if (current.length) return { state: "current", text: `${current.map((s) => s.name).join(" and ")}: newest release loaded` };
  return { state: "unchecked", text: "Newer releases aren't being checked for" };
}
