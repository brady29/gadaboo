"use client";

import { DietFlags } from "@/components/taste-quiz";
import { endpoints, hasRole, MUST_DOS_PER_CITY, type ActivityPage, type LibraryActivity, type MediaItem, type RouteView } from "@gadaboo/contracts";
import { isFixedDate, shortDate, whenLabel } from "@gadaboo/rules";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState, type MutableRefObject, type PointerEvent as ReactPointerEvent } from "react";
import { createPortal } from "react-dom";
import { FeedPlayer, type FeedClip } from "@/components/feed-player";
import { GroupTaste } from "@/components/group-taste";
import { StarIcon, VetoIcon, XIcon } from "@/components/icons";
import { Flaps, RequireAuth } from "@/components/shell";
import { hasSound, MediaCredit, MediaProgress, SoundButton, SwipeMedia, TapWindow, type ClipSound } from "@/components/swipe-media";
import { Button, ErrorNote, Spinner } from "@/components/ui";
import { call } from "@/lib/call";
import { useAuth } from "@/lib/auth";
import { useDialogFocus } from "@/lib/focus";
import { dragMedia, swipeMedia, useMedia } from "@/lib/media";
import { useRoute, useTrip, useVote } from "@/lib/queries";
import { usePlanToggle } from "@/lib/route-save";
import { emptyFeed, feedStep, noVotes, savedVote, tally, toggleStrong, toggleVote, voteOn, votedSince, voteStep, voteWay, wantsMore, type FeedEvent, type FeedState, type Vote, type VoteEvent } from "@/lib/taste-feed";
import { usePageTitle } from "@/lib/title";

/** Room at the bottom of a card for the dots and the status line laid over it. */
const UNDER = "pb-[calc(3.25rem+env(safe-area-inset-bottom))]";
/** Room down the right of a card for the votes laid over it. */
const GUTTER = "pr-[4.25rem]";
/** A round button laid over the card. */
const ROUND = "pointer-events-auto grid shrink-0 place-items-center rounded-full backdrop-blur-sm transition disabled:cursor-not-allowed disabled:opacity-40";
const ROUND_DARK = `${ROUND} bg-black/55 text-white ring-1 ring-white/25 hover:bg-black/70`;
const PILL = "pointer-events-auto shrink-0 rounded-full px-3 py-1.5 text-xs font-medium";
const PILL_OFF = `${PILL} bg-black/55 text-white ring-1 ring-white/25 backdrop-blur-sm hover:bg-black/70`;
const PILL_ON = `${PILL} bg-white text-black`;

const PAGE = 30;
/** Cards this far from the one showing load their photos, so they are ready when scrolled to. */
const NEAR = 2;
/** How long a vote shows on its card before the feed goes on to the next place. */
const VOTE_SHOWS_MS = 350;
const PRICE: Record<string, string> = { free: "Free", $: "$", $$: "$$", $$$: "$$$" };
const BEST: Record<string, string> = { morning: "Best in the morning", afternoon: "Best in the afternoon", evening: "Best in the evening", night: "Best at night", any: "Good any time" };

/** Ideas this member hasn't voted on yet, across the whole trip or in one city. */
function fetchPage(tripId: string, city: string | null, offset: number): Promise<ActivityPage> {
  return call(endpoints.activities.page, { params: { id: tripId }, query: { unvoted: true, limit: PAGE, offset, sort: "relevance", city: city || undefined } });
}

function Chip({ children }: { children: React.ReactNode }) {
  return <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-xs text-white/90">{children}</span>;
}

function TallyLine({ ups, downs, planned }: { ups: number; downs: number; planned: number }) {
  return (
    <>
      <span data-testid="taste-tally">{ups + downs === 0 ? "Nobody has voted yet" : `${ups} up · ${downs} down`}</span>
      {planned ? <span className="text-ok">Planned on {planned} route{planned === 1 ? "" : "s"}</span> : null}
    </>
  );
}

/** An arrow like a forum's vote button: an outline until it is your vote, then filled. */
function VoteArrow({ down, on }: { down?: boolean; on: boolean }) {
  return (
    <svg viewBox="0 0 24 24" className={`h-6 w-6 ${down ? "rotate-180" : ""}`} aria-hidden>
      <path d="M12 3.5 3.5 12.5H8.5V20.5H15.5V12.5H20.5Z" fill={on ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
    </svg>
  );
}

/**
 * The votes laid down the right of a card: up, the score, down. Pressing your own vote again takes it back. Under
 * them, the star is a must do vote (three a city), which also plans the idea for members who can, and the last one is
 * the veto (one a trip), which keeps the idea out of the plan.
 */
function VoteRail({
  a,
  mine,
  score,
  ups,
  downs,
  onVote,
  planned,
  onMust,
  onVeto,
}: {
  a: LibraryActivity;
  mine: Vote;
  score: number;
  ups: number;
  downs: number;
  onVote: (pressed: 1 | -1) => void;
  planned: boolean;
  onMust: () => void;
  onVeto: () => void;
}) {
  const up = mine > 0;
  const down = mine < 0;
  const must = mine === 2 || planned;
  const veto = mine === -2;
  const tone = up ? "text-accent" : down ? "text-sky" : "text-white";
  return (
    <div
      className="absolute right-2 top-1/2 z-20 flex -translate-y-1/2 flex-col items-center rounded-full bg-black/50 px-0.5 py-1 ring-1 ring-white/15 backdrop-blur-sm"
      role="group"
      aria-label={`Votes for ${a.title}`}
      onPointerDown={(e) => e.stopPropagation()}
      data-testid="vote-rail"
    >
      <button
        type="button"
        onClick={() => onVote(1)}
        aria-label="Vote up"
        aria-pressed={up}
        title="Vote up (A)"
        className={`${ROUND} h-11 w-11 hover:bg-white/10 ${up ? "text-accent" : "text-white"}`}
        data-testid="vote-up"
      >
        <VoteArrow on={up} />
      </button>
      <span className={`min-w-[2.5rem] text-center font-mono text-sm font-semibold tabular-nums ${tone}`}>
        <span aria-hidden data-testid="vote-score">
          {score}
        </span>
        <span className="sr-only">
          Score {score}: {ups} up, {downs} down
        </span>
      </span>
      <button
        type="button"
        onClick={() => onVote(-1)}
        aria-label="Vote down"
        aria-pressed={down}
        title="Vote down (Z)"
        className={`${ROUND} h-11 w-11 hover:bg-white/10 ${down ? "text-sky" : "text-white"}`}
        data-testid="vote-down"
      >
        <VoteArrow down on={down} />
      </button>
      <span className="my-1 h-px w-6 bg-white/20" aria-hidden />
      <button
        type="button"
        onClick={onMust}
        aria-label={must ? "Must do. Press to take it back" : "Must do"}
        aria-pressed={must}
        title={must ? "Must do: press to take it back (M)" : `Must do: you have ${MUST_DOS_PER_CITY} in each city (M)`}
        className={`${ROUND} h-11 w-11 hover:bg-white/10`}
        data-testid="vote-must"
      >
        <StarIcon className={`h-6 w-6 text-mark-glow ${must ? "[&_path]:fill-current" : ""}`} />
      </button>
      <button
        type="button"
        onClick={onVeto}
        aria-label={veto ? "Your veto. Press to take it back" : "Veto"}
        aria-pressed={veto}
        title={veto ? "Your veto: press to take it back (X)" : "Veto: keeps it out of the plan. You have one for the whole trip (X)"}
        className={`${ROUND} h-11 w-11 hover:bg-white/10 ${veto ? "bg-stamp text-white" : "text-white/80"}`}
        data-testid="vote-veto"
      >
        <VetoIcon className="h-5 w-5" />
      </button>
    </div>
  );
}

/** What an idea is, laid over the bottom of its photos. */
function PhotoInfo({ a, ups, downs }: { a: LibraryActivity; ups: number; downs: number }) {
  const e = a.enrichment;
  return (
    <div className={`pointer-events-none absolute inset-x-0 bottom-0 z-10 bg-gradient-to-t from-black/90 via-black/60 to-transparent pl-5 pt-20 text-white ${GUTTER} ${UNDER}`}>
      <div className="flex items-baseline justify-between gap-3 text-xs text-white/75">
        <span className="">{a.cityName}</span>
        {a.category ? <span className="capitalize">{a.category.replace(/_/g, " ")}</span> : null}
      </div>
      <h2 className="title mt-1 text-2xl font-semibold leading-tight text-balance drop-shadow">{a.title}</h2>
      <DietFlags idea={{ title: a.title, category: a.category, tags: a.tags, text: e?.summary ?? null }} className="mt-1" />
      {isFixedDate(a.when) ? (
        <p className="mt-1 inline-flex items-center gap-1.5 text-sm text-amber">
          <StarIcon className="h-4 w-4" /> {whenLabel(a.when)}
        </p>
      ) : null}
      {e?.summary ? (
        <p className="mt-1.5 line-clamp-3 text-[14px] leading-snug text-white/90">
          {e.summary}
          {e.summaryAi && e.aiLabel ? <span className="ml-1 text-[10px] text-white/60">({e.aiLabel})</span> : null}
        </p>
      ) : null}
      <div className="mt-2 flex flex-wrap gap-1.5 text-[11px]">
        {e?.durationMin ? <span className="rounded-full bg-white/15 px-2 py-0.5">About {e.durationMin >= 90 ? `${Math.round(e.durationMin / 60)} h` : `${e.durationMin} min`}</span> : null}
        {e?.priceLevel ? <span className="rounded-full bg-white/15 px-2 py-0.5">{PRICE[e.priceLevel] ?? e.priceLevel}</span> : null}
        {e?.bestTime ? <span className="rounded-full bg-white/15 px-2 py-0.5">{BEST[e.bestTime] ?? e.bestTime}</span> : null}
        {a.tags.slice(0, 3).map((t) => (
          <span key={t} className="rounded-full bg-white/15 px-2 py-0.5">
            #{t}
          </span>
        ))}
      </div>
      <div className="mt-2 flex items-center justify-between text-xs text-white/75">
        <TallyLine ups={ups} downs={downs} planned={a.plannedIn.length} />
      </div>
    </div>
  );
}

/** An idea with no photos, as a postcard on the dark board: the city, what it is, and what the group thinks so far. */
function Postcard({ a, stamp, ups, downs }: { a: LibraryActivity; stamp?: string; ups: number; downs: number }) {
  const e = a.enrichment;
  return (
    <div className={`flex h-full flex-col gap-3 overflow-hidden pl-5 pt-16 text-white ${GUTTER} ${UNDER}`}>
      <div className="flex items-start justify-between gap-3">
        <span className="text-lg" aria-hidden>
          <Flaps text={a.cityCode} />
        </span>
        <span className="text-right text-xs text-white/65">
          {a.cityName}
          {a.category ? <span className="block capitalize">{a.category.replace(/_/g, " ")}</span> : null}
        </span>
      </div>
      <h2 className="title text-2xl font-semibold leading-tight text-balance">{a.title}</h2>
      <DietFlags idea={{ title: a.title, category: a.category, tags: a.tags, text: e?.summary ?? null }} />
      {isFixedDate(a.when) ? (
        <p className="inline-flex items-center gap-1.5 text-sm text-mark-glow">
          <StarIcon className="h-4 w-4" /> {whenLabel(a.when)}
        </p>
      ) : null}
      {e?.summary ? (
        <p className="text-[15px] leading-relaxed text-white/85">
          {e.summary}
          {e.summaryAi && e.aiLabel ? <span className="mt-1 block text-[11px] text-white/60">{e.aiLabel}</span> : null}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-1.5">
        {e?.durationMin ? <Chip>About {e.durationMin >= 90 ? `${Math.round(e.durationMin / 60)} h` : `${e.durationMin} min`}</Chip> : null}
        {e?.priceLevel ? <Chip>{PRICE[e.priceLevel] ?? e.priceLevel}</Chip> : null}
        {e?.bestTime ? <Chip>{BEST[e.bestTime] ?? e.bestTime}</Chip> : null}
        {e?.indoor != null ? <Chip>{e.indoor ? "Indoors" : "Outdoors"}</Chip> : null}
        {(e?.goodFor ?? []).slice(0, 3).map((g) => (
          <Chip key={g}>Good for {String(g).replace(/_/g, " ")}</Chip>
        ))}
        {a.tags.map((t) => (
          <Chip key={t}>#{t}</Chip>
        ))}
      </div>
      {stamp ? (
        <div className="pointer-events-none mt-auto flex justify-end" aria-hidden>
          <svg viewBox="0 0 120 120" className="h-24 w-24 -rotate-12 text-mark-glow/80">
            <circle cx="60" cy="60" r="54" fill="none" stroke="currentColor" strokeWidth="3" strokeDasharray="5 3" />
            <circle cx="60" cy="60" r="42" fill="none" stroke="currentColor" strokeWidth="1.5" />
            <text x="60" y="56" textAnchor="middle" className="fill-current text-[15px] font-semibold">
              {a.cityName.length > 9 ? a.cityCode : a.cityName}
            </text>
            <text x="60" y="74" textAnchor="middle" className="fill-current text-xs">
              {stamp}
            </text>
          </svg>
        </div>
      ) : null}
      <div className={`${stamp ? "" : "mt-auto "}flex items-center justify-between border-t border-dashed border-white/25 pt-3 text-xs text-white/75`}>
        <TallyLine ups={ups} downs={downs} planned={a.plannedIn.length} />
      </div>
    </div>
  );
}

/** What the keyboard can do to the card showing: move through its photos, or pause or play its clip. */
interface CardControls {
  step: (by: 1 | -1) => void;
  tap: () => void;
}

/**
 * One idea, the height of the feed. Its photos and clips fill it and move sideways under a finger; up and down
 * belong to the feed, which scrolls on to the next idea. A touch that doesn't move is a tap, which pauses or plays
 * a clip.
 */
function FeedCard({
  tripId,
  a,
  active,
  near,
  next,
  sound,
  stuck,
  onClip,
  mine,
  onVote,
  planned,
  onMust,
  onVeto,
  stamp,
  controls,
  onStep,
}: {
  tripId: string;
  a: LibraryActivity;
  active: boolean;
  near: boolean;
  /** The card after the one showing: its clip is loaded ahead. */
  next: boolean;
  sound: ClipSound;
  /** The feed's YouTube player, on this card, needs a tap of its own. */
  stuck: boolean;
  /** Tells the feed which YouTube clip to play over this card while it is showing; null for none. */
  onClip: (clip: FeedClip | null) => void;
  mine: Vote;
  onVote: (pressed: 1 | -1) => void;
  planned: boolean;
  onMust: () => void;
  onVeto: () => void;
  stamp?: string;
  controls: MutableRefObject<CardControls | null>;
  /** A mouse dragged up or down moves the feed, as a finger does. */
  onStep: (by: 1 | -1) => void;
}) {
  const ref = useRef<HTMLElement>(null);
  const found = useMedia(tripId, near ? a.id : undefined);
  const [broken, setBroken] = useState<Set<number>>(new Set());
  const [index, setIndex] = useState(0);
  const [tap, setTap] = useState(0);
  const all = found.data ?? [];
  const media: MediaItem[] = all.filter((_, i) => !broken.has(i));
  const shown = Math.min(index, Math.max(0, media.length - 1));
  const { score, ups, downs } = tally(a, mine);

  const step = (by: 1 | -1) => setIndex(Math.min(Math.max(0, media.length - 1), Math.max(0, shown + by)));
  // The first touch while a clip waits for one to be heard turns its sound on (see useClipSound), and does no more.
  const press = () => {
    if (!(sound.blocked && hasSound(media[shown]))) setTap((n) => n + 1);
  };

  // The keys act on whichever card is showing, and on none while the closing card is.
  useEffect(() => {
    if (!active) return;
    const mine: CardControls = { step, tap: press };
    controls.current = mine;
    return () => {
      if (controls.current === mine) controls.current = null;
    };
  });

  const start = useRef<{ x: number; y: number; id: number; mouse: boolean } | null>(null);
  const [drag, setDrag] = useState<{ x: number; y: number; axis: "x" | "y" | null } | null>(null);
  const onDown = (e: ReactPointerEvent) => {
    if ((e.target as HTMLElement).closest("a, button")) return;
    const mouse = e.pointerType === "mouse";
    start.current = { x: e.clientX, y: e.clientY, id: e.pointerId, mouse };
    if (mouse) (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    setDrag({ x: 0, y: 0, axis: null });
  };
  const onMove = (e: ReactPointerEvent) => {
    if (!start.current || start.current.id !== e.pointerId) return;
    const x = e.clientX - start.current.x;
    const y = e.clientY - start.current.y;
    setDrag((d) => ({ x, y, axis: d?.axis ?? (Math.max(Math.abs(x), Math.abs(y)) < 8 ? null : Math.abs(x) >= Math.abs(y) ? "x" : "y") }));
  };
  const onUp = () => {
    const s = start.current;
    start.current = null;
    const d = drag;
    setDrag(null);
    if (!s || !d) return;
    if (d.axis === null) return press();
    if (d.axis === "x") return setIndex(swipeMedia(shown, media.length, d.x, ref.current?.offsetWidth ?? 360));
    if (s.mouse && Math.abs(d.y) > 60) onStep(d.y < 0 ? 1 : -1);
  };
  const dragX = drag?.axis === "x" ? dragMedia(shown, media.length, drag.x, ref.current?.offsetWidth ?? 360) : 0;
  const item = media[shown];
  const clip = active && item?.kind === "embed" && item.provider === "youtube" ? item : null;
  const dragging = drag?.axis === "x";
  useEffect(() => {
    if (clip) onClip({ id: a.id, item: clip, dragX, dragging, tap });
  }, [clip, a.id, dragX, dragging, tap, onClip]);
  useEffect(() => {
    if (clip) return () => onClip(null);
  }, [clip, onClip]);

  return (
    <article
      ref={ref}
      className="relative h-full w-full shrink-0 touch-pan-y snap-start snap-always overflow-hidden bg-board"
      aria-label={a.title}
      data-testid="taste-card"
      data-id={a.id}
      data-city={a.cityCode}
      data-active={active ? "" : undefined}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={() => {
        start.current = null;
        setDrag(null);
      }}
    >
      {near && item ? (
        <>
          <SwipeMedia
            items={media}
            index={shown}
            active={active}
            ready={next}
            shared
            sound={sound}
            axis="x"
            dragY={dragX}
            dragging={dragging}
            tap={tap}
            onBroken={(i) => setBroken((b) => new Set(b).add(all.indexOf(media[i]!)))}
          />
          {clip && stuck ? <TapWindow /> : null}
          <MediaProgress count={media.length} index={shown} onStep={step} />
          {active && hasSound(item) ? <SoundButton sound={sound} /> : null}
          {/* On the left, clear of the count and a clip's sound button on the right. */}
          <div className="absolute left-3 top-[calc(4.25rem+env(safe-area-inset-top))] z-10 flex max-w-[calc(100%-5rem)]">
            <MediaCredit item={item} />
          </div>
          <PhotoInfo a={a} ups={ups} downs={downs} />
        </>
      ) : (
        <Postcard a={a} stamp={stamp} ups={ups} downs={downs} />
      )}
      <VoteRail a={a} mine={mine} score={score} ups={ups} downs={downs} onVote={onVote} planned={planned} onMust={onMust} onVeto={onVeto} />
    </article>
  );
}

/** The group's taste charts, how the screen works and the way to the full list, in a panel over the feed. */
function TasteSheet({ tripId, onClose }: { tripId: string; onClose: () => void }) {
  const panel = useRef<HTMLDivElement>(null);
  useDialogFocus(panel, onClose);
  return (
    <div className="fixed inset-0 z-[55] flex justify-end" role="dialog" aria-modal="true" aria-label="Group taste" data-testid="taste-sheet">
      <button className="absolute inset-0 bg-black/60" aria-label="Close group taste" onClick={onClose} />
      <div ref={panel} tabIndex={-1} className="relative flex h-full w-full max-w-xl flex-col bg-paper text-ink shadow-2xl focus:outline-none">
        <div className="flex items-center justify-between gap-3 bg-board px-4 py-3 text-amber">
          <h2 className="text-base font-semibold">Group taste</h2>
          <button onClick={onClose} className="rounded p-1.5 hover:bg-board-3" aria-label="Close">
            <XIcon />
          </button>
        </div>
        <div className="flex-1 space-y-4 overflow-y-auto overscroll-contain p-4">
          <GroupTaste tripId={tripId} />
          <div className="space-y-2 rounded-2xl border border-line bg-card p-4 text-sm text-ink-soft">
            <h3 className="text-sm font-semibold text-ink">How it works</h3>
            <p>
              Scroll up and down through ideas from the whole trip, or pick a city at the top to see only its ideas. The arrows on the right vote an idea up or down and
              go on to the next one; scroll back and press your vote again to take it back. Swipe sideways for more photos and clips. Clips play with sound: tap one to pause
              or play it, or the speaker to turn sound off. The star is a must do: an up vote that also plans the idea on your route.
            </p>
            <p>Keys: ↑ ↓ or J K next and last idea, A vote up, Z vote down, ← → photos, M must do, Space pause or play.</p>
            <Link href={`/trips/${tripId}/library`} className="inline-block font-medium text-sky hover:underline">
              See all ideas
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * The feed's sound: on from the start. A browser allows none before the person has touched the page, so until then
 * clips play muted and the first tap or key turns their sound on. If it is refused even after that, it is off.
 */
function useClipSound(): ClipSound {
  const [on, setOn] = useState(true);
  const [blocked, setBlocked] = useState(() => navigator.userActivation?.hasBeenActive === false);
  const touched = useRef(false);
  useEffect(() => {
    if (!blocked) return;
    const onTouch = (e: Event) => {
      // The speaker does its own turning on.
      if ((e.target as Element | null)?.closest?.('[data-testid="clip-sound"]')) return;
      if (navigator.userActivation?.hasBeenActive === false) return;
      touched.current = true;
      // After the feed has had the key: changing the page while its listeners are being called can lose it.
      if (e.type === "keydown") setTimeout(() => setBlocked(false));
      else setBlocked(false);
    };
    window.addEventListener("pointerup", onTouch);
    window.addEventListener("keydown", onTouch);
    return () => {
      window.removeEventListener("pointerup", onTouch);
      window.removeEventListener("keydown", onTouch);
    };
  }, [blocked]);
  const refused = useCallback(() => {
    if (touched.current) setOn(false);
    else setBlocked(true);
  }, []);
  const heard = on && !blocked;
  const toggle = useCallback(() => {
    touched.current = true;
    setBlocked(false);
    setOn(!heard);
  }, [heard]);
  const touch = useCallback(() => {
    touched.current = true;
    setBlocked(false);
  }, []);
  return { on: heard, blocked: on && blocked, toggle, refused, touched: touch };
}

/** Whether the page is the one being looked at: clips have sound, so none may go on in a tab left behind. */
function usePageVisible(): boolean {
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const read = () => setVisible(document.visibilityState !== "hidden");
    read();
    document.addEventListener("visibilitychange", read);
    return () => document.removeEventListener("visibilitychange", read);
  }, []);
  return visible;
}

function Feed({ tripId, route }: { tripId: string; route: RouteView | undefined }) {
  const cities = useMemo(() => {
    const out: { code: string; name: string }[] = [];
    for (const s of route?.stops ?? []) if (!out.some((c) => c.code === s.city.code)) out.push({ code: s.city.code, name: s.city.name });
    return out;
  }, [route]);
  /** null is the whole trip, the default; a city code narrows the feed to that city. */
  const [city, setCity] = useState<string | null>(null);
  const cityName = cities.find((c) => c.code === city)?.name;
  // Which ideas are showing and which page to ask for next: see feedStep.
  const [feed, tell] = useReducer(feedStep<LibraryActivity> as (s: FeedState<LibraryActivity>, e: FeedEvent<LibraryActivity>) => FeedState<LibraryActivity>, undefined, emptyFeed<LibraryActivity>);
  const { items, loading, error, exhausted } = feed;
  /** This member's votes as they are on screen and on their way to the server: see voteStep. */
  const [votes, setVotes] = useState(noVotes);
  const [active, setActive] = useState(0);
  const [said, setSaid] = useState<string | null>(null);
  const [sheet, setSheet] = useState(false);
  const activeRef = useRef(active);
  activeRef.current = active;
  const feedRef = useRef<HTMLDivElement>(null);
  const controls = useRef<CardControls | null>(null);
  const sound = useClipSound();
  const visible = usePageVisible();
  const [clip, setClip] = useState<FeedClip | null>(null);
  const [stuck, setStuck] = useState(false);
  const vote = useVote();
  const plan = usePlanToggle(route?.route.id ?? "");
  // The demo account is read-only: voting works on screen, but nothing is sent.
  const demo = useAuth().me?.isDemo === true;
  const canPlan = Boolean(route && hasRole(route.role, "editor")) && !demo;
  const reduce = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

  const votesRef = useRef(votes);
  /** The move to the next place that a vote has set off. */
  const moveOn = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(moveOn.current), []);

  // A new filter starts the feed again from its first idea.
  useEffect(() => {
    clearTimeout(moveOn.current);
    tell({ type: "cityChanged", city });
    setActive(0);
    feedRef.current?.scrollTo({ top: 0 });
  }, [tripId, city]);

  // Ask for the page the feed wants. An answer to anything but its latest request is ignored there.
  const want = feed.fetch;
  useEffect(() => {
    if (!want) return;
    fetchPage(tripId, want.city, want.offset).then(
      (page) => tell({ type: "pageArrived", request: want.request, page, active: activeRef.current }),
      (error: unknown) => tell({ type: "pageFailed", request: want.request, error }),
    );
  }, [want, tripId]);

  // Where the feed should be once new ideas are on the page. A browser keeps a scroller snapped to the card it was
  // on when cards are added above it, which would leave the feed on the closing card; this puts it on the idea meant.
  useLayoutEffect(() => {
    const el = feedRef.current;
    if (feed.land === null || !el) return;
    el.scrollTop = feed.land * el.clientHeight;
    setActive(feed.land);
    // Only when the ideas change: feed.land belongs to the page that just arrived.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items]);

  // Keep a few ideas ready below the one showing. Ideas in the feed voted on since they loaded have left the
  // server's list of ones this member hasn't voted on.
  useEffect(() => {
    if (wantsMore(feed, active)) tell({ type: "moreWanted", votedSince: demo ? 0 : votedSince(feed.items, votesRef.current.shown) });
  }, [feed, active, demo]);

  // This screen takes the whole display, so the page behind it must not move; only the feed scrolls.
  useEffect(() => {
    const root = document.documentElement;
    const before = { overflow: root.style.overflow, overscroll: root.style.overscrollBehavior };
    root.style.overflow = "hidden";
    root.style.overscrollBehavior = "none";
    return () => {
      root.style.overflow = before.overflow;
      root.style.overscrollBehavior = before.overscroll;
    };
  }, []);

  const onScroll = () => {
    const el = feedRef.current;
    if (el && el.clientHeight) setActive(Math.round(el.scrollTop / el.clientHeight));
  };
  const goTo = useCallback(
    (i: number) => {
      const el = feedRef.current;
      if (!el) return;
      const last = items.length; // the closing card after the last idea
      el.scrollTo({ top: Math.max(0, Math.min(last, i)) * el.clientHeight, behavior: reduce ? "auto" : "smooth" });
    },
    [items.length, reduce],
  );

  // After a vote: on to the next place, once the vote has been seen, unless the person has already gone elsewhere.
  const goOn = (a: LibraryActivity) => {
    clearTimeout(moveOn.current);
    const i = items.findIndex((x) => x.id === a.id);
    moveOn.current = setTimeout(() => {
      if (activeRef.current !== i) return;
      // A vote pressed from the keyboard leaves its button focused: take the focus along, or the next press would
      // change the vote on the card left behind.
      const cards = feedRef.current?.children;
      const focused = document.activeElement as HTMLElement | null;
      if (focused && cards?.[i]?.contains(focused)) {
        const same = cards[i + 1]?.querySelector<HTMLElement>(`[data-testid="${focused.dataset.testid}"]`);
        if (same) same.focus({ preventScroll: true });
        else focused.blur();
      }
      goTo(i + 1);
    }, VOTE_SHOWS_MS);
  };

  const stopFor = (code: string) => route?.stops.find((s) => s.city.code === code);
  const stampFor = (code: string) => {
    const stop = stopFor(code);
    return stop ? `${shortDate(stop.arrive)}–${shortDate(stop.depart).replace(/^[A-Za-z]+ /, (m) => (shortDate(stop.arrive).startsWith(m) ? "" : m))}` : undefined;
  };
  const isPlanned = (a: LibraryActivity) => Boolean(stopFor(a.cityCode)?.planned.some((p) => p.id === a.id));
  const myVote = (a: LibraryActivity): Vote => voteOn(votes, a);

  /** What to do once a must do vote is accepted: plan the idea. */
  const afterVote = useRef(new Map<string, () => void>());

  // The queue decides what shows and what is sent; this sends it and reports back how it went.
  const onVotes = (e: VoteEvent) => {
    const [next, send] = voteStep(votesRef.current, e);
    votesRef.current = next;
    setVotes(next);
    if (!send) return;
    vote.mutateAsync({ activityId: send.id, value: voteWay(send.value), strong: Math.abs(send.value) === 2 }).then(
      () => {
        onVotes({ type: "settled", id: send.id });
        // A plain yes that was still on its way when must do was pressed isn't the vote the plan waits for.
        if (send.value !== 2) return;
        afterVote.current.get(send.id)?.();
        afterVote.current.delete(send.id);
      },
      () => {
        // Refused (their must dos in this city, or their veto, are used up): nothing is planned either.
        if (send.value === 2) afterVote.current.delete(send.id);
        onVotes({ type: "failed", id: send.id });
      },
    );
  };
  const castVote = (a: LibraryActivity, value: Vote) => onVotes({ type: "voted", id: a.id, value, saved: savedVote(a), send: !demo });
  const onVote = (a: LibraryActivity, pressed: 1 | -1) => {
    const value = toggleVote(myVote(a), pressed);
    afterVote.current.delete(a.id);
    castVote(a, value);
    const { ups, downs } = tally(a, value);
    setSaid(value === 0 ? `Took back your vote on ${a.title}` : `Voted ${value === 1 ? "up" : "down"} ${a.title}. ${ups} up, ${downs} down`);
    if (value === 0) clearTimeout(moveOn.current);
    else goOn(a);
  };
  const onMust = (a: LibraryActivity) => {
    const stop = canPlan ? stopFor(a.cityCode) : undefined;
    const was = isPlanned(a);
    if (myVote(a) === 2 || was) {
      if (myVote(a) === 2) castVote(a, toggleStrong(2, 2));
      afterVote.current.delete(a.id);
      if (stop && was) plan.mutate({ stopId: stop.id, activityId: a.id, planned: false, title: a.title });
      clearTimeout(moveOn.current);
      setSaid(stop && was ? `Took ${a.title} off the plan in ${a.cityName}` : `${a.title} is an ordinary yes again`);
      return;
    }
    if (stop) afterVote.current.set(a.id, () => plan.mutate({ stopId: stop.id, activityId: a.id, planned: true, title: a.title }));
    castVote(a, 2);
    setSaid(`Must do: ${a.title}${stop ? `, planned in ${a.cityName}` : ""}`);
    goOn(a);
  };
  const onVeto = (a: LibraryActivity) => {
    const value = toggleStrong(myVote(a), -2);
    afterVote.current.delete(a.id);
    castVote(a, value);
    if (value === 0) {
      clearTimeout(moveOn.current);
      setSaid(`Took back your veto on ${a.title}`);
      return;
    }
    setSaid(`Vetoed ${a.title}. That was your one veto on this trip`);
    goOn(a);
  };

  // Keyboard: up and down (or J and K) through the ideas, A and Z to vote, left and right through the photos,
  // M must do, X veto, Space to pause or play a clip.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (sheet || e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      // Space on a focused button or link presses it, as it does everywhere else.
      if (e.key === " " && t?.closest("button, a, [role=button]")) return;
      const a = items[active];
      const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      const card = controls.current;
      const act: Record<string, () => void> = {
        ArrowDown: () => goTo(active + 1),
        j: () => goTo(active + 1),
        ArrowUp: () => goTo(active - 1),
        k: () => goTo(active - 1),
        ...(a && card ? { ArrowRight: () => card.step(1), ArrowLeft: () => card.step(-1), " ": () => card.tap() } : {}),
        ...(a ? { a: () => onVote(a, 1), z: () => onVote(a, -1), m: () => onMust(a), x: () => onVeto(a) } : {}),
      };
      const run = act[key];
      if (!run) return;
      e.preventDefault();
      run();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const nextCity = city ? cities[cities.findIndex((c) => c.code === city) + 1] : undefined;
  const where = cityName ? `in ${cityName}` : "on this trip";

  // Over everything else on the page, the menu included: a full-screen view like a reels player.
  return createPortal(
    <div className="fixed inset-0 z-50 h-dvh select-none overflow-hidden overscroll-none bg-black text-white" data-testid="taste-screen">
      <h1 className="sr-only">Gadaboo Taste</h1>
      {/* The whole screen on a phone; a tall column in the middle of a wide one. */}
      <main aria-label="Gadaboo Taste" className="relative mx-auto h-full w-full overflow-hidden sm:my-3 sm:h-[calc(100%-1.5rem)] sm:max-w-[30rem] sm:rounded-2xl">
        <div
          ref={feedRef}
          onScroll={onScroll}
          className="absolute inset-0 snap-y snap-mandatory overflow-y-auto overscroll-contain bg-board [scrollbar-width:none]"
          aria-label={`Ideas ${where}`}
          data-testid="swipe-deck"
        >
          {items.map((a, i) => (
            <FeedCard
              key={a.id}
              tripId={tripId}
              a={a}
              active={i === active && !sheet && visible}
              near={Math.abs(i - active) <= NEAR}
              next={i === active + 1}
              sound={sound}
              stuck={stuck}
              onClip={setClip}
              mine={myVote(a)}
              onVote={(pressed) => onVote(a, pressed)}
              planned={isPlanned(a)}
              onMust={() => onMust(a)}
              onVeto={() => onVeto(a)}
              stamp={stampFor(a.cityCode)}
              controls={controls}
              onStep={(by) => goTo(i + by)}
            />
          ))}
          {/* After the last idea: loading more, the end of the feed, or nothing to show yet. */}
          <section className={`relative grid h-full w-full place-items-center p-6 ${items.length ? "snap-start" : ""}`} data-testid={items.length && exhausted ? "swipe-done" : undefined}>
            {error ? (
              <div className="w-full rounded-2xl bg-card p-4 text-ink">
                <ErrorNote error={error} />
              </div>
            ) : loading || !exhausted ? (
              <div className="rounded-2xl bg-card px-5 py-4 text-ink">
                <Spinner label="Finding ideas" />
              </div>
            ) : (
              <div className="space-y-3 rounded-3xl bg-card p-6 text-center text-ink" data-testid={items.length ? undefined : "swipe-empty"}>
                {!cities.length ? (
                  <>
                    <p className="text-lg font-semibold">No stops yet</p>
                    <p className="text-sm text-ink-soft">Add a city to your route and I&apos;ll bring its ideas here for you to vote on.</p>
                  </>
                ) : items.length === 0 ? (
                  <>
                    <p className="text-lg font-semibold">No new ideas {where}</p>
                    <p className="text-sm text-ink-soft">Share a TikTok or any link to the trip&apos;s Inbox, or add an idea on Activities, and I&apos;ll put it here for your group to vote on.</p>
                  </>
                ) : (
                  <>
                    <p className="text-lg font-semibold">That&apos;s every idea {where}</p>
                    <p className="text-sm text-ink-soft">See where your group agrees{nextCity ? ", or move on to the next city" : ""}.</p>
                  </>
                )}
                <div className="flex flex-wrap justify-center gap-2">
                  {nextCity ? (
                    <Button variant="primary" onClick={() => setCity(nextCity.code)}>
                      Next: {nextCity.name}
                    </Button>
                  ) : null}
                  <Button variant="secondary" onClick={() => setSheet(true)}>
                    Group taste
                  </Button>
                </div>
              </div>
            )}
          </section>
          <FeedPlayer clip={clip} index={clip ? items.findIndex((x) => x.id === clip.id) : 0} sound={sound} stuck={stuck} onStuck={setStuck} />
        </div>

        {/* Laid over the top of the feed: the way out, the destination filter, and the group's taste. */}
        <div className="pointer-events-none absolute inset-x-0 top-0 z-30 flex items-center gap-2 bg-gradient-to-b from-black/70 to-transparent px-2 pb-5 pt-[max(0.5rem,env(safe-area-inset-top))]">
          <Link href={`/trips/${tripId}`} aria-label="Close Gadaboo Taste" className={`${ROUND_DARK} h-9 w-9`} data-testid="taste-close">
            <XIcon className="h-5 w-5" />
          </Link>
          {cities.length > 1 ? (
            <div className="pointer-events-auto flex min-w-0 flex-1 touch-pan-x gap-1.5 overflow-x-auto [scrollbar-width:none]" role="group" aria-label="Filter by destination" data-testid="taste-filter">
              <button type="button" aria-pressed={city === null} onClick={() => setCity(null)} className={city === null ? PILL_ON : PILL_OFF}>
                Whole trip
              </button>
              {cities.map((c) => (
                <button key={c.code} type="button" aria-pressed={c.code === city} onClick={() => setCity(c.code)} className={c.code === city ? PILL_ON : PILL_OFF}>
                  {c.name}
                </button>
              ))}
            </div>
          ) : (
            <span className="flex-1" />
          )}
          <button type="button" onClick={() => setSheet(true)} aria-haspopup="dialog" className={PILL_OFF} data-testid="taste-open">
            Group taste
          </button>
        </div>

        {/* Laid over the bottom: what the last vote did. */}
        <p
          className="pointer-events-none absolute inset-x-0 bottom-0 z-30 mx-auto min-h-4 max-w-full truncate px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] text-center text-[11px] text-white/85 [text-shadow:0_1px_2px_rgb(0_0_0/0.9)]"
          role="status"
          aria-live="polite"
          data-testid="swipe-status"
        >
          {said}
        </p>
      </main>
      {sheet ? <TasteSheet tripId={tripId} onClose={() => setSheet(false)} /> : null}
    </div>,
    document.body,
  );
}

function TasteScreen({ tripId }: { tripId: string }) {
  const trip = useTrip(tripId);
  usePageTitle("Gadaboo Taste", trip.data?.trip.name);
  const routeId = trip.data?.routes.find((r) => r.isCurrent)?.id ?? trip.data?.routes[0]?.id ?? "";
  const route = useRoute(routeId);
  if (trip.error) {
    return (
      <div className="p-6">
        <ErrorNote error={trip.error} />
      </div>
    );
  }
  return trip.data && (!routeId || route.data) ? (
    <Feed tripId={tripId} route={route.data} />
  ) : (
    <div className="p-6">
      <Spinner />
    </div>
  );
}

export default function TastePage() {
  const { tripId } = useParams<{ tripId: string }>();
  return (
    <RequireAuth>
      <TasteScreen tripId={tripId} />
    </RequireAuth>
  );
}
