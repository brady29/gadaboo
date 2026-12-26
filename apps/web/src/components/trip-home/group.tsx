"use client";

import { endpoints, type BudgetLimitView, type City, type PollAnswer, type PollOptionView, type PollsView, type TripDetail, type VotesView } from "@gadaboo/contracts";
import { addDays, shortDate } from "@gadaboo/rules";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { CityField } from "@/components/city-field";
import { useConfirm } from "@/components/confirm";
import { CheckIcon } from "@/components/icons";
import { useToast } from "@/components/toast";
import { Button, ButtonLink, Input, Label } from "@/components/ui";
import { call } from "@/lib/call";
import { useAuth } from "@/lib/auth";
import { useAddOption, useAnswerOption, useBudgetLimit, useChooseOption, usePolls, useRemoveOption, useSetBudgetLimit, useVoteDone, useVoteRemind, useVoteRound, useVotes } from "@/lib/group";
import { refreshAfter } from "@/lib/query-keys";
import { useMoney } from "@/lib/money";

/** "in 23 hours", "in 40 minutes": how long a vote has left. */
export function timeLeft(endsAt: string, now: number): string {
  const minutes = Math.max(0, Math.round((Date.parse(endsAt) - now) / 60_000));
  if (minutes < 1) return "any moment now";
  if (minutes < 90) return `in ${minutes} minute${minutes === 1 ? "" : "s"}`;
  const hours = Math.round(minutes / 60);
  return hours < 48 ? `in ${hours} hours` : `in ${Math.round(hours / 24)} days`;
}

function useNow(everyMs: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), everyMs);
    return () => window.clearInterval(t);
  }, [everyMs]);
  return now;
}

/** Who has voted and who the group is waiting for, with the deadline that turns the votes into days. */
function Votes({ tripId, view, meId, readOnly }: { tripId: string; view: VotesView; meId: string; readOnly: boolean }) {
  const now = useNow(30_000);
  const done = useVoteDone(tripId);
  const round = useVoteRound(tripId);
  const remind = useVoteRemind(tripId);
  const confirm = useConfirm();
  const finished = view.members.filter((m) => m.done);
  const waiting = view.members.filter((m) => !m.done);
  const others = waiting.filter((m) => m.id !== meId);
  return (
    <div data-testid="group-votes">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h3 className="text-sm font-semibold">Votes on the ideas</h3>
        <span className="text-xs text-ink-soft" data-testid="votes-done">
          {finished.length} of {view.members.length} finished
        </span>
      </div>
      {view.round ? (
        <p className="mt-1 text-sm text-ink-soft" data-testid="vote-deadline">
          Voting ends <strong className="text-ink">{timeLeft(view.round.endsAt, now)}</strong>, or as soon as everyone is finished. Then I&apos;ll turn the votes into days.
        </p>
      ) : null}
      <ul className="mt-2 divide-y divide-line rounded-lg border border-line">
        {view.members.map((m) => (
          <li key={m.id} className="flex min-h-10 items-center gap-2 px-3 py-1.5 text-sm" data-testid="voter" data-done={m.done || undefined}>
            <span className="min-w-0 flex-1 truncate">
              {m.name}
              {m.id === meId ? <span className="text-ink-faint"> (you)</span> : null}
            </span>
            <span className="shrink-0 text-xs text-ink-soft">{m.id === meId && view.mine.votes ? `${view.mine.votes} vote${view.mine.votes === 1 ? "" : "s"}` : m.done ? "" : m.started ? "Voting" : "No votes yet"}</span>
            {m.done ? (
              <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-ok">
                <CheckIcon className="h-3.5 w-3.5" /> Finished
              </span>
            ) : view.canEdit && m.id !== meId && !readOnly ? (
              <Button size="sm" variant="ghost" aria-label={`Remind ${m.name} to vote`} disabled={remind.isPending} onClick={() => remind.mutate(m.id)}>
                Remind
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
      {view.mine.veto ? <p className="mt-2 text-xs text-ink-soft">Your veto is on {view.mine.veto.title}. Only you can see that it was you.</p> : null}
      {readOnly ? null : (
        <div className="mt-3 flex flex-wrap gap-2">
          <ButtonLink href={`/trips/${tripId}/swipe`} size="sm" variant={view.mine.done ? "secondary" : "primary"}>
            Vote on the ideas
          </ButtonLink>
          <Button size="sm" aria-pressed={view.mine.done} disabled={done.isPending} onClick={() => done.mutate(!view.mine.done)}>
            {view.mine.done ? "I want to vote more" : "I've finished voting"}
          </Button>
          {view.canEdit && others.length > 1 ? (
            <Button size="sm" disabled={remind.isPending} onClick={() => remind.mutate(null)}>
              Remind all {others.length}
            </Button>
          ) : null}
          <ButtonLink href={`/trips/${tripId}/itinerary?plan=1`} size="sm">
            See the days they make
          </ButtonLink>
          {view.canEdit && !view.round ? (
            <Button
              size="sm"
              disabled={round.isPending}
              onClick={async () => {
                if (await confirm({ title: "Give everyone 24 hours to vote?", body: "I'll tell the group. When the time is up, or everyone is finished, I'll plan the days from the votes. What you've planned yourselves stays.", confirmLabel: "Start the 24 hours" })) round.mutate(true);
              }}
            >
              Set a 24-hour deadline
            </Button>
          ) : null}
          {view.canEdit && view.round ? (
            <Button size="sm" variant="ghost" disabled={round.isPending} onClick={() => round.mutate(false)}>
              Cancel the deadline
            </Button>
          ) : null}
        </div>
      )}
      {!view.round && view.plannedAt ? <p className="mt-2 text-xs text-ink-faint">The last vote was turned into days on {shortDate(view.plannedAt.slice(0, 10))}.</p> : null}
    </div>
  );
}

const ANSWERS: { value: PollAnswer; dates: string; place: string }[] = [
  { value: "yes", dates: "I can", place: "Yes" },
  { value: "maybe", dates: "Maybe", place: "Maybe" },
  { value: "no", dates: "I can't", place: "No" },
];
const list = (names: string[]) => (names.length > 3 ? `${names.slice(0, 2).join(", ")} and ${names.length - 2} more` : names.join(names.length === 2 ? " and " : ", "));

function Option({ tripId, option: o, view, readOnly }: { tripId: string; option: PollOptionView; view: PollsView; readOnly: boolean }) {
  const answer = useAnswerOption(tripId);
  const remove = useRemoveOption(tripId);
  const choose = useChooseOption(tripId);
  const confirm = useConfirm();
  const dates = o.poll === "dates";
  const label = dates ? `${shortDate(o.from!)} to ${shortDate(o.to!)}` : `${o.city?.name ?? "A place"}${o.city?.countryName ? `, ${o.city.countryName}` : ""}`;
  return (
    <li className={`rounded-lg border p-3 ${o.best ? "border-ok/50 bg-ok/5" : "border-line"}`} data-testid="poll-option" data-poll={o.poll}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="text-sm font-semibold">{label}</span>
        <span className="text-xs text-ink-soft" data-testid="poll-counts">
          {o.yes} yes{o.maybe ? ` · ${o.maybe} maybe` : ""}
          {o.no ? ` · ${o.no} no` : ""}
          {o.best ? <span className="font-medium text-ok"> · {dates ? "suits the most people" : "in front"}</span> : null}
        </span>
      </div>
      {o.cant.length ? <p className="mt-0.5 text-xs text-ink-soft">{list(o.cant)} can&apos;t.</p> : null}
      {o.waiting.length ? <p className="mt-0.5 text-xs text-ink-faint">Waiting for {list(o.waiting)}.</p> : null}
      {readOnly ? null : (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <div role="group" aria-label={`Your answer for ${label}`} className="flex gap-1">
            {ANSWERS.map((a) => (
              <Button key={a.value} size="sm" aria-pressed={o.mine === a.value} className={o.mine === a.value ? "border-ink! bg-paper-2" : ""} disabled={answer.isPending} onClick={() => answer.mutate({ id: o.id, answer: o.mine === a.value ? null : a.value })}>
                {dates ? a.dates : a.place}
              </Button>
            ))}
          </div>
          {(dates ? view.isOwner : view.canEdit) ? (
            <Button
              size="sm"
              variant="ghost"
              disabled={choose.isPending}
              onClick={async () => {
                const yes = await confirm(
                  dates
                    ? { title: `Go ${label}?`, body: "This sets the trip's first day and the day you have to be home. Stops move with it; tickets you've booked don't.", confirmLabel: "Use these dates" }
                    : { title: `Add ${o.city?.name}?`, body: "It goes at the end of your current route. You can change its nights or move it there.", confirmLabel: "Add it to the route" },
                );
                if (yes) choose.mutate({ id: o.id, said: dates ? `The trip is now ${label}` : `${o.city?.name} is on your route` });
              }}
            >
              {dates ? "Use these dates" : "Add to the route"}
            </Button>
          ) : null}
          {view.canEdit ? (
            <Button size="sm" variant="ghost" aria-label={`Remove ${label}`} disabled={remove.isPending} onClick={() => remove.mutate(o.id)}>
              Remove
            </Button>
          ) : null}
        </div>
      )}
    </li>
  );
}

function DatesForm({ tripId, trip }: { tripId: string; trip: TripDetail["trip"] }) {
  const add = useAddOption(tripId);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  return (
    <form
      className="mt-2 flex flex-wrap items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!from || !to) return;
        add.mutate({ poll: "dates", from, to }, { onSuccess: () => (setFrom(""), setTo("")) });
      }}
    >
      <div>
        <Label htmlFor="poll-from">First day</Label>
        <Input
          id="poll-from"
          type="date"
          value={from}
          onChange={(e) => {
            setFrom(e.target.value);
            // The same length as the trip is now, to save picking the second date.
            if (e.target.value && !to) setTo(addDays(e.target.value, trip.latestReturn ? Math.max(0, Math.round((Date.parse(trip.latestReturn) - Date.parse(trip.startDate)) / 86_400_000)) : 7));
          }}
        />
      </div>
      <div>
        <Label htmlFor="poll-to">Home by</Label>
        <Input id="poll-to" type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} />
      </div>
      <Button type="submit" disabled={!from || !to || add.isPending}>
        Add these dates
      </Button>
    </form>
  );
}

function PlaceForm({ tripId }: { tripId: string }) {
  const add = useAddOption(tripId);
  const [city, setCity] = useState<City | null>(null);
  return (
    <form
      className="mt-2 flex items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (city) add.mutate({ poll: "place", cityCode: city.code }, { onSuccess: () => setCity(null) });
      }}
    >
      <div className="min-w-0 flex-1 sm:max-w-xs">
        <CityField id="poll-place" label="Suggest a place" value={city} onChange={setCity} placeholder="Lisbon" />
      </div>
      <Button type="submit" disabled={!city || add.isPending}>
        Add it
      </Button>
    </form>
  );
}

function Poll({ tripId, trip, view, poll, readOnly }: { tripId: string; trip: TripDetail["trip"]; view: PollsView; poll: "dates" | "place"; readOnly: boolean }) {
  const options = view.options.filter((o) => o.poll === poll);
  const can = view.canEdit && !readOnly;
  return (
    <div data-testid={`poll-${poll}`}>
      <p className="text-sm text-ink-soft">
        {poll === "dates"
          ? options.length
            ? "Everyone says which dates they can do, so nobody is planned out of the trip."
            : "Not sure when everyone is free? Add a few sets of dates and let each person answer."
          : options.length
            ? "Only the counts show, not who said what."
            : "Haven't settled on where to go? Suggest a few places and let the group choose. Only the counts show, not who said what."}
      </p>
      {options.length ? (
        <ul className="mt-2 space-y-2">
          {options.map((o) => (
            <Option key={o.id} tripId={tripId} option={o} view={view} readOnly={readOnly} />
          ))}
        </ul>
      ) : null}
      {can ? poll === "dates" ? <DatesForm tripId={tripId} trip={trip} /> : <PlaceForm tripId={tripId} /> : null}
    </div>
  );
}

/** What I can spend, which only I see, and the number that works for everyone. */
function Limit({ tripId, trip, view, isOwner, readOnly }: { tripId: string; trip: TripDetail["trip"]; view: BudgetLimitView; isOwner: boolean; readOnly: boolean }) {
  const { roughCad } = useMoney();
  const save = useSetBudgetLimit(tripId);
  const qc = useQueryClient();
  const toast = useToast();
  const [amount, setAmount] = useState(view.mine == null ? "" : String(view.mine));
  const use = useMutation({
    mutationFn: (budgetPerPerson: number) => call(endpoints.trips.update, { params: { id: tripId }, body: { budgetPerPerson } }),
    onSuccess: () => {
      refreshAfter(qc, { kind: "trip", tripId });
      toast("That's the trip's budget now. The Budget page measures the plan against it.", "ok");
    },
    onError: (e) => toast(e instanceof Error ? e.message : "That didn't save", "error"),
  });
  const n = Number(amount);
  const left = view.needed - view.answered;
  return (
    <div data-testid="budget-limit">
      <p className="text-sm text-ink-soft">
        Say the most you can spend on the whole trip. Nobody else sees your number, not even the trip&apos;s owner. The group's number shows once three people have answered.
      </p>
      {readOnly ? null : (
        <form
          className="mt-2 flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate(amount.trim() ? Math.round(n) : null);
          }}
        >
          <div className="w-40">
            <Label htmlFor="my-limit">My limit (CAD)</Label>
            <Input id="my-limit" inputMode="numeric" value={amount} placeholder="2500" onChange={(e) => setAmount(e.target.value.replace(/[^\d]/g, ""))} />
          </div>
          <Button type="submit" disabled={save.isPending || (amount.trim() !== "" && n < 50) || (amount === "" ? view.mine == null : n === view.mine)}>
            {amount.trim() || view.mine == null ? "Save" : "Take it back"}
          </Button>
        </form>
      )}
      <p className="mt-2 text-sm" data-testid="group-limit">
        {view.groupLimitCad != null ? (
          <>
            About <strong>{roughCad(view.groupLimitCad)}</strong> each works for all {view.answered} who answered.{" "}
            {isOwner && !readOnly && trip.budgetPerPerson !== view.groupLimitCad ? (
              <Button size="sm" className="ml-1" disabled={use.isPending} onClick={() => use.mutate(view.groupLimitCad!)}>
                Use it as the trip&apos;s budget
              </Button>
            ) : null}
          </>
        ) : (
          <span className="text-ink-soft">
            {view.answered} of {view.people} have answered. The group&apos;s number shows after {left === 1 ? "one more" : `${left} more`}.
          </span>
        )}
      </p>
    </div>
  );
}

function Fold({ title, note, open, children, testId }: { title: string; note?: string; open: boolean; children: ReactNode; testId: string }) {
  return (
    <details className="group border-t border-line" open={open} data-testid={testId}>
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-4 py-2 text-sm font-semibold hover:bg-paper/60 [&::-webkit-details-marker]:hidden">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden className="shrink-0 text-ink-faint transition-transform group-open:rotate-90">
          <path d="m9 6 6 6-6 6" />
        </svg>
        <span className="flex-1">{title}</span>
        {note ? <span className="text-xs font-normal text-ink-soft">{note}</span> : null}
      </summary>
      <div className="px-4 pb-4 pt-1">{children}</div>
    </details>
  );
}

/** Deciding together, while the trip is still being planned: the votes, when, where, and what each person can spend. */
export function DecideTogether({ trip, hasStops }: { trip: TripDetail; hasStops: boolean }) {
  const tripId = trip.trip.id;
  const { me } = useAuth();
  const votes = useVotes(tripId);
  const polls = usePolls(tripId);
  const limit = useBudgetLimit(tripId);
  const readOnly = me?.isDemo === true;
  if (!votes.data || !polls.data || !limit.data) return null;
  const of = (poll: "dates" | "place") => polls.data.options.filter((o) => o.poll === poll);
  const unanswered = (poll: "dates" | "place") => of(poll).filter((o) => o.mine === null).length;
  const note = (poll: "dates" | "place") => (of(poll).length ? (unanswered(poll) && !readOnly ? "Needs your answer" : `${of(poll).length} option${of(poll).length === 1 ? "" : "s"}`) : undefined);
  return (
    <section className="overflow-hidden rounded-2xl border border-line bg-card" aria-labelledby="decide-together" data-testid="decide-together">
      <h2 id="decide-together" className="px-4 pb-1 pt-3 text-sm font-semibold">
        Decide together
      </h2>
      {hasStops ? (
        <div className="px-4 pb-4 pt-1">
          <Votes tripId={tripId} view={votes.data} meId={me?.id ?? ""} readOnly={readOnly} />
        </div>
      ) : null}
      <Fold title="When is everyone free?" note={note("dates")} open={unanswered("dates") > 0} testId="fold-dates">
        <Poll tripId={tripId} trip={trip.trip} view={polls.data} poll="dates" readOnly={readOnly} />
      </Fold>
      <Fold title="Where to go" note={note("place")} open={!hasStops || unanswered("place") > 0} testId="fold-place">
        <Poll tripId={tripId} trip={trip.trip} view={polls.data} poll="place" readOnly={readOnly} />
      </Fold>
      {limit.data.people >= limit.data.needed ? <Fold title="What can each person spend?" note={limit.data.mine == null ? `${limit.data.answered} of ${limit.data.people} answered` : "You've answered"} open={false} testId="fold-budget">
        <Limit key={limit.data.mine ?? "none"} tripId={tripId} trip={trip.trip} view={limit.data} isOwner={trip.role === "owner"} readOnly={readOnly} />
      </Fold> : null}
    </section>
  );
}
