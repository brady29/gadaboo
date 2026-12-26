"use client";

import { endpoints, PLACEHOLDER_NAME, tripSetupBody, type TripDetail, type TripSetupStatus } from "@gadaboo/contracts";
import { shortDate } from "@gadaboo/rules";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";
import { call } from "@/lib/call";
import { countStep } from "@/lib/funnel";
import { useAuth } from "@/lib/auth";
import { answersRequestId, dropAnswers, makeFirstTrip } from "@/lib/first-trip-once";
import { localToday } from "@/lib/local-date";
import { saveLikedIdeas } from "@/lib/liked-ideas";
import { signupTripDraft, tripBody, type NewTripBody } from "@/lib/new-trip";
import { keys, refreshAfter } from "@/lib/query-keys";
import { autoPlanDates, draftIdeas, draftTripName, loadDraft, type SignupDraft } from "@/lib/signup-draft";
import { claimEarlyTrip, claimIsGone, holdEarlyTrip, type EarlyTrip } from "@/lib/early-trip";
import { Button, ButtonLink, Spinner } from "./ui";

/** The name to greet someone by: their first name, or nothing when the account has only a placeholder. */
export function greetingName(name: string | null | undefined): string | null {
  const n = name?.trim();
  if (!n || n === PLACEHOLDER_NAME) return null;
  return n.split(/\s+/)[0] ?? null;
}

const STEPS = [
  { title: "Say where and when", body: "Five quick questions over a globe that flies your route as you pick it." },
  { title: "I draft the route", body: "Nights in each city, areas to stay in, ideas to vote on and flight estimates, in about a minute." },
  { title: "Bring your group", body: "Send one invite link. Everyone votes on ideas and sees the same route, live." },
];

/**
 * What a new account with no trip yet sees on My trips (someone who signed up without answering the questions): a
 * hello by name and the three steps from an empty list to a route the group can see. Someone who has had trips before (and deleted or left them all) is welcomed back to their next one instead.
 */
export function FirstTripWelcome({ name, returning = false }: { name?: string | null; returning?: boolean }) {
  const first = greetingName(name);
  const heading = returning
    ? first
      ? `Welcome back, ${first}. Let's plan your next trip.`
      : "Welcome back. Let's plan your next trip."
    : first
      ? `Hi ${first}, let's plan your first trip.`
      : "Let's plan your first trip.";
  return (
    <section className="stagger overflow-hidden rounded-3xl bg-board text-amber-soft shadow-[var(--lift)]" aria-labelledby="first-trip-heading" data-testid="first-trip-welcome">
      <div className="px-5 pb-5 pt-5 sm:px-7 sm:pt-6">
        <div className="text-xs text-amber-soft/75">
          <span className="blink mr-1.5 inline-block h-1.5 w-1.5 rounded-full bg-accent align-middle" />
          {returning ? "Welcome back" : "Welcome aboard"}
        </div>
        <h2 id="first-trip-heading" className="title mt-2 text-2xl font-bold leading-tight tracking-tight text-white sm:text-3xl">
          {heading}
        </h2>
        <p className="mt-1.5 max-w-lg text-sm leading-relaxed text-amber-soft/90">Here&apos;s how it goes. It takes about two minutes.</p>
      </div>
      <ol className="grid gap-px border-y border-board-3 bg-board-3 sm:grid-cols-3">
        {STEPS.map((s, i) => (
          <li key={s.title} className="bg-board-2 px-5 py-4 sm:px-6">
            <span className="inline-grid h-6 w-6 place-items-center rounded-md bg-accent font-mono text-xs font-semibold text-on-accent">{i + 1}</span>
            <p className="mt-2 font-semibold text-white">{s.title}</p>
            <p className="mt-1 text-sm leading-relaxed text-amber-soft/85">{s.body}</p>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3 px-5 py-4 sm:px-7">
        <ButtonLink href="/new" variant="primary">
          Plan a trip
        </ButtonLink>
        <p className="min-w-0 flex-1 basis-64 text-sm text-amber-soft/85">
          Joining a friend&apos;s trip instead? Open the invite link they sent you. New here?{" "}
          <Link href="/guide" className="font-medium text-amber underline-offset-2 hover:underline">
            Read the three-minute guide
          </Link>
          .
        </p>
      </div>
    </section>
  );
}

/**
 * What the new trip's setup page asks for first, put in the cache before it opens so it starts planning without
 * waiting on them: the setup state (the API answered "ready" for a trip made with `plan` on, so it is exactly that),
 * and the trip as it was sent, owned by the person who made it. The trip has no routes yet as far as this copy knows
 * and is marked stale, so the page asks for the real one at once and it replaces this one.
 */
export function seedNewTrip(qc: ReturnType<typeof useQueryClient>, id: string, body: NewTripBody, me: { id: string; name: string } | null) {
  const status: TripSetupStatus = { state: "ready", answers: tripSetupBody.safeParse(body.setup).data ?? null, steps: [] };
  qc.setQueryData(keys.tripSetup(id), status);
  const { setup: _setup, ...trip } = body;
  const detail: TripDetail = { trip: { ...trip, id }, role: "owner", members: me ? [{ id: me.id, name: me.name, role: "owner" }] : [], routes: [] };
  qc.setQueryData(keys.trip(id), detail, { updatedAt: 0 });
}

/**
 * Straight after sign-up (or after "Plan a trip" as a guest), when the welcome page's answers are enough to plan from
 * (lib/signup-draft canAutoPlan): makes the first trip from them and opens its setup page, where the planner agent
 * starts on its own. The answers are taken off this device before the trip is sent (lib/first-trip-once), so a reload
 * or a second open tab can't make it twice: a tab that finds them already used calls `onTaken`. If making it fails,
 * the answers are put back and go to `onFailed`, which offers the questions with them filled in. The card stays up
 * until the setup page opens.
 */
export function FirstTripAutoPlan({
  draft,
  onFailed,
  onTaken,
}: {
  draft: SignupDraft;
  onFailed: (draft: SignupDraft) => void;
  onTaken: () => void;
}) {
  const router = useRouter();
  const qc = useQueryClient();
  const { me } = useAuth();
  const started = useRef(false);
  const create = useMutation({
    mutationFn: async (claimed: SignupDraft) => {
      const body = tripBody(signupTripDraft(claimed, localToday()));
      const send = () => call(endpoints.trips.create, { body: { ...body, requestId: answersRequestId(claimed) } });
      const result = await makeFirstTrip(claimed, send, { onlyIfWaiting: true });
      if (result.outcome === "made") countStep("draft_made");
      return { body, made: result.outcome === "made" ? result.trip : null };
    },
    onSuccess: ({ body, made }, claimed) => {
      if (!made) return onTaken();
      const { id } = made;
      saveLikedIdeas(id, draftIdeas(claimed));
      seedNewTrip(qc, id, body, me);
      router.replace(`/trips/${id}/setup`);
      refreshAfter(qc, { kind: "tripList" });
    },
    onError: (_error, claimed) => onFailed(claimed),
  });
  const { mutate } = create;
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    mutate(draft);
  }, [mutate, draft]);
  const where = draftTripName(draft).replace(/ trip$/, "");
  const dates = autoPlanDates(draft, localToday());
  return (
    <StartingCard title={`Starting on your trip${where ? ` to ${where}` : ""}`}>
      <p>
        I&apos;m making the trip from what you told me on the way in, then drafting a route: cities, nights, areas to stay in and ideas to vote on. You can change all of it after.
      </p>
      {dates.pencilled ? (
        <p data-testid="first-trip-pencilled">
          You didn&apos;t pick a start date, so I&apos;ve pencilled in {shortDate(dates.startDate)}. Change it on the trip whenever you know.
        </p>
      ) : null}
      {me?.guest ? <p>You&apos;re planning as a guest: sign up any time to keep the trip and invite your group.</p> : null}
      <Spinner />
    </StartingCard>
  );
}

/** The board that stands in for My trips for the moment before a first trip opens. */
function StartingCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-3xl bg-board px-5 py-6 text-amber-soft shadow-[var(--lift)] sm:px-7" role="status" aria-live="polite" data-testid="first-trip-autoplan">
      <div className="text-xs text-amber-soft/75">
        <span className="blink mr-1.5 inline-block h-1.5 w-1.5 rounded-full bg-accent align-middle" />
        Welcome aboard
      </div>
      <h2 className="title mt-2 text-2xl font-bold leading-tight tracking-tight text-white sm:text-3xl">{title}</h2>
      <div className="mt-1.5 max-w-lg space-y-2 text-sm leading-relaxed text-amber-soft/90">{children}</div>
    </section>
  );
}

/**
 * The trip that was started while they made the account (lib/early-trip): moves it to them and opens it, with its plan
 * under way. A guest who goes on without an account is already its owner. When it can't be moved for good (the guest's
 * session has expired, say), `onGone` makes the trip from the answers instead; anything else (no connection, too many
 * requests) can be tried again.
 */
export function EarlyTripLanding({ early, onGone }: { early: EarlyTrip; onGone: () => void }) {
  const router = useRouter();
  const qc = useQueryClient();
  const { me } = useAuth();
  const started = useRef(false);
  const claim = useMutation({
    mutationFn: async () => {
      if (!me?.guest) await claimEarlyTrip(early);
    },
    onSuccess: () => {
      // Ideas liked in the homepage's demo become this person's votes, once setup has brought the city's ideas in.
      saveLikedIdeas(early.tripId, draftIdeas(loadDraft()));
      holdEarlyTrip(null);
      dropAnswers();
      router.replace(`/trips/${early.tripId}/setup`);
      refreshAfter(qc, { kind: "tripList" });
    },
    onError: (error) => {
      // Otherwise it stays held, for Try again or the next visit.
      if (!claimIsGone(error)) return;
      holdEarlyTrip(null);
      onGone();
    },
  });
  const { mutate } = claim;
  useEffect(() => {
    // Not before it is known who they are: a guest's own trip isn't claimed.
    if (started.current || !me) return;
    started.current = true;
    mutate();
  }, [mutate, me]);
  return (
    <StartingCard title="Opening your trip">
      <p>I started on the route while you signed up.</p>
      {claim.isError ? (
        <>
          <p role="alert">I couldn&apos;t open it just now. Check your connection and try again in a minute.</p>
          <Button variant="primary" onClick={() => mutate()}>
            Try again
          </Button>
        </>
      ) : (
        <Spinner />
      )}
    </StartingCard>
  );
}
