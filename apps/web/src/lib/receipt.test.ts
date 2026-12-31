import { describe, expect, it } from "vitest";
import { checkReceipt, checkRow, rowDrafts, withReading, type ReceiptDraft } from "./receipt";

const draft = (over: Partial<ReceiptDraft> = {}): ReceiptDraft => ({
  title: "Dinner",
  currency: "CAD",
  rate: "",
  date: "2027-10-02",
  paidBy: "a",
  category: "food",
  lines: [
    { id: 1, label: "Noodles", amount: "10.00", people: ["a"] },
    { id: 2, label: "Dumplings", amount: "10.00", people: ["a", "b", "c"] },
  ],
  tax: "1.00",
  tip: "2.00",
  discount: "",
  printed: null,
  ...over,
});

describe("a receipt split by item", () => {
  it("sends exact amounts that add up to the total", () => {
    const { body, total } = checkReceipt(draft(), "CAD", null, "ref12345");
    expect(total).toBe(2300);
    expect(body?.split.mode).toBe("exact");
    const amounts = body?.split.mode === "exact" ? body.split.amounts : [];
    expect(amounts.reduce((s, a) => s + a.amount, 0)).toBe(2300);
    expect(amounts.map((a) => a.personId)).toEqual(["a", "b", "c"]);
  });

  it.each([
    [{ lines: [] }, "Add at least one item with a price"],
    [{ lines: [{ id: 1, label: "Tea", amount: "3", people: [] }] }, "Choose who had each item"],
    [{ lines: [{ id: 1, label: "Tea", amount: "three", people: ["a"] }] }, "One of the amounts isn't a number"],
    [{ lines: [{ id: 1, label: "Tea", amount: "", people: ["a"] }] }, "Give each item a price"],
    [{ discount: "99" }, "The discount is more than the bill"],
    [{ title: " " }, "Say where it was from"],
    [{ currency: "JPY", tax: "", tip: "", lines: [{ id: 1, label: "Tea", amount: "300", people: ["a"] }] }, "Enter the rate from JPY to CAD"],
  ])("says what is missing: %j", (over, problem) => {
    expect(checkReceipt(draft(over), "CAD", null, "ref12345")).toMatchObject({ body: null, problem });
  });

  it("fills the form from a reading and leaves who had what open", () => {
    const read = withReading(draft({ rate: "1.4" }), {
      title: "Ichiran",
      date: null,
      currency: "JPY",
      lines: [{ label: "Ramen", cents: 980 }],
      tax: 0,
      tip: 0,
      discount: 0,
      printedTotal: 980,
    });
    expect(read).toMatchObject({ title: "Ichiran", date: "2027-10-02", currency: "JPY", rate: "", tax: "", printed: 980 });
    expect(read.lines).toEqual([{ id: 1, label: "Ramen", amount: "980", people: [] }]);
  });
});

describe("rows from a statement", () => {
  const row = { title: "Metro", amount: 450, currency: "CAD", date: "2027-10-02", category: "transport" as const, already: false };
  const at = { paidBy: "a", people: ["a", "b"], ledgerCurrency: "CAD", rate: null };

  it("ticks everything but what is already there, and gives each row its own reference", () => {
    const rows = rowDrafts([row, { ...row, already: true, date: null }]);
    expect(rows.map((r) => [r.picked, r.date])).toEqual([[true, "2027-10-02"], [false, ""]]);
    expect(new Set(rows.map((r) => r.ref)).size).toBe(2);
    expect(rows[0]!.ref).toMatch(/^[A-Za-z0-9_-]{8,64}$/);
  });

  it("asks for a date, people and a rate before a row can be added", () => {
    const [r] = rowDrafts([row]);
    expect(checkRow(r!, at).body).toMatchObject({ amount: 450, split: { mode: "equal", people: ["a", "b"] }, clientRef: r!.ref });
    expect(checkRow({ ...r!, date: "" }, at).problem).toBe("Pick the date");
    expect(checkRow(r!, { ...at, people: [] }).problem).toBe("Pick who it was for");
    expect(checkRow({ ...r!, currency: "JPY" }, at).problem).toContain("I don't have a rate");
  });
});
