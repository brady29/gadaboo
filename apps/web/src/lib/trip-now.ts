import { hasRole, type BookingItem, type LedgerView, type LegBooking, type Role, type TodoView } from "@gadaboo/contracts";
import { addDays, daysBetween, dueState, formatMoney, isOpenFor, shortDate, type Check, type NextToBookItem } from "@gadaboo/rules";
import { routeHref } from "./routes";

/**
 * What matters on a Trip right now, for one Member. Trip Home leads with this: the stage the Trip is at decides which
 * card comes first and how the things to do are ranked. Pure, so every stage can be tested without a clock.
 */

export type TripStage = "planning" | "booking" | "soon" | "on" | "after";

export interface TripDates {
  /** The day the group leaves home: the evening before the first night when the flight out is overnight. */
  setOff: string;
  /** The first night away. */
  startDate: string;
  returnDate: string;
}

/** How long before the start the group should be booking, even with nothing booked yet. */
const BOOKING_DAYS = 90;
const SOON_DAYS = 7;

export function tripStage({ setOff, startDate, returnDate, today, stopCount, anyBooked }: TripDates & { today: string; stopCount: number; anyBooked: boolean }): TripStage {
  if (stopCount === 0) return "planning";
  if (today > returnDate) return "after";
  if (today >= setOff) return "on";
  if (daysBetween(today, setOff) <= SOON_DAYS) return "soon";
  return anyBooked || daysBetween(today, startDate) <= BOOKING_DAYS ? "booking" : "planning";
}

const days = (n: number) => `${n} day${n === 1 ? "" : "s"}`;

/** The header's clock. Before the trip it counts to the first night, as My trips and Today do. */
export function countdown(stage: TripStage, { setOff, startDate, returnDate }: TripDates, today: string): { label: string; value: string } | null {
  if (stage === "on") return { label: "Day", value: `${daysBetween(setOff, today) + 1} of ${daysBetween(setOff, returnDate) + 1}` };
  if (stage === "after") {
    const ago = daysBetween(returnDate, today);
    return { label: "Ended", value: ago === 1 ? "yesterday" : `${days(ago)} ago` };
  }
  const left = daysBetween(today, startDate);
  return left < 0 ? null : { label: "Starts in", value: days(left) };
}

export type NextUpKind = "start" | "fix" | "book" | "vote" | "todo" | "inbox" | "invite" | "settle";

export interface NextUpItem {
  kind: NextUpKind;
  title: string;
  detail: string;
  href: string;
  /** How many more of the same kind are waiting behind this one. */
  more: number;
  /** Something is wrong or late, not just open. */
  urgent: boolean;
}

export interface Payment {
  name: string;
  amount: string;
  iPay: boolean;
}

export interface NextUpInput {
  tripId: string;
  routeId: string | null;
  stage: TripStage;
  role: Role;
  meId: string;
  today: string;
  /** The day the group leaves home. */
  setOff: string;
  stopCount: number;
  memberCount: number;
  checks: readonly Check[];
  /** Ranked, as "Next to book" on the Route has it. */
  toBook: readonly NextToBookItem[];
  todos: readonly TodoView[];
  unvoted: number;
  inboxWaiting: number;
  payments: readonly Payment[];
}

/** How much each kind matters at each stage; 0 leaves it out. */
const WEIGHT: Record<Exclude<NextUpKind, "start">, Record<TripStage, number>> = {
  fix: { planning: 50, booking: 60, soon: 70, on: 30, after: 0 },
  book: { planning: 40, booking: 80, soon: 85, on: 60, after: 0 },
  vote: { planning: 75, booking: 45, soon: 20, on: 15, after: 0 },
  todo: { planning: 30, booking: 40, soon: 80, on: 35, after: 0 },
  inbox: { planning: 65, booking: 65, soon: 65, on: 45, after: 0 },
  invite: { planning: 60, booking: 35, soon: 0, on: 0, after: 0 },
  settle: { planning: 0, booking: 25, soon: 25, on: 40, after: 90 },
};
/** An error on the route, a late to-do or a free cancellation about to end jumps the queue. */
const ERROR = 90;
const LATE = 88;
const DEADLINE = 95;

function todoDetail(t: TodoView, today: string): string {
  const state = dueState(t.due, today);
  if (state === "overdue") return `Overdue, was due ${shortDate(t.due!)}`;
  if (state === "today") return "Due today";
  if (t.due) return `Due ${shortDate(t.due)}`;
  return t.scope === "each" ? "Everyone does their own" : "For the group";
}

/** The to-dos this Member can still do, soonest first. A viewer can't tick a group's to-do unless it is theirs. */
export function myTodos(todos: readonly TodoView[], { meId, role, stage, setOff }: Pick<NextUpInput, "meId" | "role" | "stage" | "setOff">): TodoView[] {
  const canEdit = hasRole(role, "editor");
  // Once the group has left, what was due before leaving comes after everything else.
  const stale = (t: TodoView) => Number(stage === "on" && Boolean(t.due) && t.due! < setOff);
  return todos
    .filter((t) => isOpenFor(t, meId) && (canEdit || t.scope === "each" || t.assignee === meId))
    .sort((a, b) => stale(a) - stale(b) || (a.due ?? "9999").localeCompare(b.due ?? "9999") || a.title.localeCompare(b.title));
}

/** At most `limit` things for this Member to do next, most pressing first, one of each kind. */
export function nextUp(input: NextUpInput, limit = 3): NextUpItem[] {
  const { stage, role, today } = input;
  const base = `/trips/${input.tripId}`;
  const route = input.routeId ? routeHref(input.tripId, input.routeId) : base;
  const canEdit = hasRole(role, "editor");
  const out: (NextUpItem & { score: number })[] = [];
  const add = (kind: Exclude<NextUpKind, "start">, item: Omit<NextUpItem, "kind">, score = WEIGHT[kind][stage]) => {
    if (WEIGHT[kind][stage] > 0) out.push({ kind, ...item, score });
  };

  if (canEdit && input.routeId && input.stopCount === 0) {
    out.push({ kind: "start", title: "Add the first city", detail: "I'll work out the dates and a rough cost from there", href: route, more: 0, urgent: false, score: 100 });
  }

  if (canEdit) {
    const problems = input.checks.filter((c) => c.level === "error" || c.level === "warn");
    const worst = problems.find((c) => c.level === "error") ?? problems[0];
    if (worst) {
      const error = worst.level === "error";
      add(
        "fix",
        { title: worst.title, detail: worst.detail, href: worst.stopId ? `${route}#stop-${worst.stopId}` : route, more: problems.length - 1, urgent: error },
        error ? ERROR : undefined,
      );
    }
    // Days gone by can't be booked any more. On the road the soonest matters most: tonight's bed before a later flight.
    const open = input.stopCount ? input.toBook.filter((b) => b.date >= today) : [];
    const deadlineFirst = (b: NextToBookItem) => (b.kind === "deadline" ? 0 : 1);
    if (stage === "on") open.sort((a, b) => deadlineFirst(a) - deadlineFirst(b) || a.date.localeCompare(b.date));
    const [book] = open;
    if (book) {
      const deadline = book.kind === "deadline";
      const tonight = stage === "on" && book.date === today;
      add("book", { title: book.title, detail: book.reasons[0] ?? shortDate(book.date), href: deadline ? `${base}/bookings` : `${base}/to-book`, more: open.length - 1, urgent: deadline || tonight }, deadline ? DEADLINE : tonight ? ERROR : undefined);
    }
    if (input.inboxWaiting) {
      const n = input.inboxWaiting;
      add("inbox", { title: `${n} thing${n === 1 ? "" : "s"} waiting in the Inbox`, detail: "Add them to the trip or discard them", href: `${base}/inbox`, more: 0, urgent: false });
    }
  }

  if (input.unvoted) {
    const n = input.unvoted;
    add("vote", { title: `${n} idea${n === 1 ? "" : "s"} to vote on`, detail: "Say what you'd like to do", href: `${base}/swipe`, more: 0, urgent: false });
  }

  const mine = myTodos(input.todos, input);
  if (mine[0]) {
    // What was due before leaving is no longer an alarm on the road.
    const late = ["overdue", "today"].includes(dueState(mine[0].due, today)) && !(stage === "on" && mine[0].due! < input.setOff);
    add("todo", { title: mine[0].title, detail: todoDetail(mine[0], today), href: `${base}/todos`, more: mine.length - 1, urgent: late }, late ? LATE : undefined);
  }

  if (role === "owner" && input.memberCount === 1) {
    add("invite", { title: "Invite your friends", detail: "They can vote on ideas or help plan", href: `${base}#invite`, more: 0, urgent: false });
  }

  const [pay] = input.payments;
  if (pay) {
    add("settle", {
      title: pay.iPay ? `Pay ${pay.name} ${pay.amount}` : `${pay.name} owes you ${pay.amount}`,
      detail: "From the trip's shared expenses",
      href: `${base}/expenses`,
      more: input.payments.length - 1,
      urgent: false,
    });
  }

  return out
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ score: _score, ...item }) => item);
}

/** "2027-05-19T08:05+08:00" as an instant; null without a time and offset to go by. */
const instant = (t: string | null | undefined) => {
  const ms = t ? Date.parse(t) : NaN;
  return Number.isFinite(ms) ? ms : null;
};

type HomeLeg = { departAt?: string | null; arriveAt?: string | null };

/** The day the group is home: an overnight ticket home lands after the last checkout. A later one than that is a typo. */
export function homeDate(returnDate: string, homeLegs: readonly HomeLeg[]): string {
  const lands = homeLegs.map((l) => l.arriveAt?.slice(0, 10)).filter((d): d is string => Boolean(d) && d! > returnDate && d! <= addDays(returnDate, 2));
  return lands.sort().at(-1) ?? returnDate;
}

/** The way home that belongs to `today`: leaving or landing today, or with no time yet on the last day. */
export function homeRides<T extends HomeLeg>(homeLegs: readonly T[], today: string, returnDate: string): T[] {
  return homeLegs.filter((l) => (l.departAt || l.arriveAt ? [l.departAt, l.arriveAt].some((t) => t?.slice(0, 10) === today) : today === returnDate));
}

/** The day's journeys, without an idea for one that has since been booked. */
export function ridesToday<T extends { leg: { status: string; from: { id: string }; to: { id: string } } }>(legs: readonly T[]): T[] {
  const journey = ({ leg }: T) => `${leg.from.id}>${leg.to.id}`;
  const booked = new Set(legs.filter((l) => l.leg.status === "booked").map(journey));
  return legs.filter((l) => l.leg.status === "booked" || !booked.has(journey(l)));
}

/** The next booked ticket still to leave. */
export function nextTicket(booked: readonly BookingItem[], now: Date): LegBooking | null {
  const legs = booked.flatMap((b) => {
    const at = b.kind === "leg" ? instant(b.departAt) : null;
    return b.kind === "leg" && at != null && at >= now.getTime() ? [{ b, at }] : [];
  });
  return legs.sort((x, y) => x.at - y.at)[0]?.b ?? null;
}

/** The payments that would settle me up: those I make first. */
export function myPayments(ledger: Pick<LedgerView, "currency" | "people" | "settleUp"> | undefined, meId: string): Payment[] {
  if (!ledger) return [];
  const name = (id: string) => ledger.people.find((p) => p.id === id)?.name ?? "someone";
  return ledger.settleUp
    .filter((t) => t.from === meId || t.to === meId)
    .map((t) => ({ name: name(t.from === meId ? t.to : t.from), amount: formatMoney(t.cents, ledger.currency), iPay: t.from === meId }))
    .sort((a, b) => Number(b.iPay) - Number(a.iPay));
}
