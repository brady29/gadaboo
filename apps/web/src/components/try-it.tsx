"use client";

import { balances, formatMoney, parseMoney, settleUp, splitEqual, type LedgerEntry, type Transfer } from "@gadaboo/rules";
import { useId, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { CityDemo } from "./city-demo";
import { XIcon } from "./icons";
import { useHomeContent } from "./public/home-content";
import { Button, Input } from "./ui";

/*
 * "Try it yourself" on the welcome page: plan a few days in any city Gadaboo has ideas for (city-demo.tsx), or split a
 * made-up group's bills. Nothing leaves the page. The money is worked out by the same rules the trip ledger uses, so
 * the sums are the ones the real app would show.
 */

export type PersonId = "you" | "maya" | "jonah" | "priya";
export const PEOPLE: { id: PersonId; name: string; color: string }[] = [
  { id: "you", name: "You", color: "#ffc71f" },
  { id: "maya", name: "Maya", color: "#0072b2" },
  { id: "jonah", name: "Jonah", color: "#009e73" },
  { id: "priya", name: "Priya", color: "#cc79a7" },
];
const NAME = Object.fromEntries(PEOPLE.map((p) => [p.id, p.name])) as Record<PersonId, string>;
const COLOR = Object.fromEntries(PEOPLE.map((p) => [p.id, p.color])) as Record<PersonId, string>;
const EVERYONE = PEOPLE.map((p) => p.id);

export interface DemoExpense {
  id: string;
  what: string;
  /** Euro cents. */
  amount: number;
  paidBy: PersonId;
  between: PersonId[];
}

/** What the group has spent before you arrive. */
export const STARTING_EXPENSES: DemoExpense[] = [
  { id: "flat", what: "Flat in Alfama, 3 nights", amount: 54000, paidBy: "maya", between: EVERYONE },
  { id: "market", what: "Dinner at the Time Out Market", amount: 9600, paidBy: "jonah", between: EVERYONE },
  { id: "train", what: "Train tickets to Sintra", amount: 2400, paidBy: "priya", between: EVERYONE },
];

/** Ideas for an expense of your own, to fill the form with one tap. */
const SUGGESTIONS = [
  { what: "Taxi from the airport", amount: "36" },
  { what: "Fado dinner", amount: "120" },
  { what: "Groceries for the flat", amount: "58.40" },
];

/** Everyone's balance and the fewest payments that settle the group, from the trip ledger's own rules. */
export function settle(expenses: readonly DemoExpense[]): { net: Record<PersonId, number>; transfers: Transfer[]; total: number } {
  const entries: LedgerEntry[] = expenses.map((e) => ({ paidBy: e.paidBy, amount: e.amount, shares: splitEqual(e.amount, e.between) }));
  const list = balances(entries, EVERYONE);
  const net = Object.fromEntries(list.map((b) => [b.personId, b.net])) as Record<PersonId, number>;
  return { net, transfers: settleUp(list), total: expenses.reduce((s, e) => s + e.amount, 0) };
}

const euros = (cents: number) => `€${formatMoney(Math.abs(cents), "EUR", { code: false })}`;

function Avatar({ id, size = "md" }: { id: PersonId; size?: "sm" | "md" }) {
  const dim = size === "sm" ? "h-6 w-6 text-[11px]" : "h-8 w-8 text-xs";
  return (
    <span
      className={`relative inline-flex ${dim} shrink-0 items-center justify-center rounded-full border-2 bg-card font-semibold text-ink`}
      style={{ borderColor: COLOR[id] }}
      title={NAME[id]}
    >
      {NAME[id][0]}
    </span>
  );
}

function SplitPanel({ onSay }: { onSay: (text: string) => void }) {
  const [added, setAdded] = useState<DemoExpense[]>([]);
  const [what, setWhat] = useState("");
  const [amount, setAmount] = useState("");
  const [paidBy, setPaidBy] = useState<PersonId>("you");
  const [between, setBetween] = useState<PersonId[]>(EVERYONE);
  const [error, setError] = useState<string | null>(null);
  const ids = useId();
  const expenses = [...STARTING_EXPENSES, ...added];
  const { net, transfers, total } = settle(expenses);
  const biggest = Math.max(1, ...Object.values(net).map(Math.abs));

  const add = (e: FormEvent) => {
    e.preventDefault();
    const cents = parseMoney(amount, "EUR");
    if (!cents) return setError("Type an amount in euros, like 36 or 58.40.");
    if (cents > 1_000_000) return setError("Keep it under €10,000 for the sample trip.");
    if (!between.length) return setError("Split it between at least one person.");
    const label = what.trim() || "Something for the group";
    setAdded((a) => [...a, { id: `${ids}-${a.length}-${Date.now()}`, what: label.slice(0, 60), amount: cents, paidBy, between }]);
    setWhat("");
    setAmount("");
    setError(null);
    onSay(`Added ${label}, ${euros(cents)}, paid by ${paidBy === "you" ? "you" : NAME[paidBy]}. The balances below are updated.`);
  };

  const toggle = (id: PersonId) => setBetween((b) => (b.includes(id) ? b.filter((x) => x !== id) : EVERYONE.filter((x) => x === id || b.includes(x))));
  const mine = net.you;

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-8">
      <div>
        <form onSubmit={add} className="space-y-3" aria-label="Add an expense">
          <div className="flex flex-wrap gap-2" aria-label="Fill in an example">
            {SUGGESTIONS.map((s) => (
              <button
                key={s.what}
                type="button"
                onClick={() => {
                  setWhat(s.what);
                  setAmount(s.amount);
                  setError(null);
                }}
                className="rounded-lg border border-line px-3 py-1.5 text-xs font-medium text-ink-soft transition-colors hover:border-ink-faint hover:text-ink"
              >
                {s.what} · €{s.amount}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-[minmax(0,1fr)_7rem] gap-2">
            <div>
              <label htmlFor={`${ids}-what`} className="mb-1 block text-xs font-semibold text-ink-soft">
                What for
              </label>
              <Input id={`${ids}-what`} value={what} onChange={(e) => setWhat(e.target.value)} placeholder="Taxi, tickets, dinner…" maxLength={60} />
            </div>
            <div>
              <label htmlFor={`${ids}-amount`} className="mb-1 block text-xs font-semibold text-ink-soft">
                Amount (€)
              </label>
              <Input id={`${ids}-amount`} value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" placeholder="0.00" className="tabular-nums" />
            </div>
          </div>
          <fieldset>
            <legend className="mb-1 text-xs font-semibold text-ink-soft">Paid by</legend>
            <div className="flex flex-wrap gap-2">
              {PEOPLE.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  aria-pressed={paidBy === p.id}
                  onClick={() => setPaidBy(p.id)}
                  className={`flex items-center gap-1.5 rounded-lg border py-1 pl-1 pr-3 text-xs font-semibold transition-colors ${paidBy === p.id ? "border-ink bg-ink text-paper" : "border-line text-ink-soft hover:border-ink-faint"}`}
                >
                  <Avatar id={p.id} size="sm" />
                  {p.name}
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend className="mb-1 text-xs font-semibold text-ink-soft">Split between</legend>
            <div className="flex flex-wrap gap-2">
              <label className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 text-xs font-semibold text-ink-soft has-checked:border-ink-faint has-checked:text-ink">
                <input
                  type="checkbox"
                  checked={between.length === EVERYONE.length}
                  onChange={() => setBetween((b) => (b.length === EVERYONE.length ? [] : EVERYONE))}
                  className="accent-ink"
                />
                Whole group
              </label>
              {PEOPLE.map((p) => (
                <label key={p.id} className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 text-xs font-medium text-ink-soft has-checked:border-ink-faint has-checked:text-ink">
                  <input type="checkbox" checked={between.includes(p.id)} onChange={() => toggle(p.id)} className="accent-ink" />
                  {p.name}
                </label>
              ))}
            </div>
          </fieldset>
          {error ? (
            <p className="text-sm font-medium text-err" role="alert">
              {error}
            </p>
          ) : null}
          <Button type="submit" variant="primary" className="w-full">
            Add expense
          </Button>
        </form>

        <ul className="mt-6 divide-y divide-line border-t border-line" aria-label="Expenses">
          {expenses.map((e) => (
            <li key={e.id} className="stagger flex items-center gap-3 py-2.5">
              <Avatar id={e.paidBy} size="sm" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-ink">{e.what}</span>
                <span className="block text-xs text-ink-faint">
                  {e.paidBy === "you" ? "You" : NAME[e.paidBy]} paid · split {e.between.length === EVERYONE.length ? "four ways" : `between ${e.between.map((p) => NAME[p]).join(", ")}`}
                </span>
              </span>
              <span className="font-mono text-sm font-semibold tabular-nums text-ink">{euros(e.amount)}</span>
              {added.some((a) => a.id === e.id) ? (
                <button
                  type="button"
                  aria-label={`Remove ${e.what}`}
                  onClick={() => setAdded((a) => a.filter((x) => x.id !== e.id))}
                  className="-mr-1 flex h-7 w-7 items-center justify-center rounded-md text-ink-faint hover:bg-paper-2 hover:text-ink"
                >
                  <XIcon />
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      </div>

      <div className="space-y-7">
        <div className="rounded-xl bg-board p-5 text-amber-soft">
          <div className="text-xs">Your balance · trip total {euros(total)}</div>
          <div className="title mt-2 text-4xl leading-none text-white tabular-nums" data-testid="your-balance">
            {mine === 0 ? "All square" : mine > 0 ? `You get back ${euros(mine)}` : `You owe ${euros(mine)}`}
          </div>
        </div>

        <div>
          <h4 className="text-sm font-semibold text-ink">Balances</h4>
          <ul className="mt-3 space-y-2.5">
            {PEOPLE.map((p) => {
              const n = net[p.id];
              const w = Math.abs(n) / biggest;
              return (
                <li key={p.id} className="grid grid-cols-[5rem_minmax(0,1fr)_6.5rem] items-center gap-2 text-sm">
                  <span className="flex items-center gap-2 font-semibold text-ink">
                    <Avatar id={p.id} size="sm" />
                    {p.name}
                  </span>
                  <span className="relative h-2 overflow-hidden rounded bg-paper-2" aria-hidden>
                    <span className="absolute inset-y-0 left-1/2 w-px bg-line" />
                    <span
                      className={`absolute inset-y-0 w-1/2 transition-transform duration-300 ${n >= 0 ? "left-1/2 origin-left bg-ok" : "left-0 origin-right bg-err"}`}
                      style={{ transform: `scaleX(${w})` }}
                    />
                  </span>
                  <span className={`text-right font-mono text-xs font-semibold tabular-nums ${n > 0 ? "text-ok" : n < 0 ? "text-err" : "text-ink-faint"}`}>
                    {n > 0 ? "+" : n < 0 ? "−" : ""}
                    {euros(n)}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>

        <div className="ticket overflow-hidden">
          <div className="px-4 pb-3 pt-4">
            <h4 className="text-sm font-semibold text-ink">To settle up</h4>
            <p className="mt-1 text-xs text-ink-faint">
              {transfers.length} payment{transfers.length === 1 ? "" : "s"} square{transfers.length === 1 ? "s" : ""} the whole group.
            </p>
          </div>
          <div className="perf-x" />
          <ul className="space-y-2 px-4 pb-4 pt-3" data-testid="transfers">
            {transfers.length ? (
              transfers.map((t) => (
                <li key={`${t.from}-${t.to}`} className="flex items-center gap-2 text-sm text-ink">
                  <Avatar id={t.from as PersonId} size="sm" />
                  <span className="font-semibold">{NAME[t.from as PersonId]}</span>
                  <span className="text-ink-faint" aria-label="pays">
                    →
                  </span>
                  <Avatar id={t.to as PersonId} size="sm" />
                  <span className="font-semibold">{NAME[t.to as PersonId]}</span>
                  <span className="ml-auto font-mono font-semibold tabular-nums">{euros(t.cents)}</span>
                </li>
              ))
            ) : (
              <li className="text-sm text-ink-soft">Everyone is square.</li>
            )}
          </ul>
        </div>
      </div>
    </div>
  );
}

const TABS = [
  { id: "vote", label: "Plan some days" },
  { id: "split", label: "Split the costs" },
] as const;
type TabId = (typeof TABS)[number]["id"];

/** The demo to play with. `onPlan` goes on with the demo's city, dates and votes, already in the sign-up draft. */
export function TryIt({ startLabel, onStart, onPlan = onStart }: { startLabel: string; onStart: () => void; onPlan?: () => void }) {
  const demo = useHomeContent()?.demo ?? null;
  const [tab, setTab] = useState<TabId>("vote");
  const [said, setSaid] = useState("");
  const [round, setRound] = useState(0);
  const base = useId();
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const onKey = (e: KeyboardEvent, i: number) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = (i + step + TABS.length) % TABS.length;
    setTab(TABS[next]!.id);
    tabRefs.current[next]?.focus();
  };

  return (
    <section id="try-it" aria-labelledby={`${base}-title`} className="mx-auto grid w-full max-w-[96rem] scroll-mt-6 px-4 pt-16 sm:px-6 sm:pt-24 xl:grid-cols-[minmax(0,5fr)_minmax(0,8fr)] xl:grid-rows-[auto_1fr] xl:gap-x-16">
      <div>
      <h2 id={`${base}-title`} className="title text-4xl leading-none text-ink sm:text-6xl">
        Try it on a city you like
      </h2>
      <p className="mt-4 max-w-xl text-base text-ink-soft">
        {tab === "vote"
          ? "Pick a city and dates, vote on a few ideas, and the ones you like are laid out by day. No account needed."
          : "Maya, Jonah and Priya are made up. Add what you paid and see who owes whom. Nothing is saved."}
      </p>

        <div className="mt-8 flex flex-wrap items-center justify-between gap-3 xl:flex-col xl:items-start xl:gap-5">
          <div role="tablist" aria-label="What to try" className="flex gap-1 rounded-xl bg-paper-2 p-1">
            {TABS.map((t, i) => (
              <button
                key={t.id}
                ref={(el) => {
                  tabRefs.current[i] = el;
                }}
                role="tab"
                id={`${base}-tab-${t.id}`}
                aria-selected={tab === t.id}
                aria-controls={`${base}-panel-${t.id}`}
                tabIndex={tab === t.id ? 0 : -1}
                onClick={() => setTab(t.id)}
                onKeyDown={(e) => onKey(e, i)}
                className={`h-10 rounded-lg px-4 text-base font-semibold transition-colors ${tab === t.id ? "bg-ink text-paper" : "text-ink-soft hover:text-ink"}`}
              >
                {t.label}
              </button>
            ))}
          </div>
          {tab === "split" ? <div className="flex items-center gap-3">
            <span className="flex -space-x-1.5" aria-label="The group: you, Maya, Jonah and Priya">
              {PEOPLE.map((p) => (
                <Avatar key={p.id} id={p.id} size="sm" />
              ))}
            </span>
            <button
              type="button"
              onClick={() => {
                setRound((r) => r + 1);
                setSaid("The sample trip is back to how it started.");
              }}
              className="text-xs font-semibold text-ink underline underline-offset-4"
            >
              Start over
            </button>
          </div> : null}
        </div>
      </div>
      <div className="xl:col-start-2 xl:row-span-2 xl:row-start-1">
        {TABS.map((t) => (
          <div
            key={t.id === "split" ? `split-${round}` : t.id}
            role="tabpanel"
            id={`${base}-panel-${t.id}`}
            aria-labelledby={`${base}-tab-${t.id}`}
            hidden={tab !== t.id}
            className="pt-6 xl:pt-0"
          >
            {t.id === "vote" ? <CityDemo initial={demo} onSay={setSaid} onPlan={onPlan} /> : <SplitPanel onSay={setSaid} />}
          </div>
        ))}
      </div>
      <p className="sr-only" aria-live="polite">
        {said}
      </p>

      {tab === "split" ? <Button type="button" variant="primary" className="mt-8 h-14 justify-self-start self-start px-7 !text-lg font-semibold" onClick={onStart}>
        {startLabel}
      </Button> : null}
    </section>
  );
}
