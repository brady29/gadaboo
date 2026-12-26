"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { EMPTY_DRAFT, loadDraft, saveDraft, type SignupDraft } from "@/lib/signup-draft";
import { usePageTitle } from "@/lib/title";
import { SIGNUP_STEPS } from "./signup-steps";
import { TripQuestions } from "./trip-questions";
import { TryIt } from "./try-it";

/** The sign-up answers, kept on this device as they are given, and read back when the page opens again. */
function useSignupDraft(): [SignupDraft, (patch: Partial<SignupDraft>) => void] {
  const [draft, setDraft] = useState<SignupDraft>(EMPTY_DRAFT);
  const changed = useRef(false);
  useEffect(() => {
    const kept = loadDraft();
    if (kept) setDraft(kept);
  }, []);
  useEffect(() => {
    if (changed.current) saveDraft(draft);
  }, [draft]);
  const update = (patch: Partial<SignupDraft>) => {
    changed.current = true;
    setDraft((d) => ({ ...d, ...patch }));
  };
  return [draft, update];
}

/** The one thing to press, at the top of the page and again at its foot. It opens the first question. */
const START = "Draft our route";

/** The first screen: what Gadaboo does, what it costs, one button, and one big photo. */
function Hero({ onStart }: { onStart: () => void }) {
  return (
    <section className="flex flex-col bg-[#ffc71f] text-[#0a0a0a] lg:min-h-[calc(100svh-3.25rem)]" aria-label="Gadaboo">
      <div className="mx-auto w-full max-w-[96rem] px-4 pb-8 pt-6 sm:px-6 lg:pb-8 lg:pt-8">
        {/* One line right across the page on a wide screen; as big as the longest word allows on a phone. */}
        <h1 className="text-[clamp(3.25rem,17vw,7rem)] font-bold leading-[0.96] tracking-[-0.04em] lg:whitespace-nowrap lg:text-[min(calc((100vw-3rem)/11.05),8.4rem)]">
          Plan a group trip together
        </h1>
        <div className="mt-6 flex flex-col gap-6 lg:mt-5 lg:flex-row lg:items-center lg:justify-between lg:gap-12">
          <p className="max-w-md text-lg leading-snug lg:text-xl lg:leading-snug">Gadaboo drafts the route. Your group votes on what to do and splits the costs.</p>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-3 lg:shrink-0 lg:flex-row-reverse">
            <button
              type="button"
              onClick={onStart}
              className="h-14 rounded-lg bg-[#0a0a0a] px-7 text-lg font-semibold text-white transition-[background-color,transform] duration-150 hover:bg-[#2a2a2a] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0a0a0a] active:scale-[0.98]"
              data-testid="welcome-start"
            >
              {START}
            </button>
            <p className="text-base leading-snug lg:text-right" data-testid="welcome-price">
              <b className="font-semibold">Free for the whole group</b>
              <br />
              Five questions, then an account
            </p>
          </div>
        </div>
      </div>
      <figure className="relative aspect-[5/4] w-full overflow-hidden sm:aspect-[16/9] lg:aspect-auto lg:min-h-[26rem] lg:flex-1">
        <img
          src="/photos/glenfinnan-train.webp"
          srcSet="/photos/glenfinnan-train-960.webp 960w, /photos/glenfinnan-train.webp 2400w"
          sizes="100vw"
          width={2400}
          height={1795}
          alt="A steam train full of passengers rounding a curve below the Glenfinnan Viaduct in the Scottish Highlands"
          fetchPriority="high"
          className="absolute inset-0 h-full w-full object-cover object-[70%_88%]"
        />
        <figcaption className="absolute bottom-0 left-0 bg-[#0a0a0a] px-3 py-1.5 text-xs text-white">
          Glenfinnan, Scotland. Photo:{" "}
          <a href="https://commons.wikimedia.org/wiki/File:Jacobite_on_Glenfinnan_Viaduct_2_20211024.jpg" className="underline underline-offset-2">
            Daniel Kraft
          </a>
          ,{" "}
          <a href="https://creativecommons.org/licenses/by-sa/3.0/" className="underline underline-offset-2">
            CC BY-SA 3.0
          </a>
        </figcaption>
      </figure>
    </section>
  );
}

/**
 * The welcome page for someone signed out. It opens on a plain pitch with one button; the button starts a sign-up in
 * five questions, asked over a globe in a starfield. The first asks where they are based, and the globe
 * comes round to that city. The route it flies is the group's own: each place picked is flown to, the camera riding the
 * plane, then the flight home while the dates are asked. At the end the camera pulls back to show the whole trip, and
 * the last step makes the account (the card passed
 * in as `children`). The answers wait on this device; once they are in, Gadaboo makes the first trip from them and
 * starts planning it, before there is even an account when it can (lib/early-trip).
 *
 * A link to #sign-in (the menu's, where there is no sign-in service to open) goes straight to the account.
 */
export function Welcome({
  children,
  onAnswered,
}: {
  children: ReactNode;
  /** Every question is answered and the account is next: starts the trip early. Says whether it is being planned. */
  onAnswered?: (draft: SignupDraft) => Promise<boolean>;
}) {
  usePageTitle("Plan a group trip together");
  /** The question being asked, or null on the opening pitch. */
  const [step, setStep] = useState<number | null>(null);
  const [draft, update] = useSignupDraft();
  /** The trip is being planned already, while they make the account. */
  const [planning, setPlanning] = useState(false);
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const open = () => {
      if (window.location.hash !== "#sign-in") return;
      // Dropped from the address, so pressing the same link again still counts.
      window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
      setStep(SIGNUP_STEPS - 1);
    };
    open();
    window.addEventListener("hashchange", open);
    return () => window.removeEventListener("hashchange", open);
  }, []);
  // Starting from the foot of the page: bring the question into view.
  const start = () => {
    setStep(0);
    const y = top.current?.getBoundingClientRect().top ?? 0;
    if (y < 0) window.scrollBy({ top: y, behavior: "auto" });
  };
  return (
    <main className="pb-10">
      <div ref={top}>
        {step === null ? (
          <Hero onStart={start} />
        ) : (
          <TripQuestions
            step={step}
            onStep={(to) => setStep(to < 0 ? null : Math.min(SIGNUP_STEPS - 1, to))}
            draft={draft}
            update={update}
            planning={planning}
            onDone={() => {
              setStep(SIGNUP_STEPS - 1);
              setPlanning(false);
              update({ finished: true });
              void onAnswered?.(draft).then(setPlanning);
            }}
          >
            {children}
          </TripQuestions>
        )}
      </div>

      <TryIt startLabel={START} onStart={start} />

      <footer className="mx-4 mt-20 flex max-w-[93rem] flex-wrap items-baseline justify-between gap-x-8 gap-y-3 border-t border-line pt-6 text-sm text-ink-soft sm:mx-6 min-[96rem]:mx-auto">
        <p>
          Made by{" "}
          <a href="https://github.com/brady29" className="font-semibold text-ink underline underline-offset-4">
            Brady Walintschek
          </a>
          , first for one group&apos;s month-long trip.
        </p>
        <Link href="/data" className="underline underline-offset-4 hover:text-ink">
          Where the places come from
        </Link>
      </footer>
    </main>
  );
}
