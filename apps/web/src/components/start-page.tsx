"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { peekDescription, takeDescription } from "@/lib/describe-trip";
import { useAuth } from "@/lib/auth";
import { PublicFooter } from "./public/footer";
import { SeedStartForm } from "./seed-start";
import { BoardHeader } from "./shell";

/**
 * Start a trip from a link or a screenshot (spec feature 5). Open to everyone: someone signed out starts as a guest
 * when they press Start planning, then the new trip's questions open with what Gadaboo read.
 */
export function StartPage() {
  // The words from the homepage's "Describe your trip" box, if that is where they came from.
  const [words, setWords] = useState<string | null>(null);
  // They stay put until someone is signed in, because starting as a guest draws this page again (see SeedStartForm).
  const { status } = useAuth();
  const taken = useRef(false);
  useEffect(() => {
    if (taken.current || status === "loading") return;
    taken.current = status === "signedIn";
    const waiting = status === "signedIn" ? takeDescription() : peekDescription();
    if (waiting) setWords(waiting);
  }, [status]);
  return (
    <>
      <BoardHeader title="Start from a link or a screenshot" doc="Start from a link" width="max-w-2xl" />
      <main className="mx-auto max-w-2xl space-y-4 px-4 py-6 sm:px-6">
        <section className="ticket space-y-3 p-4 sm:p-5">
          <p className="text-sm text-ink-soft">Saw a place on TikTok or Instagram? Paste the link, or add a screenshot of the post or a PDF itinerary. Gadaboo finds the cities and places and sets up a trip around them.</p>
          <SeedStartForm key={words ? "described" : "empty"} initial={words ? { text: words } : undefined} auto={Boolean(words)} onCancel={() => history.back()} />
        </section>
        <p className="text-center text-sm text-ink-soft">
          Or{" "}
          <Link href="/" className="font-medium underline-offset-2 hover:underline">
            plan a trip from scratch
          </Link>
          .
        </p>
      </main>
      <PublicFooter width="max-w-2xl" />
    </>
  );
}
