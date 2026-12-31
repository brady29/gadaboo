"use client";

import { MIN_AGE, TERMS_VERSION, type Me } from "@gadaboo/contracts";
import { DeleteAccount } from "./profile-settings";
import { useState, type ReactNode } from "react";
import { useAuth } from "@/lib/auth";
import { allowClips, useClipsAllowed } from "@/lib/clip-consent";
import { answeredTaste, useMyTaste, useSaveTaste } from "@/lib/taste-quiz";
import { Button, ErrorNote } from "./ui";

const LINK = "underline underline-offset-2";
/** In a new tab, so reading them doesn't lose what someone was doing. */
const Terms = () => (
  <a href="/terms" target="_blank" rel="noreferrer" className={LINK}>
    terms
  </a>
);
const Privacy = ({ children = "privacy policy" }: { children?: ReactNode }) => (
  <a href="/privacy" target="_blank" rel="noreferrer" className={LINK}>
    {children}
  </a>
);

/** Beside every button that starts a guest: pressing it is agreeing, and is recorded as that. */
export function GuestAgreement({ className = "text-xs text-ink-faint" }: { className?: string }) {
  return (
    <p className={className} data-testid="guest-agreement">
      By starting, you confirm you&apos;re {MIN_AGE} or over and agree to the <Terms />. The <Privacy /> says what I keep and who else handles it.
    </p>
  );
}

/** Under a sign-up button, before the sign-in provider asks for an email address. The agreement itself comes after. */
export function SignUpNotice() {
  return (
    <p className="text-center text-xs text-ink-faint">
      For people {MIN_AGE} and over. See the <Terms /> and <Privacy />.
    </p>
  );
}

/**
 * Whether to ask before the app opens. Not the read-only demo, which keeps nothing; not offline, when the answer
 * couldn't be saved; and not where the API is older than this and doesn't say (agreedVersion undefined).
 */
export function needsAgreement(me: Me | null, offline: boolean): boolean {
  return Boolean(me && !me.isDemo && !offline && me.agreedVersion !== undefined && me.agreedVersion !== TERMS_VERSION);
}

/** Pages anyone may read, agreed or not: the ones being agreed to above all. */
const OPEN = ["/terms", "/privacy", "/support", "/about", "/changelog", "/guide", "/guides", "/places", "/compare", "/data"];
export const readableBeforeAgreeing = (path: string) => OPEN.some((p) => path === p || path.startsWith(`${p}/`));

/** Shown once in place of the app: after signing up, and again when the terms change. */
export function AgreementGate() {
  const { me, agree, signOut } = useAuth();
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const again = Boolean(me?.agreedVersion);
  return (
    <main className="mx-auto max-w-lg px-4 py-10 sm:py-16" data-testid="agreement">
      <form
        className="space-y-4 rounded-2xl border border-line bg-card p-5 sm:p-6"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!checked || busy) return;
          setBusy(true);
          setError(null);
          try {
            await agree();
          } catch (err) {
            setError(err);
            setBusy(false);
          }
        }}
      >
        <h1 className="title text-2xl font-semibold">{again ? "The terms have changed" : "Before you start"}</h1>
        <p className="text-sm text-ink-soft">{again ? "Here's the short version. Please read them again before you carry on." : "Here's the short version of what happens to your information."}</p>
        <ul className="list-disc space-y-2 pl-5 text-sm">
          <li>I keep your name, email address and what you add to trips, so your group can plan together.</li>
          <li>People on a trip see most of what&apos;s on it. A few things are only yours, such as food notes and your spending limit.</li>
          <li>When you use an AI feature, what it needs goes to Google or Anthropic to be read: your question, trip details, or the file or photo you sent.</li>
          <li>The companies that run the site for me are mostly in the United States, so your information is stored and handled there.</li>
          <li>I don&apos;t sell your information or show ads.</li>
        </ul>
        <label className="flex items-start gap-3 rounded-xl border border-line p-3 text-sm">
          <input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-ink" data-testid="agreement-check" />
          <span>
            I&apos;m {MIN_AGE} or over, I agree to the <Terms />, and I&apos;ve read the <Privacy />.
          </span>
        </label>
        {error ? <ErrorNote error={error} /> : null}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" variant="primary" disabled={!checked || busy} data-testid="agreement-continue">
            {busy ? "Saving…" : "Continue"}
          </Button>
          <Button variant="ghost" onClick={() => void signOut()} disabled={busy}>
            Sign out
          </Button>
        </div>
        <p className="text-xs text-ink-faint">
          Don&apos;t want to agree? Sign out, or delete your account below.
        </p>
      </form>
      <div className="mt-4">
        <DeleteAccount />
      </div>
    </main>
  );
}

/** On the account page: what someone has said yes to, and how to take it back. */
export function PrivacyChoices() {
  const { me } = useAuth();
  const clips = useClipsAllowed();
  const taste = answeredTaste(useMyTaste().data);
  const save = useSaveTaste();
  const food = Boolean(taste && (taste.diet.length || taste.allergies));
  return (
    <section className="space-y-3 rounded-2xl border border-line bg-card p-4" aria-labelledby="privacy-choices" data-testid="privacy-choices">
      <h2 id="privacy-choices" className="title text-lg font-semibold">
        Privacy choices
      </h2>
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
        <div className="min-w-0 flex-1">
          <div className="font-medium">Clips from YouTube, TikTok and Instagram</div>
          <p className="text-ink-soft">{clips ? "They play on this device. Those companies can see your visit and set cookies." : "Off on this device. I'll ask before the first one plays."}</p>
        </div>
        <Button size="sm" onClick={() => allowClips(!clips)} data-testid="choice-clips">
          {clips ? "Turn off" : "Turn on"}
        </Button>
      </div>
      {taste && food ? (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3 text-sm">
          <div className="min-w-0 flex-1">
            <div className="font-medium">Food notes</div>
            <p className="text-ink-soft">What you don&apos;t eat and your allergies. Without them I can&apos;t warn you about a dish.</p>
          </div>
          <Button
            size="sm"
            disabled={save.isPending}
            onClick={() => save.mutate({ ...taste, persona: taste.personaBy === "you" ? taste.persona : null, diet: [], allergies: "", foodConsent: false })}
            data-testid="choice-food"
          >
            {save.isPending ? "Deleting…" : "Delete them"}
          </Button>
        </div>
      ) : null}
      {save.error ? <ErrorNote error={save.error} /> : null}
      <p className="border-t border-line pt-3 text-xs text-ink-faint">
        {me?.agreedVersion ? `You agreed to the terms dated ${me.agreedVersion}. ` : ""}
        Read the <Terms /> and the <Privacy />. Location, camera, microphone and push notifications are switched off in your browser&apos;s or phone&apos;s settings.
      </p>
    </section>
  );
}
