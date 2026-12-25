"use client";

import { CURRENCIES, currencyForDevice, roughly } from "@gadaboo/rules";
import { useAuth } from "./auth";
import { useFxRates } from "./expenses";

const inCad = (n: number) => n.toLocaleString("en-CA", { style: "currency", currency: "CAD", maximumFractionDigits: 0 });
/** To the nearest $50 from $1,000 up, the nearest $10 below. */
const roughInCad = (n: number) => inCad(n >= 1000 ? Math.round(n / 50) * 50 : Math.round(n / 10) * 10);

/**
 * How amounts are shown to this person. Everything is held in Canadian dollars. Estimates come out in their own
 * currency; a price that is real (a booking, a fare, something typed in) stays in CAD, and says so when the
 * estimates around it are in another currency.
 */
export interface Money {
  /** The currency estimates come out in. */
  currency: string;
  /** Converted from Canadian dollars, so every estimate is approximate. */
  converted: boolean;
  /** An estimate held in CAD. */
  cad(n: number): string;
  /** The same, rounded the way an estimate is. */
  roughCad(n: number): string;
  /** A real price in CAD: "$120", or "CA$120" beside estimates in another currency. */
  real(n: number | null | undefined, none?: string): string;
  /** The same with its cents, for a price as someone typed it. */
  typed(n: number): string;
}

const real = (show: (n: number) => string) => (n: number | null | undefined, none = "price not set") => (n == null ? none : show(n));
const typed = (n: number) => n.toLocaleString("en-CA", { style: "currency", currency: "CAD", minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 });
const plain: Money = { currency: "CAD", converted: false, cad: inCad, roughCad: roughInCad, real: real(inCad), typed };

/** Estimates in `currency`, at `cadPer` (Canadian dollars per unit). Without a rate they stay in CAD. */
export function moneyIn(currency: string, cadPer: Record<string, number> | null | undefined): Money {
  const rate = cadPer?.[currency];
  if (currency === "CAD" || !rate) return plain;
  const show = (n: number) => roughly(n / rate).toLocaleString("en-CA", { style: "currency", currency, minimumFractionDigits: 0, maximumFractionDigits: 0 });
  return { currency, converted: true, cad: show, roughCad: show, real: real((n) => `CA${inCad(n)}`), typed: (n) => `CA${typed(n)}` };
}

/** The currency this device suggests, for someone who hasn't picked one. */
export function deviceCurrency(): string {
  if (typeof navigator === "undefined") return "CAD";
  let zone: string | null = null;
  try {
    zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    // An old browser: the language alone decides.
  }
  return currencyForDevice(navigator.language, zone);
}

/** The currency picked on the account page, else the device's, once the day's rates are in. */
export function useMoney(): Money {
  const { me } = useAuth();
  const currency = me ? (me.displayCurrency ?? deviceCurrency()) : "CAD";
  const fx = useFxRates(currency !== "CAD").data;
  return moneyIn(currency, fx?.cadPer);
}

/** The line that goes under converted amounts. */
export const moneyNote = (money: Money): string | null =>
  money.converted
    ? `Estimates are in ${CURRENCIES[money.currency]?.name ?? money.currency} (${money.currency}), converted from Canadian dollars at the latest rate, so they're approximate. Bookings, fares and what you type stay in Canadian dollars.`
    : null;
