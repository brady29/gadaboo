import type { LedgerView, MyPayDetails, PayDetailsView, ReceiptReading, StatementReading } from "@gadaboo/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createScriptedAdapter } from "../src/ai/scripted";
import { crew, send, TRIP } from "./crew-kit";
import { startHarness, startInstance, type Harness } from "./harness";
import { jpeg, pdf } from "./upload-kit";

const adapter = createScriptedAdapter();
let h: Harness;
let c: Awaited<ReturnType<typeof crew>>;
let picture: { name: string; filename: string; type: string; data: Buffer };
beforeAll(async () => {
  h = await startHarness({ modelAdapter: adapter, env: { AI_MEMBER_READS: "4" } });
  c = await crew(h, "Reading");
  picture = { name: "file", filename: "s.jpg", type: "image/jpeg", data: await jpeg() };
});
afterAll(async () => {
  await h?.close();
});

const count = async () => (await c.owner.api.get<LedgerView>(`/trips/${TRIP}/expenses`)).body.expenses.length;

describe("reading a statement", () => {
  const url = `/trips/${TRIP}/expenses/read-statement`;

  it("answers with rows to check, masks numbers and saves nothing", async () => {
    const before = await count();
    const settings = (await c.owner.api.get<LedgerView>(`/trips/${TRIP}/expenses`)).body;
    await c.owner.api.post(`/trips/${TRIP}/expenses`, { title: "Lunch", amount: 1850, currency: settings.currency, paidBy: c.owner.id, date: "2026-11-02", split: { mode: "equal", people: [c.owner.id] } });
    adapter.script("inbox", [
      {
        answer: {
          rows: [
            { merchant: "Lawson card 4512 3456 7890 1234", amount: 42.5, currency: null, date: "2026-11-03", direction: "out", category: "food" },
            { merchant: "Lunch place", amount: 18.5, currency: null, date: "2026-11-02", direction: "out", category: "food" },
            { merchant: "Ramen", amount: 1200, currency: "JPY", date: "not a date", direction: "out", category: "food" },
            { merchant: "Payment, thank you", amount: 500, currency: null, date: null, direction: "in", category: "other" },
          ],
        },
      },
    ]);
    const res = (await send(h, c.editor, url, [picture])) as { status: number; body: StatementReading; text: string };
    expect(res.status, res.text).toBe(200);
    expect(res.text).not.toMatch(/4512|7890/);
    expect(res.body.rows).toMatchObject([
      { amount: 4250, currency: settings.currency, date: "2026-11-03", already: false },
      { amount: 1850, already: true },
      { amount: 1200, currency: "JPY", date: null },
    ]);
    expect(res.body.skipped).toBe(1);
    expect(await count()).toBe(before + 1);
    // The picture isn't kept anywhere.
    expect(await h.db.query("MATCH (u:Upload) RETURN u.id AS id")).toEqual([]);
  });

  it("is for editors, and takes one picture", async () => {
    expect((await send(h, c.viewer, url, [picture])).status).toBe(403);
    expect((await send(h, c.outsider, url, [picture])).status).toBe(404);
    expect((await send(h, c.editor, url, [{ ...picture, data: pdf(1), filename: "a.pdf", type: "application/pdf" }])).status).toBe(415);
  });

  it("without the AI it says so", async () => {
    const plain = await startInstance(h);
    const res = await send({ ...h, app: plain.app }, c.editor, url, [picture]);
    expect(res.status).toBe(503);
    expect(res.body.error.message).toMatch(/type it in/);
    await plain.close();
  });
});

describe("reading a receipt", () => {
  const url = `/trips/${TRIP}/expenses/read-receipt`;

  it("answers with items, tax and tip, and counts as a read", async () => {
    adapter.script("inbox", [
      { answer: { merchant: "Izakaya", date: "2026-11-03", currency: "CAD", items: [{ name: "Gyoza", quantity: 2, lineTotal: 14 }, { name: "Beer", quantity: 1, lineTotal: 8 }], tax: 1.1, tip: 3.3, discount: null, total: 26.4 } },
    ]);
    const res = (await send(h, c.owner, url, [picture])) as { status: number; body: ReceiptReading; text: string };
    expect(res.status, res.text).toBe(200);
    expect(res.body).toEqual({ title: "Izakaya", date: "2026-11-03", currency: "CAD", lines: [{ label: "Gyoza × 2", cents: 1400 }, { label: "Beer", cents: 800 }], tax: 110, tip: 330, discount: 0, printedTotal: 2640 });
    expect((await send(h, c.viewer, url, [picture])).status).toBe(403);
  });

  it("stops at the day's reads, and a picture that can't be read says so", async () => {
    adapter.script("inbox", () => ({ finish: "refused" as const }));
    const refused = await send(h, c.owner, url, [picture]);
    expect(refused.status).toBe(502);
    expect(refused.body.error.message).toBe("The AI declined to read this picture.");
    const statuses: number[] = [];
    for (let i = 0; i < 5; i++) statuses.push((await send(h, c.owner, url, [picture])).status);
    expect(statuses).toContain(429);
  });
});

describe("payment details", () => {
  const url = `/trips/${TRIP}/pay-details`;

  it("keeps only tags and Interac emails", async () => {
    const saved = await c.owner.api.put<MyPayDetails>("/me/pay-details", { details: [{ kind: "interac", value: "Pay@Example.com" }, { kind: "paypal", value: "https://paypal.me/sampleowner" }] });
    expect(saved.body.details).toEqual([{ kind: "interac", value: "pay@example.com" }, { kind: "paypal", value: "sampleowner" }]);
    for (const value of ["https://paypal.me.evil.example/x", "4512345678901234", "javascript:alert(1)"]) {
      expect((await c.owner.api.put("/me/pay-details", { details: [{ kind: "paypal", value }] })).status, value).toBe(400);
    }
    expect((await c.demo.put("/me/pay-details", { details: [] })).status).toBe(403);
    expect((await c.demo.get("/me/pay-details")).body).toEqual({ details: [] });
  });

  it("shows them only to someone who owes them on settle-up", async () => {
    const view = (await c.owner.api.get<LedgerView>(`/trips/${TRIP}/expenses`)).body;
    await c.owner.api.post(`/trips/${TRIP}/expenses`, { title: "Dinner", amount: 100_000, currency: view.currency, paidBy: c.owner.id, date: "2026-11-04", split: { mode: "equal", people: [c.owner.id, c.viewer.id] } });
    const owes = (await c.viewer.api.get<PayDetailsView>(url)).body.people;
    expect(owes).toEqual([{ personId: c.owner.id, details: [{ kind: "interac", value: "pay@example.com" }, { kind: "paypal", value: "sampleowner" }] }]);
    for (const who of [c.editor, c.friend, c.owner]) expect((await who.api.get<PayDetailsView>(url)).body.people).toEqual([]);
    expect((await c.outsider.api.get(url)).status).toBe(404);
    expect((await c.demo.get<PayDetailsView>(url)).body.people).toEqual([]);
    // A debt an editor writes down, or edits themselves into, doesn't open them.
    const mine = await c.editor.api.post<{ id: string }>(`/trips/${TRIP}/expenses`, { title: "Made up", amount: 900_000, currency: view.currency, paidBy: c.owner.id, date: "2026-11-04", split: { mode: "equal", people: [c.editor.id] } });
    expect(mine.status).toBe(201);
    expect((await c.editor.api.get<LedgerView>(`/trips/${TRIP}/expenses`)).body.settleUp.some((t) => t.from === c.editor.id && t.to === c.owner.id)).toBe(true);
    expect((await c.editor.api.get<PayDetailsView>(url)).body.people).toEqual([]);
    const theirs = (await c.owner.api.post<{ id: string; version: number }>(`/trips/${TRIP}/expenses`, { title: "Taxi", amount: 900_000, currency: view.currency, paidBy: c.owner.id, date: "2026-11-04", split: { mode: "equal", people: [c.owner.id] } })).body;
    expect((await c.editor.api.patch(`/expenses/${theirs.id}`, { version: theirs.version, split: { mode: "equal", people: [c.editor.id] } })).status).toBe(200);
    expect((await c.editor.api.get<PayDetailsView>(url)).body.people).toEqual([]);
    // Nowhere else a trip-mate looks.
    for (const page of [`/trips/${TRIP}`, `/trips/${TRIP}/expenses`]) expect((await c.viewer.api.get(page)).text).not.toMatch(/pay@example\.com|sampleowner/);
  });
});
