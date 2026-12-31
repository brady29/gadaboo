import { describe, expect, it } from "vitest";
import { checkReceipt, checkStatement } from "../src/services/expense-reader";

const ctx = { today: "2027-03-03", currency: "CAD" };
const row = (date: string | null) => ({ merchant: "Cafe", amount: 5, currency: null, date, direction: "out" as const, category: "food" as const });

describe("dates read from a picture", () => {
  it("keeps a date up to tomorrow, and leaves a later or made-up one for the person to fill in", () => {
    const { rows } = checkStatement({ rows: ["2026-12-30", "2027-03-04", "2027-03-05", "2027-11-02", "soon", null].map(row) }, ctx);
    expect(rows.map((r) => r.date)).toEqual(["2026-12-30", "2027-03-04", null, null, null, null]);
    const receipt = { merchant: "Cafe", date: "2027-11-02", currency: "CAD", items: [], tax: null, tip: null, discount: null, total: null };
    expect(checkReceipt(receipt, ctx).date).toBeNull();
  });
});
