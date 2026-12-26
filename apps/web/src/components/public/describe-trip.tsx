"use client";

import { useRef, useState } from "react";
import { draftFromWords } from "@/lib/describe-trip";
import { loadAirportBook } from "@/lib/home-airports";
import { EMPTY_DRAFT, hasAnswers, loadDraft, saveDraft } from "@/lib/signup-draft";
import { GuestAgreement } from "../agreement";
import { Button } from "../ui";

/** "Describe your trip": hands the words to `onRead` where Gadaboo can read them, else fills in the questions and opens them. */
export function DescribeTrip({ onRead, onStart }: { onRead?: (text: string) => void; onStart: () => void }) {
  // Left to the browser, so words typed before the page has finished loading are kept.
  const box = useRef<HTMLTextAreaElement>(null);
  const [busy, setBusy] = useState(false);
  return (
    <section aria-labelledby="describe-title" className="mx-auto w-full max-w-[96rem] px-4 pt-14 sm:px-6 sm:pt-20">
      <form
        className="grid gap-x-16 gap-y-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,8fr)] lg:items-end"
        data-testid="describe-trip"
        onSubmit={async (e) => {
          e.preventDefault();
          const text = box.current?.value.trim() ?? "";
          if (busy) return;
          if (!text) return box.current?.focus();
          if (onRead) return onRead(text);
          setBusy(true);
          try {
            const draft = draftFromWords(loadDraft() ?? EMPTY_DRAFT, await loadAirportBook(), text);
            if (hasAnswers(draft)) saveDraft(draft);
          } catch {
            /* the city list didn't load: the questions open without it */
          }
          setBusy(false);
          onStart();
        }}
      >
        <div>
          <h2 id="describe-title" className="title text-3xl leading-none text-ink sm:text-4xl">Already have an idea?</h2>
          <p className="mt-3 max-w-md text-ink-soft">
            {onRead ? "Write it the way you'd text it, or paste a link. Gadaboo finds the places, and you check the trip before it's planned." : "Write it the way you'd text it. The places and the group size go into the questions for you."}
          </p>
        </div>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="min-w-0 flex-1">
            <label htmlFor="describe-text" className="mb-1.5 block text-sm font-semibold text-ink">Describe your trip</label>
            <textarea
              id="describe-text"
              rows={2}
              maxLength={4000}
              ref={box}
              required
              placeholder="Ten days in Portugal for 6 friends: Lisbon, Porto and a beach"
              className="block w-full resize-y rounded-lg border border-line bg-card px-3 py-2.5 text-base text-ink placeholder:text-ink-faint focus:border-ink-soft"
            />
            {onRead ? <GuestAgreement className="mt-2 text-xs text-ink-soft" /> : null}
          </div>
          <Button type="submit" variant="primary" className="h-12 shrink-0 px-6 !text-base" disabled={busy}>
            {busy ? "Reading it…" : "Plan this"}
          </Button>
        </div>
      </form>
    </section>
  );
}
