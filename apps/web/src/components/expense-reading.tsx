"use client";

import { acceptAttribute, endpoints, EXPENSE_IMAGE, type AnswerOf, type LedgerView } from "@gadaboo/contracts";
import { CURRENCIES, EXPENSE_CATEGORIES, EXPENSE_CATEGORY_LABEL, formatMoney, type ExpenseCategory } from "@gadaboo/rules";
import { useMutation } from "@tanstack/react-query";
import { useRef, useState, type ReactNode } from "react";
import { callUpload } from "@/lib/call";
import { startingRate, useFxRates, type useLedgerWrite } from "@/lib/expenses";
import { useDialogFocus } from "@/lib/focus";
import { resizeImage } from "@/lib/image-resize";
import { localToday } from "@/lib/local-date";
import { checkReceipt, checkRow, newRef, rowDrafts, withReading, type ReceiptDraft, type RowDraft } from "@/lib/receipt";
import { errorText } from "@/lib/trip-kit";
import { useSwipeToClose } from "./motion";
import { useToast } from "./toast";
import { Button, ErrorNote, Input, Label, Select, Spinner } from "./ui";

type Write = ReturnType<typeof useLedgerWrite>;

/** Sends one picture to be read. Nothing is saved, and the picture isn't kept. */
function useReading<E extends typeof endpoints.expenses.readStatement | typeof endpoints.expenses.readReceipt>(tripId: string, endpoint: E) {
  return useMutation({
    mutationFn: async (file: File): Promise<AnswerOf<E>> => {
      const form = new FormData();
      form.set("file", await resizeImage(file));
      return callUpload<typeof endpoints.expenses.readStatement | typeof endpoints.expenses.readReceipt>(endpoint, { params: { id: tripId }, body: form });
    },
  });
}

function PicturePicker({ id, label, busy, onPick }: { id: string; label: string; busy: boolean; onPick: (file: File) => void }) {
  return (
    <div>
      <Label htmlFor={id}>{label}</Label>
      <input
        id={id}
        type="file"
        accept={acceptAttribute(EXPENSE_IMAGE.accept)}
        disabled={busy}
        className="block w-full text-sm text-ink-soft file:mr-3 file:h-10 file:rounded-lg file:border file:border-solid file:border-line file:bg-card file:px-3.5 file:text-sm file:font-semibold file:text-ink"
        onChange={(e) => {
          const file = e.target.files?.[0];
          // Cleared, so the same picture can be tried again.
          e.target.value = "";
          if (file) onPick(file);
        }}
      />
    </div>
  );
}

function Drawer({ title, kicker, testId, onClose, children, footer }: { title: string; kicker: string; testId: string; onClose: () => void; children: ReactNode; footer: ReactNode }) {
  const panel = useRef<HTMLDivElement>(null);
  useDialogFocus(panel, onClose);
  useSwipeToClose(panel, onClose);
  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label={title}>
      <button className="stage-backdrop absolute inset-0 bg-board/40" aria-label="Close" onClick={onClose} type="button" />
      <div ref={panel} tabIndex={-1} className="stage-drawer relative flex h-full w-full max-w-xl flex-col bg-paper shadow-2xl focus:outline-none" data-testid={testId}>
        <div className="bg-board px-4 py-4">
          <div className="text-xs text-amber-soft/70">{kicker}</div>
          <h2 className="mt-1 text-xl font-semibold text-amber">{title}</h2>
        </div>
        <div className="flex-1 space-y-4 overflow-y-auto p-4">{children}</div>
        <div className="flex flex-wrap items-center gap-2 border-t border-line p-4">{footer}</div>
      </div>
    </div>
  );
}

const CategoryOptions = () => (
  <>
    {EXPENSE_CATEGORIES.map((c) => (
      <option key={c} value={c}>
        {EXPENSE_CATEGORY_LABEL[c]}
      </option>
    ))}
  </>
);
const CurrencyOptions = () => (
  <>
    {Object.entries(CURRENCIES).map(([code, c]) => (
      <option key={code} value={code} title={c.name}>
        {code}
      </option>
    ))}
  </>
);

/** Who something was for: a tick per person, laid out in a row that wraps. */
function PeoplePicks({ legend, people, value, onChange }: { legend: string; people: LedgerView["people"]; value: string[]; onChange: (ids: string[]) => void }) {
  return (
    <fieldset>
      <legend className="mb-1 text-xs font-medium text-ink-soft">{legend}</legend>
      <div className="flex flex-wrap gap-1.5">
        {people.map((p) => {
          const on = value.includes(p.id);
          return (
            <button
              key={p.id}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(on ? value.filter((x) => x !== p.id) : [...value, p.id])}
              className={`h-8 rounded-full border px-3 text-xs font-medium ${on ? "border-accent bg-accent text-on-accent" : "border-line bg-card text-ink-soft hover:border-ink-faint"}`}
            >
              {p.name}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

/** Several expenses from one bank or card screenshot. What was read is a list to check; only the ticked rows are added. */
export function StatementImport({ tripId, view, me, write, onClose }: { tripId: string; view: LedgerView; me: string | undefined; write: Write; onClose: () => void }) {
  const toast = useToast();
  const fx = useFxRates().data;
  const read = useReading(tripId, endpoints.expenses.readStatement);
  const everyone = view.people.map((p) => p.id);
  const [rows, setRows] = useState<RowDraft[] | null>(null);
  const [skipped, setSkipped] = useState(0);
  const [paidBy, setPaidBy] = useState(me && everyone.includes(me) ? me : (everyone[0] ?? ""));
  const [people, setPeople] = useState(everyone);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const picked = rows?.filter((r) => r.picked) ?? [];
  const check = (r: RowDraft) => checkRow(r, { paidBy, people, ledgerCurrency: view.currency, rate: startingRate(r.currency, view.currency, fx) });
  const set = (ref: string, patch: Partial<RowDraft>) => setRows((list) => list?.map((r) => (r.ref === ref ? { ...r, ...patch } : r)) ?? null);

  const add = async () => {
    setAdding(true);
    setError(null);
    let added = 0;
    let queued = 0;
    for (const r of picked) {
      const { body } = check(r);
      if (!body) continue;
      try {
        if ((await write.create.mutateAsync(body)) === "queued") queued++;
        else added++;
        // Gone from the list once it is in, so trying the rest again can't add it twice.
        setRows((list) => list?.filter((x) => x.ref !== r.ref) ?? null);
      } catch (e) {
        setError(`${added ? `${added} added. ` : ""}${queued ? `${queued} saved on this device. ` : ""}"${r.title}" wasn't: ${errorText(e)}`);
        setAdding(false);
        return;
      }
    }
    setAdding(false);
    const count = (n: number) => `${n} expense${n === 1 ? "" : "s"}`;
    const waiting = `${count(queued)} saved on this device. I'll send ${queued === 1 ? "it" : "them"} when you're back online.`;
    toast(queued ? `${added ? `${count(added)} added. ` : ""}${waiting}` : `${count(added)} added`, "ok");
    onClose();
  };

  return (
    <Drawer
      title="Add from a statement"
      kicker="Expenses"
      testId="statement-import"
      onClose={onClose}
      footer={
        <>
          {rows?.length ? (
            <Button variant="primary" disabled={adding || !picked.length || picked.some((r) => check(r).problem)} onClick={() => void add()} data-testid="add-rows">
              {adding ? "Adding…" : `Add ${picked.length} expense${picked.length === 1 ? "" : "s"}`}
            </Button>
          ) : null}
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
        </>
      }
    >
      <p className="text-sm text-ink-soft">
        Choose a screenshot of your bank or card app. I&apos;ll list what I can read, and nothing is added until you&apos;ve checked it. The picture goes to the AI to be read and isn&apos;t kept. Crop out your name and
        account number if you can.
      </p>
      <PicturePicker
        id="statement-file"
        label={rows ? "Read another picture" : "Screenshot"}
        busy={read.isPending || adding}
        onPick={(file) => read.mutate(file, { onSuccess: (r) => (setRows(rowDrafts(r.rows)), setSkipped(r.skipped), setError(null)) })}
      />
      {read.isPending ? <Spinner label="Reading the picture" /> : null}
      {read.error ? <ErrorNote error={read.error} /> : null}
      {rows ? (
        rows.length ? (
          <>
            <div className="space-y-3 rounded-xl border border-line bg-card p-3">
              <div>
                <Label htmlFor="statement-paid">Paid by</Label>
                <Select id="statement-paid" className="w-full" value={paidBy} onChange={(e) => setPaidBy(e.target.value)}>
                  {view.people.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                      {p.id === me ? " (you)" : ""}
                    </option>
                  ))}
                </Select>
              </div>
              <PeoplePicks legend="Split equally between" people={view.people} value={people} onChange={setPeople} />
            </div>
            <ul className="space-y-2">
              {rows.map((r) => {
                const problem = r.picked ? check(r).problem : null;
                return (
                  <li key={r.ref} className={`rounded-xl border border-line bg-card p-3 ${r.picked ? "" : "opacity-75"}`} data-testid="statement-row">
                    <div className="flex items-center gap-2">
                      <input type="checkbox" className="h-4 w-4 shrink-0" checked={r.picked} onChange={(e) => set(r.ref, { picked: e.target.checked })} aria-label={`Add ${r.title}`} />
                      <Input aria-label="Title" value={r.title} onChange={(e) => set(r.ref, { title: e.target.value })} maxLength={100} />
                    </div>
                    <div className="mt-2 grid grid-cols-2 gap-2 pl-6 sm:grid-cols-[1fr_auto_auto_auto]">
                      <Input aria-label={`Amount for ${r.title}`} inputMode="decimal" value={r.amount} onChange={(e) => set(r.ref, { amount: e.target.value })} />
                      <Select aria-label={`Currency for ${r.title}`} value={r.currency} onChange={(e) => set(r.ref, { currency: e.target.value })}>
                        <CurrencyOptions />
                      </Select>
                      <Input aria-label={`Date for ${r.title}`} type="date" value={r.date} onChange={(e) => set(r.ref, { date: e.target.value })} />
                      <Select aria-label={`Category for ${r.title}`} value={r.category} onChange={(e) => set(r.ref, { category: e.target.value as ExpenseCategory })}>
                        <CategoryOptions />
                      </Select>
                    </div>
                    {r.already ? <p className="mt-2 pl-6 text-xs text-warn">This looks like one you already have: same day and amount.</p> : null}
                    {problem ? <p className="mt-2 pl-6 text-xs text-warn">{problem}</p> : null}
                  </li>
                );
              })}
            </ul>
          </>
        ) : (
          <p className="text-sm text-ink-soft">I couldn&apos;t find any purchases in that picture.</p>
        )
      ) : null}
      {skipped ? <p className="text-xs text-ink-soft">{`I left out ${skipped} line${skipped === 1 ? "" : "s"}: money in, refunds, or ones I couldn't read.`}</p> : null}
      {error ? (
        <p className="text-sm text-err" role="alert">
          {error}
        </p>
      ) : null}
    </Drawer>
  );
}

/** One receipt, split by who had what. Tax, tip and discount follow each person's items; the shares add up exactly. */
export function ReceiptSplit({ tripId, view, me, write, onClose }: { tripId: string; view: LedgerView; me: string | undefined; write: Write; onClose: () => void }) {
  const toast = useToast();
  const fx = useFxRates().data;
  const read = useReading(tripId, endpoints.expenses.readReceipt);
  const everyone = view.people.map((p) => p.id);
  const nextId = useRef(100);
  const [ref] = useState(newRef);
  const [error, setError] = useState<string | null>(null);
  const [d, setD] = useState<ReceiptDraft>(() => ({
    title: "",
    currency: view.currency,
    rate: "",
    date: localToday(),
    paidBy: me && everyone.includes(me) ? me : (everyone[0] ?? ""),
    category: "food",
    lines: [{ id: 1, label: "", amount: "", people: [] }],
    tax: "",
    tip: "",
    discount: "",
    printed: null,
  }));
  const set = <K extends keyof ReceiptDraft>(key: K, value: ReceiptDraft[K]) => setD((x) => ({ ...x, [key]: value }));
  const setLine = (id: number, patch: Partial<ReceiptDraft["lines"][number]>) => setD((x) => ({ ...x, lines: x.lines.map((l) => (l.id === id ? { ...l, ...patch } : l)) }));
  const rate = startingRate(d.currency, view.currency, fx);
  const check = checkReceipt(d, view.currency, rate, ref);
  const name = (id: string) => view.people.find((p) => p.id === id)?.name ?? "Someone";
  const started = d.lines.some((l) => l.amount.trim());

  const save = () => {
    if (!check.body) return;
    setError(null);
    write.create.mutate(check.body, {
      onSuccess: (r) => (toast(r === "queued" ? "Saved on this device. I'll send it when you're back online." : "Receipt added", "ok"), onClose()),
      onError: (e) => setError(errorText(e)),
    });
  };

  return (
    <Drawer
      title="Split a receipt"
      kicker="Expenses"
      testId="receipt-split"
      onClose={onClose}
      footer={
        <>
          <Button variant="primary" disabled={!check.body || write.create.isPending} onClick={save} data-testid="save-receipt">
            {write.create.isPending ? "Saving…" : check.total ? `Add ${formatMoney(check.total, d.currency)}` : "Add"}
          </Button>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
        </>
      }
    >
      <PicturePicker id="receipt-file" label="Photo of the receipt (optional; read by the AI and not kept)" busy={read.isPending} onPick={(file) => read.mutate(file, { onSuccess: (r) => setD((x) => withReading(x, r)) })} />
      {read.isPending ? <Spinner label="Reading the receipt" /> : null}
      {read.error ? <ErrorNote error={read.error} /> : null}

      <div className="grid grid-cols-2 gap-2">
        <div className="col-span-2">
          <Label htmlFor="receipt-title">Where was it from?</Label>
          <Input id="receipt-title" value={d.title} onChange={(e) => set("title", e.target.value)} maxLength={100} placeholder="Dinner in Shibuya" />
        </div>
        <div>
          <Label htmlFor="receipt-paid">Paid by</Label>
          <Select id="receipt-paid" className="w-full" value={d.paidBy} onChange={(e) => set("paidBy", e.target.value)}>
            {view.people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
                {p.id === me ? " (you)" : ""}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <Label htmlFor="receipt-date">Date</Label>
          <Input id="receipt-date" type="date" value={d.date} onChange={(e) => set("date", e.target.value)} />
        </div>
        <div>
          <Label htmlFor="receipt-currency">Currency</Label>
          <Select id="receipt-currency" className="w-full" value={d.currency} onChange={(e) => setD((x) => ({ ...x, currency: e.target.value, rate: "" }))}>
            <CurrencyOptions />
          </Select>
        </div>
        <div>
          <Label htmlFor="receipt-category">Category</Label>
          <Select id="receipt-category" className="w-full" value={d.category} onChange={(e) => set("category", e.target.value as ExpenseCategory)}>
            <CategoryOptions />
          </Select>
        </div>
        {d.currency !== view.currency ? (
          <div className="col-span-2">
            <Label htmlFor="receipt-rate">
              {view.currency} per {d.currency}
            </Label>
            <Input id="receipt-rate" inputMode="decimal" value={d.rate} onChange={(e) => set("rate", e.target.value)} placeholder={rate ? String(Number(rate.toPrecision(4))) : "rate"} />
          </div>
        ) : null}
      </div>

      <section aria-label="Items" className="space-y-2">
        <h3 className="text-sm font-semibold">Items</h3>
        <ul className="space-y-2">
          {d.lines.map((l, i) => (
            <li key={l.id} className="space-y-2 rounded-xl border border-line bg-card p-3" data-testid="receipt-line">
              <div className="flex items-center gap-2">
                <Input aria-label={`Item ${i + 1}`} value={l.label} onChange={(e) => setLine(l.id, { label: e.target.value })} maxLength={80} placeholder="Item" />
                <div className="w-28 shrink-0">
                  <Input aria-label={`Price of item ${i + 1}`} className="text-right" inputMode="decimal" value={l.amount} onChange={(e) => setLine(l.id, { amount: e.target.value })} placeholder="0.00" />
                </div>
                <Button size="sm" variant="ghost" disabled={d.lines.length === 1} onClick={() => set("lines", d.lines.filter((x) => x.id !== l.id))} aria-label={`Remove item ${i + 1}`}>
                  ✕
                </Button>
              </div>
              <PeoplePicks legend="Who had it" people={view.people} value={l.people} onChange={(people) => setLine(l.id, { people })} />
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => set("lines", [...d.lines, { id: nextId.current++, label: "", amount: "", people: [] }])}>
            Add an item
          </Button>
          <Button size="sm" variant="ghost" onClick={() => set("lines", d.lines.map((l) => (l.people.length ? l : { ...l, people: everyone })))}>
            Share the rest between everyone
          </Button>
        </div>
      </section>

      <div className="grid grid-cols-3 gap-2">
        {(["tax", "tip", "discount"] as const).map((k) => (
          <div key={k}>
            <Label htmlFor={`receipt-${k}`}>{k === "tax" ? "Tax" : k === "tip" ? "Tip or service" : "Discount"}</Label>
            <Input id={`receipt-${k}`} inputMode="decimal" value={d[k]} onChange={(e) => set(k, e.target.value)} placeholder="0.00" />
          </div>
        ))}
      </div>
      <p className="text-xs text-ink-soft">Tax, tip and discount are shared out in proportion to what each person had. If tax is already in the prices, leave it empty.</p>

      {check.shares.length ? (
        <ul className="divide-y divide-line rounded-xl border border-line bg-card px-3" data-testid="receipt-shares">
          {check.shares.map((s) => (
            <li key={s.personId} className="flex justify-between py-2 text-sm">
              <span>{name(s.personId)}</span>
              <span className="font-mono">{formatMoney(s.cents, d.currency)}</span>
            </li>
          ))}
          <li className="flex justify-between py-2 text-sm font-semibold">
            <span>Total</span>
            <span className="font-mono">{formatMoney(check.total ?? 0, d.currency)}</span>
          </li>
        </ul>
      ) : null}
      {d.printed && check.total !== null && d.printed !== check.total ? (
        <p className="text-sm text-warn" role="status">
          The receipt says {formatMoney(d.printed, d.currency)}, and these add up to {formatMoney(check.total, d.currency)}. Check the prices.
        </p>
      ) : null}
      {started && check.problem ? (
        <p className="text-sm text-warn" role="status" data-testid="receipt-problem">
          {check.problem}
        </p>
      ) : null}
      {error ? (
        <p className="text-sm text-err" role="alert">
          {error}
        </p>
      ) : null}
    </Drawer>
  );
}
