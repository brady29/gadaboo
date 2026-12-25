/**
 * Overture Maps' newest release, from the public list of its bucket (no key): the folder the data pipeline reads the
 * places from, so a release named here can be loaded. The list is a few hundred bytes; no data is downloaded.
 */
export const OVERTURE_RELEASES_URL = "https://overturemaps-us-west-2.s3.amazonaws.com/?list-type=2&prefix=release/&delimiter=/";

/** The newest release in the bucket's XML list, e.g. "2026-12-16.0"; null when it names none. */
export function newestOverture(xml: string): string | null {
  const releases = [...xml.matchAll(/<Prefix>release\/(\d{4}-\d{2}-\d{2}\.\d+)\/<\/Prefix>/g)].map((m) => m[1]!);
  return releases.sort((a, b) => a.localeCompare(b, "en", { numeric: true })).at(-1) ?? null;
}

export async function fetchOverture(fetchImpl: typeof fetch): Promise<string> {
  const res = await fetchImpl(OVERTURE_RELEASES_URL, { signal: AbortSignal.timeout(6000) });
  if (!res.ok) throw new Error(`Overture's release list answered ${res.status}`);
  const newest = newestOverture(await res.text());
  if (!newest) throw new Error("Overture's release list names no release");
  return newest;
}
