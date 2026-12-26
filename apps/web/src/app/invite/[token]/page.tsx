"use client";

import { endpoints, hasRole, type InvitePreview, type Role } from "@gadaboo/contracts";
import { shortDate } from "@gadaboo/rules";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Photo } from "@/components/photo";
import { BoardHeader, RequireAuth } from "@/components/shell";
import { Button, ButtonLink, ErrorNote, Spinner } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { call } from "@/lib/call";
import { keys, useTrips } from "@/lib/queries";
import { refreshAfter } from "@/lib/query-keys";

/** What each role can do, as the person joining would say it. */
const CAN: Record<Role, string> = {
  viewer: "you can look around, vote and comment",
  editor: "you can change the plan, vote and comment",
  owner: "you can change everything, and invite or remove people",
};
const a = (role: Role) => (role === "viewer" ? "a" : "an");

const FIRST_IDEAS = 3;
type InviteVotes = Record<string, 1 | -1>;
const votesKey = (token: string) => `gadaboo.invite-votes.${token}`;
/** Votes made before joining, kept in this browser only: signing in leaves the page and comes back. */
function readVotes(token: string): InviteVotes {
  try {
    const kept = JSON.parse(window.localStorage.getItem(votesKey(token)) ?? "{}") as Record<string, unknown>;
    return Object.fromEntries(Object.entries(kept).filter((e): e is [string, 1 | -1] => e[1] === 1 || e[1] === -1).slice(0, 40));
  } catch {
    return {};
  }
}
function forgetVotes(token: string) {
  try {
    window.localStorage.removeItem(votesKey(token));
  } catch {
    /* storage is off: nothing was kept */
  }
}

/** A few of the trip's ideas to say yes or no to before making an account. They count once the person joins. */
function TryVoting({ token }: { token: string }) {
  const ideas = useQuery({ queryKey: keys.inviteIdeas(token), queryFn: () => call(endpoints.trips.inviteIdeas, { params: { token } }), retry: false });
  const [votes, setVotes] = useState<InviteVotes>({});
  // A few at first, so joining is still in reach below them on a phone.
  const [all, setAll] = useState(false);
  useEffect(() => setVotes(readVotes(token)), [token]);
  const vote = (id: string, value: 1 | -1) => {
    const next = { ...votes };
    if (next[id] === value) delete next[id];
    else next[id] = value;
    setVotes(next);
    try {
      window.localStorage.setItem(votesKey(token), JSON.stringify(next));
    } catch {
      /* storage is off: the votes last as long as the page */
    }
  };
  if (!ideas.data?.length) return null;
  const n = Object.keys(votes).length;
  return (
    <section className="space-y-3" aria-labelledby="invite-ideas" data-testid="invite-ideas">
      <div>
        <h2 id="invite-ideas" className="title text-lg font-semibold">
          What do you fancy?
        </h2>
        <p className="mt-0.5 text-sm text-ink-soft">
          {n ? `${n} vote${n === 1 ? "" : "s"} so far. They count as soon as you join.` : "Say yes or no to a few of the group's ideas. Your votes count as soon as you join."}
        </p>
      </div>
      <ul className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2">
        {(all ? ideas.data : ideas.data.slice(0, FIRST_IDEAS)).map((i) => (
          <li key={i.id} className="overflow-hidden rounded-xl border border-line bg-card" data-testid="invite-idea">
            {i.cover ? <Photo cover={i.cover} aspect="16/9" alt="" sizes="(min-width: 420px) 280px, 100vw" /> : null}
            <div className="p-3">
              <div className="text-xs text-ink-faint">{i.cityName}</div>
              <div className="text-sm font-semibold leading-snug">{i.title}</div>
              {i.summary ? <p className="mt-1 line-clamp-2 text-xs text-ink-soft">{i.summary}</p> : null}
              <div className="mt-2 flex gap-1.5" role="group" aria-label={`Your vote on ${i.title}`}>
                <Button size="sm" aria-pressed={votes[i.id] === 1} className={votes[i.id] === 1 ? "border-ink! bg-accent/30" : ""} onClick={() => vote(i.id, 1)}>
                  Yes
                </Button>
                <Button size="sm" aria-pressed={votes[i.id] === -1} className={votes[i.id] === -1 ? "border-ink! bg-paper-2" : ""} onClick={() => vote(i.id, -1)}>
                  No
                </Button>
              </div>
            </div>
          </li>
        ))}
      </ul>
      {!all && ideas.data.length > FIRST_IDEAS ? (
        <Button size="sm" onClick={() => setAll(true)}>
          {ideas.data.length - FIRST_IDEAS} more idea{ideas.data.length === FIRST_IDEAS + 1 ? "" : "s"}
        </Button>
      ) : null}
    </section>
  );
}

function Accept({ token, preview }: { token: string; preview: InvitePreview }) {
  const router = useRouter();
  const qc = useQueryClient();
  // Whether this person is on the trip already (people open their own invite link to see that it works).
  const mine = useTrips().data?.find((t) => t.id === preview.trip.id);
  const accept = useMutation({
    // With any votes made on this page before signing in.
    mutationFn: () =>
      call(endpoints.trips.acceptInvite, {
        params: { token },
        body: { votes: Object.entries(readVotes(token)).map(([activityId, value]) => ({ activityId, value })) },
      }),
    // Someone new gets a welcome on the trip's home page; someone who was on it already just goes there.
    onSuccess: ({ tripId }) => {
      forgetVotes(token);
      // The list of trips now has one more in it.
      refreshAfter(qc, { kind: "tripList" });
      router.replace(`/trips/${tripId}${mine ? "" : "?welcome=1"}`);
    },
  });
  if (mine && hasRole(mine.role, preview.role)) {
    return (
      <div className="space-y-3" data-testid="invite-already">
        <p className="text-sm text-ink-soft">
          You&apos;re already on this trip as {a(mine.role)} <strong className="text-ink">{mine.role}</strong>, so there&apos;s nothing to join. Send this link
          to the people you want to bring along.
        </p>
        <ButtonLink href={`/trips/${preview.trip.id}`} variant="primary">
          Open the trip
        </ButtonLink>
      </div>
    );
  }
  return (
    <div className="space-y-3">
      <Button variant="primary" onClick={() => accept.mutate()} disabled={accept.isPending || preview.expired}>
        {mine ? `Become ${a(preview.role)} ${preview.role}` : `Join as ${preview.role}`}
      </Button>
      {accept.error ? <ErrorNote error={accept.error} /> : null}
    </div>
  );
}

/** A token that won't decode is kept as it came, so the API answers that the link doesn't work. */
function decoded(raw: string) {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

export default function InvitePage() {
  // Next hands it over encoded, and call() encodes it again. A fixed token (SEED_OWNER_INVITE) can hold any character.
  const token = decoded(useParams<{ token: string }>().token);
  const preview = useQuery({ queryKey: keys.invite(token), queryFn: () => call(endpoints.trips.invitePreview, { params: { token } }) });
  return (
    <>
      <BoardHeader title={preview.data?.trip.name ?? "Invite"} doc={["Invite", preview.data?.trip.name]} width="max-w-xl" />
      <main className="mx-auto max-w-xl space-y-4 px-4 py-6 sm:px-6">
        {preview.isPending ? <Spinner /> : null}
        {preview.error instanceof ApiError && preview.error.status === 404 ? (
          <section className="rounded-2xl border border-line bg-card p-4 sm:p-5" data-testid="invite-gone">
            <p className="font-semibold">This invite link doesn&apos;t work any more</p>
            <p className="mt-1 text-sm text-ink-soft">It may have been used already or replaced. Ask whoever sent it for a new link. If you&apos;ve joined before, the trip is in My trips.</p>
            <Link href="/" className="mt-3 inline-flex h-10 items-center rounded-lg border border-line px-3.5 text-sm font-medium hover:border-ink-faint">
              Go to my trips
            </Link>
          </section>
        ) : preview.error ? (
          <ErrorNote error={preview.error} />
        ) : null}
        {preview.data ? (
          <section className="ticket grid grid-cols-[minmax(0,1fr)_auto]" aria-label="Your invite">
            <div className="space-y-3 p-4 sm:p-5">
              <div>
                <div className="text-xs text-ink-faint">Trip</div>
                <div className="text-lg font-semibold">{preview.data.trip.name}</div>
              </div>
              <p className="text-sm text-ink-soft">
                You&apos;ll join as {a(preview.data.role)} <strong className="text-ink">{preview.data.role}</strong>: {CAN[preview.data.role]}.
                {preview.data.expired ? " This link has expired; ask for a new one." : ""}
              </p>
              {/* For a friend who has never seen the app: what they are being invited to. */}
              <p className="text-xs text-ink-faint">
                I&apos;m Gadaboo. I help the group plan this trip together: the route, ideas to vote on, bookings and what it all costs.
              </p>
            </div>
            <div className="flex flex-col items-center justify-center border-l-2 border-dashed border-line px-4 text-center">
              <div className="text-xs text-ink-faint">Departs</div>
              <div className="font-mono text-lg font-semibold">{shortDate(preview.data.trip.startDate)}</div>
            </div>
          </section>
        ) : null}
        {preview.data && !preview.data.expired ? <TryVoting token={token} /> : null}
        {preview.data ? (
          <RequireAuth
            compact
            lead={
              <>
                New to Gadaboo? Create a free account, or sign in, and you&apos;ll come straight back here to join <b className="text-ink">{preview.data.trip.name}</b>.
              </>
            }
          >
            <Accept token={token} preview={preview.data} />
          </RequireAuth>
        ) : null}
      </main>
    </>
  );
}
