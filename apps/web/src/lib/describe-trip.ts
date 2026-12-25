import { fold, type AirportBook, type HomePlace } from "./home-airports";
import { MAX_PLACES, MAX_TRAVELLERS, type SignupDraft } from "./signup-draft";

/*
 * "Describe your trip" on the homepage. Where Gadaboo can read it (guests and POST /seed are on), the words go to
 * /start, which reads them at once. Everywhere else the browser picks out the places and the group size itself and
 * opens the questions with them filled in, so the box always leads somewhere.
 */

const KEY = "gadaboo.describe";

export function saveDescription(text: string) {
  try {
    window.sessionStorage.setItem(KEY, text.slice(0, 4000));
  } catch {
    /* blocked storage: /start opens empty */
  }
}

/** The words waiting for /start, left where they are. */
export function peekDescription(): string | null {
  try {
    return window.sessionStorage.getItem(KEY)?.trim() || null;
  } catch {
    return null;
  }
}

/** The words waiting for /start; taken once. */
export function takeDescription(): string | null {
  const text = peekDescription();
  try {
    window.sessionStorage.removeItem(KEY);
  } catch {
    /* blocked storage: there was nothing to take */
  }
  return text;
}

/** Cities that are also everyday words: only a capital letter makes them a place. */
const WORDS = new Set(["nice", "split", "bath", "male", "orange", "cork", "mobile", "reading", "phoenix", "victoria", "georgia", "turkey", "chad", "jordan"]);
const NUMBER: Record<string, number> = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };

/** The cities and countries named in some text, in the order they come up. */
export function placesIn(book: AirportBook, text: string): HomePlace[] {
  // fold() can change a string's length, so words are matched one by one, with their first letter as typed.
  const words = [...text.matchAll(/[\p{L}\p{M}'’-]+/gu)].map((m) => ({ word: fold(m[0]), capital: /^\p{Lu}/u.test(m[0]) }));
  const names = new Map<string, HomePlace>();
  for (const c of book.cities) {
    const country = fold(c.countryName);
    const had = names.get(country);
    names.set(country, { kind: "country", country: { iso: c.countryIso, name: c.countryName, cities: had?.kind === "country" ? had.country.cities + 1 : 1 } });
  }
  for (const { code, name, lat, lon, countryIso, countryName } of book.cities) {
    const key = fold(name);
    const place: HomePlace = { kind: "city", city: { code, name, lat, lon, countryIso, countryName } };
    // "New York" finds New York City.
    for (const k of [key, key.replace(/ city$/, "")]) if (!names.has(k)) names.set(k, place);
  }
  const out: HomePlace[] = [];
  for (let i = 0; i < words.length && out.length < MAX_PLACES; ) {
    let took = 0;
    for (let n = Math.min(4, words.length - i); n > 0 && !took; n--) {
      const run = words.slice(i, i + n);
      const place = names.get(run.map((w) => w.word).join(" "));
      if (!place || (n === 1 && WORDS.has(run[0]!.word) && !run[0]!.capital)) continue;
      if (!out.includes(place)) out.push(place);
      took = n;
    }
    i += took || 1;
  }
  return out;
}

/** "for 6 people", "eight of us", "5 friends". */
export function travellersIn(text: string): number | null {
  const m = /\b(\d{1,2}|two|three|four|five|six|seven|eight|nine|ten)\s+(?:people|friends|travell?ers|adults|persons|of us)\b/i.exec(text);
  if (!m) return null;
  const n = NUMBER[m[1]!.toLowerCase()] ?? Number(m[1]);
  return n >= 1 && n <= MAX_TRAVELLERS ? n : null;
}

/** The draft with what the words say; what they don't mention stays. */
export function draftFromWords(was: SignupDraft, book: AirportBook, text: string): SignupDraft {
  const places = placesIn(book, text);
  return { ...was, places: places.length ? places : was.places, travellers: travellersIn(text) ?? was.travellers };
}
