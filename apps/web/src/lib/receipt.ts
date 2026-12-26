import type { ExpenseBody, ReceiptReading, StatementRow } from "@gadaboo/contracts";
import { convertMinor, decimalsOf, parseMoney, receiptTotal, splitReceipt, type ExpenseCategory, type Share } from "@gadaboo/rules";

/** The receipt and statement forms' logic, kept apart from the screens so it can be tested. Amounts are text until sent. */

export const minorText = (amount: number, currency: string) => (amount / 10 ** decimalsOf(currency)).toFixed(decimalsOf(currency));

/** An id the API uses to recognise a resend, so a row sent twice is saved once. */
export const newRef = () => `rc${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;

export interface ReceiptLineDraft {
  id: number;
  label: string;
  amount: string;
  people: string[];
}

export interface ReceiptDraft {
  title: string;
  currency: string;
  /** Ledger currency per unit, as typed; empty means the day's rate. */
  rate: string;
  date: string;
  paidBy: string;
  category: ExpenseCategory;
  lines: ReceiptLineDraft[];
  tax: string;
  tip: string;
  discount: string;
  /** What the receipt says it comes to, to compare with; not sent. */
  printed: number | null;
}

/** A receipt as read from a photo, over what the form already has. Who had what is always the person's to say. */
export function withReading(d: ReceiptDraft, r: ReceiptReading): ReceiptDraft {
  const currency = r.currency ?? d.currency;
  const text = (n: number) => (n ? minorText(n, currency) : "");
  return {
    ...d,
    title: r.title ?? d.title,
    date: r.date ?? d.date,
    currency,
    rate: currency === d.currency ? d.rate : "",
    lines: r.lines.length ? r.lines.map((l, i) => ({ id: i + 1, label: l.label, amount: text(l.cents), people: [] })) : d.lines,
    tax: text(r.tax),
    tip: text(r.tip),
    discount: text(r.discount),
    printed: r.printedTotal,
  };
}

export interface ReceiptCheck {
  body: ExpenseBody | null;
  /** What it adds up to in the receipt's own currency, once every amount is a number. */
  total: number | null;
  /** Each person's part, in the receipt's own currency. They always add up to `total`. */
  shares: Share[];
  problem: string | null;
}

/** Turns the form into an expense split by exact amounts, or says what is missing. */
export function checkReceipt(d: ReceiptDraft, ledgerCurrency: string, startingRate: number | null, clientRef: string): ReceiptCheck {
  const none = (problem: string, extra: Partial<ReceiptCheck> = {}): ReceiptCheck => ({ body: null, total: null, shares: [], problem, ...extra });
  const money = (text: string) => (text.trim() ? parseMoney(text, d.currency) : 0);
  const lines = d.lines.filter((l) => l.label.trim() || l.amount.trim());
  if (!lines.length) return none("Add at least one item with a price");
  const amounts = lines.map((l) => money(l.amount));
  const [tax, tip, discount] = [money(d.tax), money(d.tip), money(d.discount)];
  if (amounts.some((a) => a === null || a < 0) || [tax, tip, discount].some((a) => a === null || a < 0)) return none("One of the amounts isn't a number");
  if (amounts.some((a) => a === 0)) return none("Give each item a price");
  const receipt = { lines: lines.map((l, i) => ({ cents: amounts[i]!, people: l.people })), tax: tax!, tip: tip!, discount: discount! };
  const total = receiptTotal(receipt);
  let shares: Share[];
  try {
    shares = splitReceipt(receipt);
  } catch (e) {
    return none(e instanceof Error ? e.message : "Check the items", { total });
  }
  if (!d.title.trim()) return none("Say where it was from", { total, shares });
  if (!d.paidBy) return none("Pick who paid", { total, shares });
  if (!d.date) return none("Pick the date", { total, shares });
  const typed = d.rate.trim() ? Number(d.rate.replace(/,/g, "")) : null;
  if (typed !== null && !(typed > 0)) return none("The rate should be a positive number", { total, shares });
  const rate = d.currency === ledgerCurrency ? 1 : (typed ?? startingRate);
  if (!rate) return none(`Enter the rate from ${d.currency} to ${ledgerCurrency}`, { total, shares });
  if (convertMinor(total, d.currency, ledgerCurrency, rate) <= 0) return none("That amount is too small to record", { total, shares });
  return {
    body: {
      title: d.title.trim(),
      amount: total,
      currency: d.currency,
      ...(d.currency !== ledgerCurrency ? { rate } : {}),
      paidBy: d.paidBy,
      date: d.date,
      category: d.category,
      split: { mode: "exact", amounts: shares.filter((s) => s.cents > 0).map((s) => ({ personId: s.personId, amount: s.cents })) },
      clientRef,
    },
    total,
    shares,
    problem: null,
  };
}

/** One line of a statement while it is being checked. */
export interface RowDraft {
  ref: string;
  picked: boolean;
  title: string;
  amount: string;
  currency: string;
  date: string;
  category: ExpenseCategory;
  already: boolean;
}

/** Rows to check: all ticked but the ones already on the trip. A row with no date gets none, so it has to be given one. */
export const rowDrafts = (rows: readonly StatementRow[]): RowDraft[] =>
  rows.map((r) => ({
    ref: newRef(),
    picked: !r.already,
    title: r.title,
    amount: minorText(r.amount, r.currency),
    currency: r.currency,
    date: r.date ?? "",
    category: r.category,
    already: r.already,
  }));

/** A ticked row as an expense, split equally between `people`, or what is wrong with it. */
export function checkRow(r: RowDraft, at: { paidBy: string; people: string[]; ledgerCurrency: string; rate: number | null }): { body: ExpenseBody; problem: null } | { body: null; problem: string } {
  const no = (problem: string) => ({ body: null, problem });
  if (!r.title.trim()) return no("Give it a short title");
  const amount = parseMoney(r.amount, r.currency);
  if (!amount || amount < 0) return no("Enter the amount");
  if (!r.date) return no("Pick the date");
  if (!at.people.length) return no("Pick who it was for");
  if (r.currency !== at.ledgerCurrency && !at.rate) return no(`I don't have a rate from ${r.currency} to ${at.ledgerCurrency}. Add this one by hand.`);
  return {
    body: {
      title: r.title.trim(),
      amount,
      currency: r.currency,
      ...(r.currency !== at.ledgerCurrency ? { rate: at.rate! } : {}),
      paidBy: at.paidBy,
      date: r.date,
      category: r.category,
      split: { mode: "equal", people: at.people },
      clientRef: r.ref,
    },
    problem: null,
  };
}
