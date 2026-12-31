"use client";

import { changedByLine, deriveRoute, type RouteSummary, type RouteView, type TripDetail } from "@gadaboo/contracts";
import { buildItinerary, dayDate, dayPlaceName, daysBetween, formatMoney, nextToBook, setOffDate } from "@gadaboo/rules";
import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
import { useBookings } from "@/components/bookings-shared";
import { ChangeHistory, useChangeSets } from "@/components/change-history";
import { AlertIcon, CardsIcon, CheckIcon, HomeIcon, InboxIcon, ModeIcon, PinIcon, PlusIcon, TicketIcon, WalletIcon } from "@/components/icons";
import { MapsLink } from "@/components/maps-link";
import { ButtonLink } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { useLedger } from "@/lib/expenses";
import { useTripFlightPrices } from "@/lib/flights";
import { inboxGroups } from "@/lib/inbox";
import { localToday } from "@/lib/local-date";
import { useActivityPages, useInbox, useTodoList } from "@/lib/queries";
import { routeHref } from "@/lib/routes";
import { clock as clockTime, todayPlan } from "@/lib/today";
import { countdown, homeDate, homeRides, myPayments, myTodos, nextTicket, nextUp, ridesToday, tripStage, type NextUpItem, type NextUpKind } from "@/lib/trip-now";

interface QueryLike {
  isLoading: boolean;
  isError: boolean;
  data?: unknown;
}

/** Everything Home says about right now, worked out once from answers the Trip's other pages already use. */
export function useTripNow(tripId: string, trip: TripDetail | undefined, route: RouteSummary | undefined, routeQuery: QueryLike & { data?: RouteView }) {
  const { me } = useAuth();
  const meId = me?.id ?? "";
  const today = localToday();
  const view = routeQuery.data;
  const bookings = useBookings(tripId, null);
  const todos = useTodoList(tripId);
  const ledger = useLedger(tripId);
  const canEdit = trip ? trip.role !== "viewer" : false;
  const inbox = useInbox(tripId, canEdit);
  // Only how many there are: the group's own ideas I haven't voted on.
  const unvoted = useActivityPages(tripId, { scope: "mine", unvoted: true, limit: 1 });
  // The Route ranks what to book with the fare tracker's advice, so Home does too: they must name the same thing.
  const fares = useTripFlightPrices(tripId);

  const startDate = trip?.trip.startDate ?? today;
  const checkout = route?.returnDate ?? startDate;
  const dates = {
    startDate,
    setOff: setOffDate(startDate, view?.stops[0]?.legs),
    returnDate: homeDate(checkout, view?.homeLegs ?? []),
  };
  const stopCount = route?.stopCount ?? 0;
  const anyBooked = Boolean(
    view &&
      [...view.stops.flatMap((s) => [...s.legs, ...s.stays]), ...(view.homeLegs ?? [])].some((x) => ["booked", "held", "chosen"].includes(x.status)),
  );
  const stage = tripStage({ ...dates, today, stopCount, anyBooked });

  const toBook = useMemo(() => {
    if (!view) return [];
    const { stops, home } = deriveRoute(view).rules;
    const verdicts = fares.data?.enabled ? Object.fromEntries(fares.data.items.map((i) => [i.stopId, i.verdict])) : {};
    return nextToBook({ startDate: view.trip.startDate, stops, home, today, fareVerdicts: verdicts });
  }, [view, fares.data, today]);
  const plan = useMemo(() => {
    if (!view || stage !== "on") return null;
    const refs = new Map((bookings.data?.booked ?? []).flatMap((b) => (b.kind === "leg" ? [[b.id, { bookingRef: b.bookingRef, seat: b.seat }] as const] : [])));
    const itinerary = buildItinerary(view.stops, view.homeLegs);
    const day = todayPlan(view, itinerary, today, { refs });
    const home = homeRides(view.homeLegs, today, checkout).map((leg) => ({ leg, bookingRef: refs.get(leg.id)?.bookingRef ?? null, seat: refs.get(leg.id)?.seat ?? null }));
    // Still on the way after the last day of the plan: only the ticket home is about today.
    if (day.date !== today) return { legs: ridesToday(home), plans: [], tonight: null, place: "Heading home" };
    return { legs: ridesToday([...day.legs, ...home]), plans: day.plans, tonight: day.tonight, place: day.tonight?.stop.city.name ?? day.day?.cityName ?? (day.day ? dayPlaceName(itinerary, day.day) : null) };
  }, [view, stage, bookings.data, today, checkout]);

  const payments = myPayments(ledger.data, meId);
  const net = ledger.data?.balances.find((b) => b.personId === meId)?.net ?? 0;
  const queries: QueryLike[] = [routeQuery, bookings, todos, ledger, unvoted, fares, ...(canEdit ? [inbox] : [])];
  const items = trip
    ? nextUp({
        tripId,
        routeId: route?.id ?? null,
        stage,
        role: trip.role,
        meId,
        today,
        setOff: dates.setOff,
        stopCount,
        memberCount: trip.members.length,
        checks: view?.checks.checks ?? [],
        toBook,
        todos: todos.data?.todos ?? [],
        unvoted: unvoted.data?.pages[0]?.total ?? 0,
        inboxWaiting: inbox.data ? inboxGroups(inbox.data.items).waiting.length : 0,
        payments,
      })
    : [];
  return {
    routeId: route?.id ?? null,
    stage,
    dates,
    clock: countdown(stage, dates, today),
    items,
    /** Still asking: showing the list now would reorder it under someone's finger. */
    loading: queries.some((q) => q.isLoading),
    /** Something couldn't be asked (or there is no signal), so an empty list doesn't mean there is nothing to do. */
    partial: queries.some((q) => q.isError || (!q.isLoading && q.data === undefined && q !== routeQuery)) || (Boolean(route) && !routeQuery.isLoading && !view),
    plan,
    ticket: bookings.data ? nextTicket(bookings.data.booked, new Date()) : null,
    payments,
    totalDays: stopCount ? daysBetween(dates.setOff, dates.returnDate) + 1 : 0,
    openTodos: trip && todos.data ? myTodos(todos.data.todos, { meId, role: trip.role, stage, setOff: dates.setOff }).length : undefined,
    leftToBook: view && stopCount ? toBook.filter((b) => b.kind !== "deadline").length : undefined,
    ledgerKnown: Boolean(ledger.data),
    /** What I owe in all, or am owed: one figure, however many people it is with. */
    balance: !net || !ledger.data ? null : { iOwe: net < 0, amount: formatMoney(Math.abs(net), ledger.data.currency) },
    spent: Boolean(ledger.data?.expenses.length),
  };
}
export type TripNow = ReturnType<typeof useTripNow>;

const ICON: Record<NextUpKind, ReactNode> = {
  start: <PinIcon className="h-4 w-4" />,
  fix: <AlertIcon className="h-4 w-4" />,
  book: <TicketIcon className="h-4 w-4" />,
  vote: <CardsIcon className="h-4 w-4" />,
  todo: <CheckIcon className="h-4 w-4" />,
  inbox: <InboxIcon className="h-4 w-4" />,
  invite: <PlusIcon className="h-4 w-4" />,
  settle: <WalletIcon className="h-4 w-4" />,
};
const VERB: Record<NextUpKind, string> = { start: "Start", fix: "Check", book: "Book", vote: "Vote", todo: "To do", inbox: "Inbox", invite: "Invite", settle: "Settle up" };

function NextUpRow({ item }: { item: NextUpItem }) {
  return (
    <li data-testid="next-up-item" data-kind={item.kind}>
      <Link href={item.href} className="flex min-h-14 items-center gap-3 px-4 py-2.5 hover:bg-paper/60">
        <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full ${item.urgent ? "bg-err/10 text-err" : "bg-paper-2 text-ink-soft"}`} aria-hidden>
          {ICON[item.kind]}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold leading-snug">
            <span className="sr-only">{VERB[item.kind]}: </span>
            {item.title}
          </span>
          <span className="line-clamp-1 text-xs text-ink-soft">{item.detail}</span>
        </span>
        <span className="shrink-0 text-right text-xs font-medium text-accent-text">
          <span aria-hidden>{VERB[item.kind]}</span>
          {item.more ? <span className="block font-normal text-ink-faint">+{item.more} more</span> : null}
        </span>
      </Link>
    </li>
  );
}

/** The few things this Member could do next. */
export function NextUp({ tripId, now }: { tripId: string; now: Pick<TripNow, "items" | "loading" | "partial"> }) {
  const { items, loading, partial } = now;
  return (
    <section className="overflow-hidden rounded-2xl border border-line bg-card" aria-labelledby="next-up" aria-busy={loading} data-testid="next-up">
      <h2 id="next-up" className="px-4 pb-1 pt-3 text-sm font-semibold">
        Next up
      </h2>
      {loading ? (
        <div className="space-y-2 px-4 pb-4 pt-1" role="status" aria-label="Loading what's next">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-12 animate-pulse rounded-lg bg-paper-2" />
          ))}
        </div>
      ) : items.length ? (
        <ol className="divide-y divide-line">
          {items.map((i) => (
            <NextUpRow key={i.kind} item={i} />
          ))}
        </ol>
      ) : (
        <p className="px-4 pb-4 pt-1 text-sm text-ink-soft">
          {partial ? "I couldn't check everything just now, so there may be things to do that aren't here." : "You're all caught up. Nothing needs you right now."}
        </p>
      )}
      {!loading && partial && items.length ? <p className="border-t border-line px-4 py-2 text-xs text-ink-faint">I couldn&apos;t check everything just now.</p> : null}
      <LatestChange tripId={tripId} />
    </section>
  );
}

/** The last thing Gadaboo changed for someone, with the full list (and Undo) behind it. */
function LatestChange({ tripId }: { tripId: string }) {
  const latest = useChangeSets(tripId).data?.changeSets.find((c) => !c.undoneAt);
  const [open, setOpen] = useState(false);
  if (!latest) return null;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="flex min-h-11 w-full items-center gap-2 border-t border-line px-4 py-2 text-left text-xs text-ink-soft hover:bg-paper/60" data-testid="latest-change">
        <span className="min-w-0 flex-1 truncate">
          <span className="font-medium text-ink">Last change:</span> {latest.summary} · {changedByLine(latest)}
        </span>
        <span className="shrink-0 font-medium text-accent-text">See all</span>
      </button>
      {open ? <ChangeHistory tripId={tripId} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function Card({ title, action, children, testId }: { title: string; action?: ReactNode; children: ReactNode; testId: string }) {
  return (
    <section className="ticket p-4" aria-label={title} data-testid={testId}>
      <div className="mb-2.5 flex items-center justify-between gap-3">
        <h2 className="title text-lg font-semibold leading-snug">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

type Ticket = {
  mode: string;
  from: { name: string };
  to: { name: string };
  operator?: string | null;
  number?: string | null;
  departAt?: string | null;
  arriveAt?: string | null;
  status: string;
  bookingRef?: string | null;
  seat?: string | null;
};

function TicketRow({ leg, date }: { leg: Ticket; date?: string }) {
  const facts = [date, [leg.operator, leg.number].filter(Boolean).join(" "), leg.status === "booked" ? null : "not booked yet"].filter(Boolean).join(" · ");
  const [out, back] = [clockTime(leg.departAt), clockTime(leg.arriveAt)];
  return (
    <div className="flex gap-3 text-sm" data-testid="now-ticket">
      <ModeIcon mode={(leg.mode === "maglev" ? "train" : leg.mode) as never} className="mt-0.5 h-5 w-5 shrink-0 text-rail" />
      <div className="min-w-0">
        <div className="font-semibold">
          {out ? `${out} ` : ""}
          {leg.from.name} → {back ? `${back} ` : ""}
          {leg.to.name}
        </div>
        {facts ? <div className="text-xs text-ink-soft">{facts}</div> : null}
        {leg.bookingRef || leg.seat ? (
          <div className="font-mono text-xs">
            {leg.bookingRef ? (
              <>
                Ref <span className="select-all font-semibold">{leg.bookingRef}</span>
              </>
            ) : null}
            {leg.seat ? <span className={leg.bookingRef ? "ml-3" : ""}>Seat {leg.seat}</span> : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** On the road: where you sleep, what you travel on and what's planned, today. */
function TodayCard({ tripId, now }: { tripId: string; now: TripNow }) {
  const { plan, ticket, routeId } = now;
  if (!plan) return null;
  const { tonight, legs, plans } = plan;
  const shown = plans.slice(0, 3);
  // Nothing to ride today: the next ticket is the one people go looking for.
  const upcoming = legs.length ? null : ticket;
  return (
    <Card
      title={`Today${plan.place ? `: ${plan.place}` : ""}`}
      testId="today-card"
      action={
        <ButtonLink href={`/trips/${tripId}/today`} size="sm" variant="primary">
          Open today
        </ButtonLink>
      }
    >
      <div className="space-y-3">
        {legs.map(({ leg, bookingRef, seat }) => (
          <TicketRow key={leg.id} leg={{ ...leg, bookingRef, seat }} />
        ))}
        {shown.length ? (
          <ol className="space-y-1" data-testid="now-plans">
            {shown.map((p) => (
              <li key={p.activityId} className="flex items-baseline gap-3 text-sm">
                <span className="w-14 shrink-0 font-mono text-xs text-ink-soft">{p.startTime ?? "any time"}</span>
                <span className="min-w-0 flex-1">{p.title}</span>
              </li>
            ))}
            {plans.length > shown.length ? <li className="text-xs text-ink-faint">and {plans.length - shown.length} more</li> : null}
          </ol>
        ) : legs.length ? null : (
          <p className="text-sm text-ink-soft">Nothing planned today.</p>
        )}
        <div className="flex gap-3 border-t border-line pt-3 text-sm" data-testid="now-tonight">
          <HomeIcon className="mt-0.5 h-5 w-5 shrink-0 text-ink-soft" />
          <div className="min-w-0 flex-1">
            {tonight ? (
              <>
                {tonight.stay ? (
                  <div className="font-semibold">{tonight.stay.hotel.name}</div>
                ) : (
                  <Link href={routeId ? routeHref(tripId, routeId, `stop-${tonight.stop.id}`) : `/trips/${tripId}/to-book`} className="font-semibold text-sky hover:underline">
                    No hotel picked in {tonight.stop.city.name} yet
                  </Link>
                )}
                <div className="flex flex-wrap gap-x-3 text-xs text-ink-soft">
                  <span>
                    Night {tonight.night} of {tonight.nights}
                    {tonight.checkIn ? " · check in today" : ""}
                    {tonight.stay && tonight.stay.status !== "booked" ? " · not booked yet" : ""}
                  </span>
                  {tonight.stay ? (
                    <MapsLink name={tonight.stay.hotel.name} near={`${tonight.stay.hotel.areaName}, ${tonight.stop.city.name}`} lat={tonight.stay.hotel.lat} lon={tonight.stay.hotel.lon} />
                  ) : null}
                </div>
              </>
            ) : (
              <div className="text-ink-soft">No hotel tonight.</div>
            )}
          </div>
        </div>
        {upcoming?.departAt ? (
          <div className="border-t border-line pt-3">
            <div className="mb-1 text-xs text-ink-faint">Next ticket</div>
            <TicketRow leg={upcoming} date={dayDate(upcoming.departAt.slice(0, 10))} />
          </div>
        ) : null}
      </div>
    </Card>
  );
}

/** The one card that belongs to the stage: today, the first ticket, or who pays whom. Planning and booking need none. */
export function StageCard({ tripId, now }: { tripId: string; now: TripNow }) {
  if (now.stage === "on") return <TodayCard tripId={tripId} now={now} />;
  if (now.stage === "soon" && now.ticket?.departAt) {
    return (
      <Card
        title="Your first ticket"
        testId="first-ticket"
        action={
          <ButtonLink href={`/trips/${tripId}/bookings`} size="sm">
            All bookings
          </ButtonLink>
        }
      >
        <TicketRow leg={now.ticket} date={dayDate(now.ticket.departAt.slice(0, 10))} />
      </Card>
    );
  }
  if (now.stage === "after" && now.spent) {
    return (
      <Card
        title="Settling up"
        testId="settle-card"
        action={
          <ButtonLink href={`/trips/${tripId}/expenses`} size="sm" variant={now.payments.length ? "primary" : "secondary"}>
            Expenses
          </ButtonLink>
        }
      >
        {now.payments.length ? (
          <ul className="space-y-1 text-sm">
            {now.payments.map((p) => (
              <li key={`${p.name}-${p.iPay}`} className="flex justify-between gap-3">
                <span>{p.iPay ? `You pay ${p.name}` : `${p.name} pays you`}</span>
                <span className="font-mono font-semibold">{p.amount}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-ink-soft">You&apos;re settled up.</p>
        )}
      </Card>
    );
  }
  return null;
}
