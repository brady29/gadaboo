"use client";

import type { MediaItem } from "@gadaboo/contracts";
import { useCallback, useEffect, useRef, useState } from "react";
import { allowClips, useClipsAllowed } from "@/lib/clip-consent";
import { listenMessages, pauseMessages, playMessages, playerSrc, readClipState, soundMessage, type ClipState } from "@/lib/clip-player";
import { creditLine } from "@/lib/media";
import { SoundOffIcon, SoundOnIcon } from "./icons";
import { SwapIcon } from "./motion";

/** How each clip host writes its own name. */
const PROVIDER_NAME: Record<"youtube" | "tiktok" | "instagram", string> = { youtube: "YouTube", tiktok: "TikTok", instagram: "Instagram" };

/** How long a loaded player gets to start by itself before the card lets a tap through to it. */
export const STUCK_AFTER_MS = 3000;
/** When to ask the player again to play, after it loads. */
export const PLAY_RETRIES_MS = [0, 500, 1500];
/** How long a player gets to obey a tap that asked it to play, before the tap is let through to the player itself. */
export const TAP_WAIT_MS = 900;
/** How long the next card waits before loading its clip, so the one showing goes first. */
const PRELOAD_AFTER_MS = 700;
/** A clip that stops this soon after its sound was turned on was stopped by the browser. */
export const SOUND_TRIAL_MS = 1500;

/**
 * A photo filling the screen without losing most of it. A tall photo covers the card. A wide or square one would be
 * cut down to a narrow strip on a phone, so it is shown whole, over a blurred copy of itself that fills the rest.
 */
export function Photo({ src, width, height, onError }: { src: string; width?: number | null; height?: number | null; onError?: () => void }) {
  const tall = Boolean(width && height && width / height < 0.8);
  return (
    <>
      {tall ? null : <div className="absolute inset-0 scale-125 bg-cover bg-center blur-2xl brightness-[0.6]" style={{ backgroundImage: `url(${JSON.stringify(src)})` }} aria-hidden />}
      <img
        src={src}
        alt=""
        draggable={false}
        className={`relative h-full w-full select-none ${tall ? "object-cover" : "object-contain"}`}
        referrerPolicy="no-referrer"
        onError={onError}
      />
    </>
  );
}

/** The feed's sound, shared by every clip in it: on from the start, and as the person last left it on the next clip. */
export interface ClipSound {
  /** Whether clips should be heard now. */
  on: boolean;
  /** Sound is wanted, but the browser won't allow any before the person touches the page. */
  blocked: boolean;
  toggle: () => void;
  /** The browser stopped a clip because its sound was turned on. */
  refused: () => void;
  /** The person tapped a player itself, which this page doesn't hear: sound may go on now. */
  touched: () => void;
}

/** Whether a clip's sound can be turned on and off from the card. Instagram's player can't be told anything. */
export const hasSound = (item: MediaItem | undefined) => Boolean(item && (item.kind === "video" || (item.kind === "embed" && item.provider !== "instagram")));

/**
 * One photo or clip, filling the card. Photos cover it; a Commons clip plays
 * and loops; a clip the group shared plays in the platform's own player.
 * Clips play only while they are the one showing on the top card, from their
 * start. The next card's clip (`ready`) is loaded ahead without playing, so it
 * starts at once when its turn comes.
 *
 * A clip's player takes no pointer events, so every swipe works over it: the
 * card hears the tap instead (`tap` counts them) and tells the player to
 * pause or play. A clip starts by itself: always muted, the only way every
 * browser allows, with its sound turned on the moment it plays. A browser
 * that won't have sound yet stops the clip; it then goes on muted. Where the
 * phone refuses to play at all (low power mode, a browser inside another
 * app), the player says it isn't playing, and a small window in the middle of
 * the card then lets a tap through to the player's own play button.
 * Instagram's player never starts by itself and can't be told to, so it is
 * like that from the start.
 */
function MediaSlide({ item, active, ready, tap, sound, shared, onBroken }: { item: MediaItem; active: boolean; ready: boolean; shared: boolean; tap: number; sound: ClipSound; onBroken: () => void }) {
  /** The platform's player on the card. A new key is a new player, back at the clip's start. */
  const [player, setPlayer] = useState<{ key: number; src: string } | null>(null);
  /** loading: not known yet. playing: the player said so. stuck: loaded but won't play when asked, so a tap goes to the player. */
  const [clip, setClip] = useState<"loading" | "playing" | "stuck">("loading");
  const [loaded, setLoaded] = useState(false);
  /** The player had its time to start: it is shown whatever it says. Until then the still stays over its black. */
  const [late, setLate] = useState(false);
  /** What the person last asked for with a tap: true is play (also the start), false is pause. */
  const [wanted, setWanted] = useState(true);
  const frame = useRef<HTMLIFrameElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  /** What the player last said about itself; null until it says anything. */
  const heard = useRef<ClipState | null>(null);
  /** Until when a clip that stops was stopped by the browser, for its sound having just been turned on. */
  const soundTrial = useRef(0);
  const played = useRef(false);
  /** The feed plays this clip in its own player, laid over this card (see FeedPlayer): here is only the still. */
  const elsewhere = shared && item.kind === "embed" && item.provider === "youtube";
  const allowed = useClipsAllowed();
  const provider = item.kind === "embed" && !elsewhere && allowed ? item.provider : null;
  const embedUrl = item.kind === "embed" ? item.embedUrl : null;
  const refused = useRef(sound.refused);
  refused.current = sound.refused;
  const send = useCallback((messages: unknown[]) => {
    const win = frame.current?.contentWindow;
    if (win) for (const m of messages) win.postMessage(m, "*");
  }, []);

  // The player is put on the card at once when it is showing, and a moment later when it is next, so the one
  // showing loads first. One that has been showing is thrown away: the clip starts over when it is back.
  const wasActive = useRef(false);
  useEffect(() => {
    if (!provider || !embedUrl) return;
    setClip("loading");
    setLate(false);
    setWanted(true);
    soundTrial.current = 0;
    played.current = false;
    const put = () => {
      heard.current = null;
      setLoaded(false);
      setPlayer((p) => ({ key: (p?.key ?? 0) + 1, src: playerSrc(provider, embedUrl, window.location.origin, active) }));
    };
    const used = wasActive.current;
    wasActive.current = active;
    if (active) {
      if (used || !frame.current) put();
      return;
    }
    if (used || !ready) setPlayer(null);
    if (!ready) return;
    const t = setTimeout(put, PRELOAD_AFTER_MS);
    return () => clearTimeout(t);
  }, [active, ready, provider, embedUrl]);

  // Once the player has loaded: ask it to report its state, and hear what it says.
  useEffect(() => {
    if (!loaded || !provider || provider === "instagram") return;
    const onMessage = (e: MessageEvent) => {
      if (!frame.current || e.source !== frame.current.contentWindow) return;
      const next = readClipState(provider, e.data);
      if (!next) return;
      heard.current = next;
      if (!wasActive.current) return;
      if (next === "playing") {
        played.current = true;
        setClip("playing");
      } else if (next === "waiting" && performance.now() < soundTrial.current) {
        soundTrial.current = 0;
        send(playMessages(provider));
        refused.current();
      }
    };
    window.addEventListener("message", onMessage);
    send(listenMessages(provider));
    return () => window.removeEventListener("message", onMessage);
  }, [loaded, provider, player?.key, send]);

  // Once it is also showing: ask it to play, a few times. Only a clip that never played can be stuck, and only once
  // the player has said it isn't playing: a player that says nothing is left as it was, and one that is buffering is
  // on its way.
  useEffect(() => {
    if (!loaded || !provider || !active) return;
    if (provider === "instagram") {
      setClip("stuck");
      return;
    }
    const timers = PLAY_RETRIES_MS.map((ms) => setTimeout(() => !played.current && send(playMessages(provider)), ms));
    timers.push(
      setTimeout(() => {
        setLate(true);
        if (heard.current === "waiting") setClip((c) => (c === "loading" ? "stuck" : c));
      }, STUCK_AFTER_MS),
    );
    return () => {
      for (const t of timers) clearTimeout(t);
    };
  }, [loaded, active, provider, player?.key, send]);

  // Its sound follows the feed's, from the moment it plays (or, for a player that says nothing, should be playing).
  const canHear = clip === "playing" || (late && clip === "loading");
  useEffect(() => {
    if (!active || !provider || !canHear) return;
    const message = soundMessage(provider, sound.on);
    if (!message) return;
    soundTrial.current = sound.on ? performance.now() + SOUND_TRIAL_MS : 0;
    send([message]);
  }, [active, provider, canHear, sound.on, player?.key, send]);

  /** Play a Commons clip as the feed's sound is; muted where the browser won't have sound. */
  const playVideo = useCallback((v: HTMLVideoElement, on: boolean) => {
    v.muted = !on;
    v.play().catch((e: unknown) => {
      if (!on || (e as Error)?.name !== "NotAllowedError") return;
      v.muted = true;
      void v.play().catch(() => undefined);
      refused.current();
    });
  }, []);
  const soundOn = useRef(sound.on);
  soundOn.current = sound.on;
  useEffect(() => {
    const v = video.current;
    if (item.kind !== "video" || !active || !v) return;
    setWanted(true);
    v.currentTime = 0;
    playVideo(v, soundOn.current);
    return () => v.pause();
  }, [active, item.kind, playVideo]);
  useEffect(() => {
    const v = video.current;
    if (item.kind !== "video" || !active || !v || v.muted === !sound.on) return;
    if (v.paused) v.muted = !sound.on;
    else playVideo(v, sound.on);
  }, [active, item.kind, sound.on, playVideo]);

  // A tap on the card: pause a playing clip, play a paused one.
  const lastTap = useRef(tap);
  useEffect(() => {
    if (tap === lastTap.current) return;
    lastTap.current = tap;
    if (!active) return;
    if (item.kind === "video") {
      const v = video.current;
      if (!v) return;
      if (v.paused) playVideo(v, sound.on);
      else v.pause();
      setWanted(!v.paused);
      return;
    }
    // Instagram's player takes its own taps through the window.
    if (item.kind !== "embed" || elsewhere || item.provider === "instagram" || !loaded) return;
    // A stop from here on is the person's, not the browser's.
    soundTrial.current = 0;
    // What the player says wins over what was last asked for: it may have been paused or started some other way.
    const isPlaying = heard.current ? heard.current !== "waiting" : wanted;
    if (isPlaying) {
      send(pauseMessages(item.provider));
      setWanted(false);
      return;
    }
    send(playMessages(item.provider, !sound.on));
    setWanted(true);
    // If the player hears the tap and still won't play, only a tap on the player itself can start it.
    const t = setTimeout(() => heard.current === "waiting" && setClip("stuck"), TAP_WAIT_MS);
    return () => clearTimeout(t);
    // Only a new tap runs this; the rest is read as it stands at that moment.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tap]);

  const stuck = clip === "stuck";

  if (item.kind === "image") {
    return <Photo src={item.url} width={item.width} height={item.height} onError={onBroken} />;
  }
  if (item.kind === "video") {
    return active || ready ? (
      <>
        <video
          ref={video}
          src={item.url}
          poster={item.poster ?? undefined}
          className="h-full w-full object-contain"
          preload="auto"
          loop
          playsInline
          disablePictureInPicture
          onError={onBroken}
          data-testid="swipe-video"
        />
        {active && wanted ? null : <PlayMark />}
      </>
    ) : item.poster ? (
      <Photo src={item.poster} />
    ) : null;
  }
  return (
    <>
      {item.poster ? (
        <Photo src={item.poster} />
      ) : (
        <div className="grid h-full w-full place-items-center bg-board text-amber-soft/70">
          <span className="text-xs">{PROVIDER_NAME[item.provider]}</span>
        </div>
      )}
      {player ? (
        <iframe
          key={player.key}
          ref={frame}
          src={player.src}
          title={`Clip from ${item.credit.source}`}
          className={`absolute inset-0 h-full w-full border-0 transition-opacity duration-200 ${stuck ? "" : "pointer-events-none"} ${active && (clip !== "loading" || late) ? "" : "opacity-0"}`}
          allow="autoplay; encrypted-media; picture-in-picture"
          referrerPolicy="strict-origin-when-cross-origin"
          onLoad={() => setLoaded(true)}
          tabIndex={active ? undefined : -1}
          data-testid={active ? "swipe-embed" : "swipe-embed-next"}
          data-clip={clip}
          data-wanted={wanted ? "play" : "pause"}
        />
      ) : null}
      {active && stuck ? <TapWindow /> : null}
      {active && !allowed ? <AskToPlay provider={item.provider} /> : null}
      {active ? null : <PlayMark />}
    </>
  );
}

/** Over the still of a clip, once per device: the players belong to other companies, which see the visit and can set cookies. */
function AskToPlay({ provider }: { provider: keyof typeof PROVIDER_NAME }) {
  return (
    <div className="pointer-events-none absolute inset-0 z-[5] grid place-items-center p-4" data-testid="clip-ask">
      <div className="pointer-events-auto max-w-64 space-y-2 rounded-2xl bg-black/75 p-3 text-center text-white" onPointerDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}>
        <p className="text-xs leading-relaxed">This clip plays from {PROVIDER_NAME[provider]}. Playing clips lets YouTube, TikTok and Instagram see your visit and set cookies.</p>
        <button type="button" className="rounded-full bg-white px-4 py-1.5 text-sm font-semibold text-black" onClick={() => allowClips(true)} data-testid="clip-allow">
          Play clips
        </button>
      </div>
    </div>
  );
}

/**
 * Over a player that needs a tap of its own. Only a small window in the middle, over its play button, belongs to
 * the player. Everything around it is still the card, so a swipe that starts almost anywhere on the clip still works.
 */
export function TapWindow() {
  return (
    <>
      <div className="absolute inset-x-0 top-0 z-[5] h-[calc(50%-3.5rem)]" aria-hidden />
      <div className="absolute inset-x-0 bottom-0 z-[5] h-[calc(50%-3.5rem)]" aria-hidden />
      <div className="absolute left-0 top-[calc(50%-3.5rem)] z-[5] h-28 w-[calc(50%-3.5rem)]" aria-hidden />
      <div className="absolute right-0 top-[calc(50%-3.5rem)] z-[5] h-28 w-[calc(50%-3.5rem)]" aria-hidden />
      <span className="pointer-events-none absolute left-1/2 top-[calc(50%+4.25rem)] z-[5] -translate-x-1/2 whitespace-nowrap rounded-full bg-black/60 px-3 py-1 text-xs font-medium text-white" data-testid="clip-tap-hint">
        Tap the video to play it
      </span>
    </>
  );
}

/** The speaker over a clip: on or off, for this clip and the ones after it. It says so when sound is waiting for a touch. */
export function SoundButton({ sound }: { sound: ClipSound }) {
  return (
    <button
      type="button"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        sound.toggle();
      }}
      aria-label={sound.on ? "Turn sound off" : "Turn sound on"}
      aria-pressed={sound.on}
      className="absolute right-3 top-[calc(6rem+env(safe-area-inset-top))] z-20 flex h-11 min-w-11 items-center justify-center gap-2 rounded-full bg-black/55 text-white backdrop-blur-sm hover:bg-black/70"
      data-testid="clip-sound"
    >
      {sound.blocked ? <span className="pl-4 text-xs font-medium">Tap for sound</span> : null}
      <span className={`flex ${sound.blocked ? "pr-3.5" : ""}`}>
        <SwapIcon on={sound.on} onIcon={<SoundOnIcon className="h-[18px] w-[18px]" />} offIcon={<SoundOffIcon className="h-[18px] w-[18px]" />} />
      </span>
    </button>
  );
}

/** A play sign over a clip that isn't on yet, or was paused with a tap. It is a sign, not a button: the whole card takes the tap. */
function PlayMark() {
  return (
    <span className="pointer-events-none absolute left-1/2 top-1/2 grid h-14 w-14 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-black/45 text-white" aria-hidden>
      ▶
    </span>
  );
}

/**
 * The photos and clips of a card, in a row: the one showing fills the card,
 * and a swipe slides to the next or the one before (`dragY` is how far the
 * finger has pulled them). They run one above the other by default, or side
 * by side with `axis="x"`, where the card itself sits in a feed that scrolls
 * up and down. Only the one showing and its neighbours are on the page.
 */
export function SwipeMedia({
  items,
  index,
  active,
  ready = false,
  shared = false,
  sound,
  onBroken,
  dragY = 0,
  dragging = false,
  tap = 0,
  axis = "y",
}: {
  items: MediaItem[];
  index: number;
  active: boolean;
  /** This card is the next one: its clip loads ahead, without playing. */
  ready?: boolean;
  /** YouTube clips play in the feed's own player over the card, not in one per card. */
  shared?: boolean;
  sound: ClipSound;
  onBroken: (i: number) => void;
  /** Pixels the photos are pulled up (negative) or down by a drag in progress. */
  dragY?: number;
  dragging?: boolean;
  /** Counts taps on the card; each new one pauses or plays the clip that is showing. */
  tap?: number;
  /** y: one above the other, moved by a swipe up or down. x: side by side, moved by a swipe left or right. */
  axis?: "x" | "y";
}) {
  const current = items[index];
  if (!current) return null;
  return (
    <div className="absolute inset-0 overflow-hidden bg-board" data-testid="swipe-media" data-kind={current.kind} data-index={index}>
      {items.map((item, i) =>
        Math.abs(i - index) > 1 ? null : (
          <div
            key={item.kind === "embed" ? item.embedUrl : item.url}
            className="absolute inset-0 overflow-hidden"
            style={{ transform: `translate${axis === "x" ? "X" : "Y"}(calc(${(i - index) * 100}% + ${dragY}px))`, transition: dragging ? "none" : "transform 260ms cubic-bezier(0.2, 0.7, 0.3, 1)" }}
            data-testid="media-slide"
            data-current={i === index ? "" : undefined}
            aria-hidden={i === index ? undefined : true}
          >
            <MediaSlide item={item} active={active && i === index} ready={ready && i === index} tap={tap} sound={sound} shared={shared} onBroken={() => onBroken(i)} />
          </div>
        ),
      )}
    </div>
  );
}

const ARROW = "absolute top-1/2 z-10 hidden h-9 w-9 -translate-y-1/2 place-items-center rounded-full bg-white/85 text-black shadow hover:bg-white pointer-fine:grid";

/**
 * Where you are in a card's photos and clips, as in an Instagram post: a dot for each along the bottom with the
 * current one lit, "2/5" in the corner, and, for a mouse, an arrow on either side that has more.
 */
export function MediaProgress({ count, index, onStep }: { count: number; index: number; onStep: (by: 1 | -1) => void }) {
  if (count < 2) return null;
  const arrow = (by: 1 | -1) => (
    <button
      type="button"
      onClick={() => onStep(by)}
      aria-label={by === 1 ? "Next photo or clip" : "Previous photo or clip"}
      className={`${ARROW} ${by === 1 ? "right-[4.25rem]" : "left-3"}`}
      data-testid={by === 1 ? "media-next" : "media-prev"}
    >
      <svg viewBox="0 0 24 24" className={`h-5 w-5 ${by === 1 ? "" : "rotate-180"}`} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="m9 5 7 7-7 7" />
      </svg>
    </button>
  );
  return (
    <>
      <span
        className="pointer-events-none absolute right-3 top-[calc(4.25rem+env(safe-area-inset-top))] z-10 rounded-full bg-black/55 px-2.5 py-0.5 text-xs font-medium tabular-nums text-white"
        data-testid="media-count"
      >
        <span aria-hidden>
          {index + 1}/{count}
        </span>
        <span className="sr-only">
          Photo or clip {index + 1} of {count}
        </span>
      </span>
      <div className="pointer-events-none absolute inset-x-0 bottom-[calc(2.1rem+env(safe-area-inset-bottom))] z-20 flex items-center justify-center gap-1.5" aria-hidden data-testid="media-progress">
        {Array.from({ length: count }, (_, i) => (
          <span key={i} className={`h-1.5 w-1.5 rounded-full transition ${i === index ? "scale-125 bg-white" : "bg-white/45"}`} />
        ))}
      </div>
      {index > 0 ? arrow(-1) : null}
      {index < count - 1 ? arrow(1) : null}
    </>
  );
}

/** Who made it and under what licence, linked to the file's page; it doesn't start a swipe. */
export function MediaCredit({ item }: { item: MediaItem }) {
  const href = item.kind === "embed" ? item.watchUrl : item.credit.sourceUrl;
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      onPointerDown={(e) => e.stopPropagation()}
      className="pointer-events-auto max-w-full truncate rounded bg-black/40 px-1.5 py-0.5 text-[10px] text-white/90 hover:text-white"
      data-testid="media-credit"
    >
      {item.kind === "embed" ? `${creditLine(item)} · Open on ${item.credit.source} ↗` : creditLine(item)}
    </a>
  );
}
