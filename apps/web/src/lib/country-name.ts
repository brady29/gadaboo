let names: Intl.DisplayNames | null | undefined;

/** "Japan" for "JP", in the app's own language; the code itself when the browser can't say. */
export function countryName(iso: string): string {
  if (names === undefined) {
    try {
      names = new Intl.DisplayNames(["en-CA"], { type: "region" });
    } catch {
      names = null;
    }
  }
  try {
    return names?.of(iso) ?? iso;
  } catch {
    return iso;
  }
}
