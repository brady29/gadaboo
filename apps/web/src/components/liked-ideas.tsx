"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { takeLikedIdeas, voteForLiked } from "@/lib/liked-ideas";
import { refreshAfter } from "@/lib/query-keys";
import type { DraftIdea } from "@/lib/signup-draft";
import { ErrorNote } from "./ui";

/** The ideas liked in the homepage's demo, voted for on the trip once its setup has run. Shows nothing without any. */
export function LikedIdeas({ tripId, ready }: { tripId: string; ready: boolean }) {
  const qc = useQueryClient();
  const started = useRef(false);
  const vote = useMutation({
    mutationFn: (ideas: DraftIdea[]) => voteForLiked(tripId, ideas),
    onSuccess: () => refreshAfter(qc, { kind: "idea", tripId }),
  });
  const { mutate } = vote;
  useEffect(() => {
    if (!ready || started.current) return;
    started.current = true;
    const ideas = takeLikedIdeas(tripId);
    if (ideas.length) mutate(ideas);
  }, [ready, tripId, mutate]);
  if (vote.isIdle) return null;
  if (vote.error) return <ErrorNote error={vote.error} />;
  return (
    <p role="status" className="rounded-xl border border-line bg-card px-4 py-3 text-sm" data-testid="liked-ideas">
      {vote.data === undefined ? (
        "Bringing over the ideas you liked…"
      ) : (
        <>
          {vote.data === 1 ? "The idea you liked is on the trip with your vote." : `The ${vote.data} ideas you liked are on the trip with your votes.`}{" "}
          <Link href={`/trips/${tripId}/swipe`} className="font-medium underline-offset-2 hover:underline">
            See the ideas
          </Link>
        </>
      )}
    </p>
  );
}
