"use client";

import { endpoints, type SeedResult } from "@gadaboo/contracts";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/lib/auth";
import { call } from "@/lib/call";
import { countStep } from "@/lib/funnel";
import { answersRequestId, makeFirstTrip, newRequestId, useTripMadeElsewhere, waitingAnswers } from "@/lib/first-trip-once";
import { saveLikedIdeas } from "@/lib/liked-ideas";
import { localToday } from "@/lib/local-date";
import { useMoney } from "@/lib/money";
import { signupTripDraft, tripBody } from "@/lib/new-trip";
import { refreshAfter } from "@/lib/query-keys";
import { clearSeed, ideasFrom, loadSeed, savePendingIdeas, seedNights, seedPlacesLine } from "@/lib/seed";
import { draftIdeas, EMPTY_DRAFT, MAX_PLACES, type SignupDraft } from "@/lib/signup-draft";
import { answeredTaste, useMyTaste } from "@/lib/taste-quiz";
import { usePageTitle } from "@/lib/title";
import { seedNewTrip } from "./first-trip";
import { TripQuestions } from "./trip-questions";
import { ButtonLink } from "./ui";

/**
 * A new trip for someone signed in: the welcome page's questions over the globe, without the account at the end. The
 * last answer makes the trip and opens its setup page, where the planner starts. From a link or a screenshot
 * (/new?seed=1) it opens with the cities Gadaboo read filled in, and the places become ideas once the trip is planned.
 */
export function PlanTrip() {
  usePageTitle("New trip");
  const router = useRouter();
  const qc = useQueryClient();
  const { me } = useAuth();
  const taste = useMyTaste();
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState<SignupDraft>(EMPTY_DRAFT);
  const [seed, setSeed] = useState<SeedResult | null>(null);
  // The welcome page's answers, when the questions opened with them. They make one trip, whichever tab makes it
  // (lib/first-trip-once): once another tab has, this says so, and pressing again makes a second trip on purpose.
  const [answers, setAnswers] = useState<SignupDraft | null>(null);
  const usedFor = useTripMadeElsewhere(answers);
  const money = useMoney();
  // Kept until the trip is made, so pressing again after a lost answer finds the trip the first press made.
  const [requestId] = useState(newRequestId);
  useEffect(() => {
    // Whatever they told the welcome page on the way in, if it hasn't become a trip.
    const waiting = waitingAnswers();
    setAnswers(waiting);
    const kept = waiting ?? EMPTY_DRAFT;
    const from = new URLSearchParams(window.location.search).get("seed") === "1" ? loadSeed() : null;
    setSeed(from);
    setDraft(from ? { ...kept, places: from.cities.slice(0, MAX_PLACES).map((city) => ({ kind: "city", city })), shape: null } : kept);
  }, []);
  const ideas = seed ? ideasFrom(seed) : null;
  // Set from the press until the page changes, or the trip isn't made: a second press sends nothing.
  const sent = useRef(false);
  const create = useMutation({
    mutationFn: async () => {
      const body = tripBody(signupTripDraft(draft, localToday(), { taste: answeredTaste(taste.data), seed }));
      const first = answers && !usedFor ? answers : null;
      const send = () => call(endpoints.trips.create, { body: { ...body, requestId: first ? answersRequestId(first) : requestId } });
      if (!first) return { body, id: (await send()).id, liked: [] };
      const result = await makeFirstTrip(first, send);
      // Ideas liked in the homepage's demo become votes, once setup has brought the city's ideas in.
      return result.outcome === "made" ? { body, id: result.trip.id, liked: draftIdeas({ places: draft.places, ideas: first.ideas }) } : null;
    },
    onSuccess: (made) => {
      if (!made) {
        // Another tab got there first, which the note over the questions now says.
        sent.current = false;
        refreshAfter(qc, { kind: "tripList" });
        return;
      }
      const { body, id, liked } = made;
      countStep("draft_made");
      saveLikedIdeas(id, liked);
      if (ideas) savePendingIdeas(id, ideas);
      if (seed) clearSeed();
      seedNewTrip(qc, id, body, me);
      router.replace(`/trips/${id}/setup`);
      refreshAfter(qc, { kind: "tripList" });
    },
    onError: () => {
      sent.current = false;
    },
  });
  // Until the setup page opens, not just until the API answers.
  const making = create.isPending || Boolean(create.data);
  return (
    <main className="flex min-h-svh flex-col bg-black">
      {seed ? (
        <p className="bg-black px-4 py-2.5 text-center text-sm text-[#d4d4d4]" role="status" data-testid="seed-banner">
          Started from your link. {ideas ? seedPlacesLine(ideas) : "Check the cities, then pick your dates."}
        </p>
      ) : null}
      {usedFor && !making ? (
        <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 bg-black px-4 py-2.5 text-sm text-[#d4d4d4]" role="status" data-testid="answers-used">
          <p>I already made a trip from these answers in another tab. I&apos;ve kept them here, in case you want a second trip.</p>
          <ButtonLink href={`/trips/${usedFor}`} size="sm">
            Open that trip
          </ButtonLink>
        </div>
      ) : null}
      <TripQuestions
        step={step}
        onStep={(to) => (to < 0 ? router.push("/") : setStep(to))}
        draft={draft}
        update={(patch) => setDraft((d) => ({ ...d, ...patch }))}
        suggestedNights={seedNights(seed)}
        money={money.cad}
        onDone={() => {
          if (sent.current) return;
          sent.current = true;
          create.mutate();
        }}
        doneLabel={usedFor ? "Make another trip" : "Draft our route"}
        busy={making}
        error={create.error ? create.error.message : null}
      />
    </main>
  );
}
