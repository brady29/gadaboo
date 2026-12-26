import { CURRENCIES } from "./ledger";

/**
 * Showing estimates in the viewer's own currency. What is stored stays in Canadian dollars; these amounts are
 * converted on the way to the screen and always marked approximate.
 */

const EURO = "AT BE BG CY DE EE ES FI FR GR HR IE IT LT LU LV MT NL PT SI SK".split(" ");
const BY_REGION: Record<string, string> = {
  CA: "CAD", US: "USD", GB: "GBP", AU: "AUD", NZ: "NZD", JP: "JPY", KR: "KRW", CN: "CNY", HK: "HKD", TW: "TWD", SG: "SGD", MY: "MYR", TH: "THB", ID: "IDR",
  PH: "PHP", VN: "VND", IN: "INR", CH: "CHF", LI: "CHF", SE: "SEK", NO: "NOK", DK: "DKK", PL: "PLN", CZ: "CZK", HU: "HUF", IS: "ISK", TR: "TRY", IL: "ILS",
  AE: "AED", ZA: "ZAR", KE: "KES", EG: "EGP", MA: "MAD", MX: "MXN", BR: "BRL", CL: "CLP", CO: "COP", PE: "PEN",
  ...Object.fromEntries(EURO.map((r) => [r, "EUR"])),
};

/** The currencies an estimate can be shown in: those there is always at least a rough rate for. */
export const DISPLAY_CURRENCIES: readonly string[] = Object.keys(CURRENCIES).filter((c) => CURRENCIES[c]!.cad);

/** The currency for a browser language like "en-GB"; CAD when it names no region we have a rate for. */
export function currencyForLocale(locale: string | null | undefined): string {
  const region = /[-_]([A-Za-z]{2})(?:[-_]|$)/.exec(locale ?? "")?.[1]?.toUpperCase();
  return (region && BY_REGION[region]) || "CAD";
}

/** IANA time zones in Canada, the ones browsers report. */
const CANADIAN_ZONES = new Set(
  "St_Johns Halifax Glace_Bay Moncton Goose_Bay Blanc-Sablon Toronto Montreal Nipigon Thunder_Bay Iqaluit Pangnirtung Atikokan Winnipeg Rainy_River Resolute Rankin_Inlet Regina Swift_Current Edmonton Cambridge_Bay Yellowknife Inuvik Creston Dawson_Creek Fort_Nelson Whitehorse Dawson Vancouver"
    .split(" ")
    .map((z) => `America/${z}`),
);

/**
 * The currency to start someone on, from their browser's language and time zone. Plenty of browsers in Canada are set to
 * American English, so "en-US" on a Canadian clock is CAD.
 */
export function currencyForDevice(locale: string | null | undefined, timeZone: string | null | undefined): string {
  const guess = currencyForLocale(locale);
  return guess === "USD" && timeZone && CANADIAN_ZONES.has(timeZone) ? "CAD" : guess;
}

/** Rounded to about three figures, as an estimate should be: 1,234 becomes 1,230 and 45,678 becomes 45,700. */
export function roughly(amount: number): number {
  const n = Math.abs(amount);
  if (n < 100) return Math.round(amount);
  const step = 10 ** (Math.floor(Math.log10(n)) - 2);
  return Math.round(amount / step) * step;
}

/** A CAD amount in `currency` ("≈ £1,230"), or null when it should be shown as it is: in CAD, or without a rate. */
export function approxFromCad(cad: number, currency: string, cadPer: Record<string, number> | null | undefined): string | null {
  const rate = cadPer?.[currency];
  if (currency === "CAD" || !rate) return null;
  const value = roughly(cad / rate);
  return `≈ ${new Intl.NumberFormat("en-CA", { style: "currency", currency, maximumFractionDigits: 0, minimumFractionDigits: 0 }).format(value)}`;
}
