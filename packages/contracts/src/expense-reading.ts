import type { ExpenseCategory, PayDetail } from "@gadaboo/rules";
import { PAY_KINDS, readPayDetail } from "@gadaboo/rules";
import { z } from "zod";
import { MB, type UploadRuleView } from "./uploads";

/** One picture of a statement or a receipt. It is read and dropped: nothing keeps it. */
export const EXPENSE_IMAGE: UploadRuleView = { accept: ["jpeg", "png", "webp", "heic"], maxFiles: 1, maxBytes: 10 * MB };

export const MAX_STATEMENT_ROWS = 40;

/** A line read from a bank or card screenshot, for the person to check. Nothing is saved until they add it. */
export interface StatementRow {
  title: string;
  /** Minor units of `currency`. */
  amount: number;
  currency: string;
  /** YYYY-MM-DD, or null when the picture doesn't say. */
  date: string | null;
  category: ExpenseCategory;
  /** Already on the trip's expenses: the same day, currency and amount. */
  already: boolean;
}

export interface StatementReading {
  rows: StatementRow[];
  /** Lines left out: payments in, refunds, and ones that couldn't be read. */
  skipped: number;
}

export interface ReceiptReading {
  title: string | null;
  date: string | null;
  currency: string | null;
  lines: { label: string; cents: number }[];
  tax: number;
  tip: number;
  discount: number;
  /** The total printed on it, to compare with what was read. */
  printedTotal: number | null;
}

export const payDetailsBody = z.object({
  details: z
    .array(
      z.object({ kind: z.enum(PAY_KINDS), value: z.string().max(200) }).transform((d, ctx): PayDetail => {
        const read = readPayDetail(d.kind, d.value);
        if (read.problem !== null) {
          ctx.addIssue({ code: "custom", message: read.problem });
          return z.NEVER;
        }
        return { kind: d.kind, value: read.value };
      }),
    )
    .max(PAY_KINDS.length)
    .refine((list) => new Set(list.map((d) => d.kind)).size === list.length, { message: "One of each is enough" }),
});
export type PayDetailsBody = z.input<typeof payDetailsBody>;

export interface MyPayDetails {
  details: PayDetail[];
}

/** GET /trips/:id/pay-details: how to pay the people the caller owes on this trip's settle-up, and nobody else. */
export interface PayDetailsView {
  people: { personId: string; details: PayDetail[] }[];
}
