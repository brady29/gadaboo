import type { Share } from "./ledger";

/**
 * Splitting one receipt by item: each line belongs to one or more people, and what isn't an item (tax, tip, service,
 * a discount) is spread in proportion to what each person had. Whole cents throughout, and the shares always add up to
 * the total exactly.
 */

export interface ReceiptLine {
  /** Minor units of the receipt's currency. */
  cents: number;
  /** Who had it; shared equally when there are several. */
  people: readonly string[];
}

export interface Receipt {
  lines: readonly ReceiptLine[];
  tax?: number;
  tip?: number;
  /** Taken off the bill. */
  discount?: number;
}

export function receiptTotal(r: Receipt): number {
  return r.lines.reduce((s, l) => s + l.cents, 0) + (r.tax ?? 0) + (r.tip ?? 0) - (r.discount ?? 0);
}

const gcd = (a: bigint, b: bigint): bigint => (b === 0n ? a : gcd(b, a % b));

/** Each person's share of the whole receipt. Throws, in words for the form, when it can't be split yet. */
export function splitReceipt(r: Receipt): Share[] {
  const lines = r.lines.filter((l) => l.cents > 0);
  if (!lines.length) throw new Error("Add at least one item with a price");
  if (lines.some((l) => new Set(l.people).size === 0)) throw new Error("Choose who had each item");
  const total = receiptTotal(r);
  if (![...lines.map((l) => l.cents), r.tax ?? 0, r.tip ?? 0, r.discount ?? 0].every((n) => Number.isSafeInteger(n) && n >= 0)) throw new Error("Amounts have to be whole cents");
  if (total <= 0) throw new Error("The discount is more than the bill");

  // Exact fractions, as whole numbers over one common denominator, so thirds of a dish lose nothing.
  const sizes = lines.map((l) => BigInt(new Set(l.people).size));
  const common = sizes.reduce((a, b) => (a / gcd(a, b)) * b, 1n);
  const weight = new Map<string, bigint>();
  lines.forEach((l, i) => {
    for (const p of new Set(l.people)) weight.set(p, (weight.get(p) ?? 0n) + (BigInt(l.cents) * common) / sizes[i]!);
  });
  const sum = [...weight.values()].reduce((a, b) => a + b, 0n);
  const parts = [...weight].map(([personId, w], i) => ({ personId, i, floor: (BigInt(total) * w) / sum, rest: (BigInt(total) * w) % sum }));
  let left = total - Number(parts.reduce((s, p) => s + p.floor, 0n));
  // Leftover cents go to the largest remainders; ties keep the order people first appear in.
  const extra = new Set<number>();
  for (const p of [...parts].sort((a, b) => (a.rest === b.rest ? a.i - b.i : a.rest > b.rest ? -1 : 1))) {
    if (left <= 0) break;
    extra.add(p.i);
    left--;
  }
  return parts.map((p) => ({ personId: p.personId, cents: Number(p.floor) + (extra.has(p.i) ? 1 : 0) }));
}

/**
 * Takes card, account and reference numbers out of a line read from a statement: long runs of digits, the last digits
 * shown after a mask, and "card ending 1234".
 */
export function withoutCardNumbers(text: string): string {
  return text
    .replace(/[*xX•·#]{2,}[\s-]*\d{2,}/g, " ")
    .replace(/(?:^|(?<=\s))[*xX•·#]\s?\d{3,}/g, " ")
    .replace(/\b(?:card|visa|mastercard|amex|account|acct|a\/c)?\s*(?:number|no\.?|ending(?:\s+in)?)\s*[#:]?\s*\d{3,}/gi, " ")
    .replace(/\b(?:card|account|acct|a\/c|visa|mastercard|amex|debit|iban|transfer(?:\s+(?:to|from))?)\s*[#:]?\s*\d{3,}/gi, (m) => (/^transfer/i.test(m) ? "Transfer" : " "))
    // Seven digits or more, however they are spaced or punctuated.
    .replace(/\d(?:[\s\p{P}]?\d){6,}/gu, " ")
    .replace(/[*•]{2,}/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
