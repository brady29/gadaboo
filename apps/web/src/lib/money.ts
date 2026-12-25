"use client";

import { CURRENCIES, roughly } from "@gadaboo/rules";
import { useAuth } from "./auth";
import { useFxRates } from "./expenses";

const inCad = (n: number) => n.toLocaleString("en-CA", { style: "currency", currency: "CAD", maximumFractionDigits: 0 });
/** To the nearest $50 from $1,000 up, the nearest $10 below. */
const roughInCad = (n: number) => inCad(n >= 1000 ? Math.round(n / 50) * 50 : Math.round(n / 10) * 10);

export interface Money {
  /** The currency the amounts below come out in. */
  currency: string;
  /** Converted from Canadian dollars, so every amount is approximate. */
  converted: boolean;
  /** An amount held in CAD, to show. */
  cad(n: number): string;
  /** The same, rounded the way an estimate is. */
  roughCad(n: number): string;
}

const plain: Money = { currency: "CAD", converted: false, cad: inCad, roughCad: roughInCad };

/** Estimates in `currency`, at `cadPer` (Canadian dollars per unit). Without a rate they stay in CAD. */
export function moneyIn(currency: string, cadPer: Record<string, number> | null | undefined): Money {
  const rate = cadPer?.[currency];
  if (currency === "CAD" || !rate) return plain;
  const show = (n: number) => roughly(n / rate).toLocaleString("en-CA", { style: "currency", currency, minimumFractionDigits: 0, maximumFractionDigits: 0 });
  return { currency, converted: true, cad: show, roughCad: show };
}

/**
 * How the budget panel shows amounts to this person: in the currency they chose on their account page, else CAD.
 * What is stored, sent and typed stays in CAD. Only the budget panel uses it so far, so it is never picked from the
 * browser's region: amounts elsewhere are still in CAD, and someone who didn't ask would see two currencies.
 */
export function useMoney(): Money {
  const currency = useAuth().me?.displayCurrency ?? "CAD";
  const fx = useFxRates(currency !== "CAD").data;
  return moneyIn(currency, fx?.cadPer);
}

/** The line that goes under converted amounts. */
export const moneyNote = (money: Money): string | null =>
  money.converted
    ? `This panel is in ${CURRENCIES[money.currency]?.name ?? money.currency} (${money.currency}), converted from Canadian dollars at the latest rate, so it's approximate. Amounts elsewhere are in Canadian dollars.`
    : null;
