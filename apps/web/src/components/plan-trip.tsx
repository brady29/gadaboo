"use client";

import type { SeedResult } from "@gadaboo/contracts";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { localToday } from "@/lib/local-date";
import { signupTripDraft, tripBody } from "@/lib/new-trip";
import { refreshAfter } from "@/lib/query-keys";
import { clearSeed, ideasFrom, loadSeed, savePendingIdeas, seedPlacesLine } from "@/lib/seed";
import { clearDraft, EMPTY_DRAFT, loadDraft, MAX_PLACES, type SignupDraft } from "@/lib/signup-draft";
import { answeredTaste, useMyTaste } from "@/lib/taste-quiz";
import { usePageTitle } from "@/lib/title";
import { seedNewTrip } from "./first-trip";
import { TripQuestions } from "./trip-questions";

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
  useEffect(() => {
    // Whatever they told the welcome page on the way in, if it hasn't become a trip.
    const kept = loadDraft() ?? EMPTY_DRAFT;
    const from = new URLSearchParams(window.location.search).get("seed") === "1" ? loadSeed() : null;
    setSeed(from);
    setDraft(from ? { ...kept, places: from.cities.slice(0, MAX_PLACES).map((city) => ({ kind: "city", city })), shape: null } : kept);
  }, []);
  const ideas = seed ? ideasFrom(seed) : null;
  const create = useMutation({
    mutationFn: async () => {
      const body = tripBody(signupTripDraft(draft, localToday(), { taste: answeredTaste(taste.data), seed }));
      return { body, id: (await api<{ id: string }>("/trips", { method: "POST", body })).id };
    },
    onSuccess: ({ body, id }) => {
      if (ideas) savePendingIdeas(id, ideas);
      if (seed) clearSeed();
      clearDraft();
      seedNewTrip(qc, id, body, me);
      router.replace(`/trips/${id}/setup`);
      refreshAfter(qc, { kind: "tripList" });
    },
  });
  return (
    <main className="flex min-h-svh flex-col bg-black">
      {seed ? (
        <p className="bg-black px-4 py-2.5 text-center text-sm text-[#d4d4d4]" role="status" data-testid="seed-banner">
          Started from your link. {ideas ? seedPlacesLine(ideas) : "Check the cities, then pick your dates."}
        </p>
      ) : null}
      <TripQuestions
        step={step}
        onStep={(to) => (to < 0 ? router.push("/") : setStep(to))}
        draft={draft}
        update={(patch) => setDraft((d) => ({ ...d, ...patch }))}
        onDone={() => create.mutate()}
        doneLabel="Draft our route"
        // Until the setup page opens, not just until the API answers.
        busy={create.isPending || create.isSuccess}
        error={create.error ? create.error.message : null}
      />
    </main>
  );
}
