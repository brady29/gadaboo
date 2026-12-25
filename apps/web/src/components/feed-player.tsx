"use client";

import type { MediaItem } from "@gadaboo/contracts";
import { useCallback, useEffect, useRef, useState } from "react";
import { useClipsAllowed } from "@/lib/clip-consent";
import { hasEnded, listenMessages, loadMessage, pauseMessages, playMessages, playerSrc, readClipState, soundMessage, youtubeId, type ClipState } from "@/lib/clip-player";
import { Photo, PLAY_RETRIES_MS, SOUND_TRIAL_MS, STUCK_AFTER_MS, TAP_WAIT_MS, type ClipSound } from "./swipe-media";

/** The YouTube clip on the card showing, as its card reports it. */
export interface FeedClip {
  /** The idea it belongs to. */
  id: string;
  item: Extract<MediaItem, { kind: "embed" }>;
  /** Pixels the card's photos are pulled sideways by a drag in progress. */
  dragX: number;
  dragging: boolean;
  /** Counts taps on the card; each new one pauses or plays the clip. */
  tap: number;
}

/**
 * The one YouTube player of the feed. A phone that won't start a clip by itself (an iPhone in Low Power Mode, a
 * browser inside another app) lets a player play once it has been tapped, but only that player. So there is one for
 * every card: it is moved to the card showing and given that card's video, and one tap is enough for the whole feed,
 * sound included. It must stay on the page: a new frame, or one moved within the page, would need a tap again.
 *
 * It lies in the scrolling feed, over the photos of the card at `index` and under everything else on it. It takes no
 * taps unless it is stuck; `onStuck` then has the card open a window to it.
 */
export function FeedPlayer({ clip, index, sound, stuck, onStuck }: { clip: FeedClip | null; index: number; sound: ClipSound; stuck: boolean; onStuck: (stuck: boolean) => void }) {
  const video = clip ? youtubeId(clip.item.embedUrl) : null;
  /** Which clip on which card: a new one starts from its beginning, the same video or not. */
  const showing = clip && video ? `${clip.id} ${video}` : null;
  /** The address of the first clip shown; later ones are asked for by message. */
  const [src, setSrc] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  /**
   * Which showing clip has started, and which had its time to and is shown whatever the player says. Kept by clip,
   * so what was true of the last one is never taken for the next: its first moments would look like a refusal.
   */
  const [playingClip, setPlaying] = useState<string | null>(null);
  const [lateClip, setLate] = useState<string | null>(null);
  const playing = showing !== null && playingClip === showing;
  const late = showing !== null && lateClip === showing;
  const [wanted, setWanted] = useState(true);
  const frame = useRef<HTMLIFrameElement>(null);
  /** The video the player holds and hasn't been asked to start over. */
  const fresh = useRef<string | null>(null);
  const heard = useRef<ClipState | null>(null);
  const played = useRef(false);
  /** The last clip's "playing" can still arrive after another was asked for: it counts only after something else. */
  const stale = useRef(false);
  const soundTrial = useRef(0);
  const now = useRef({ sound, stuck, onStuck, wanted, showing });
  now.current = { sound, stuck, onStuck, wanted, showing };
  const send = useCallback((messages: unknown[]) => {
    const win = frame.current?.contentWindow;
    if (win) for (const m of messages) win.postMessage(m, "*");
  }, []);

  // Nothing is asked of YouTube until the person has said clips may play (the card asks).
  const allowed = useClipsAllowed();
  const embedUrl = clip?.item.embedUrl;
  useEffect(() => {
    if (src || !embedUrl || !allowed) return;
    fresh.current = youtubeId(embedUrl);
    setSrc(playerSrc("youtube", embedUrl, window.location.origin));
  }, [src, embedUrl, allowed]);

  useEffect(() => {
    if (!loaded) return;
    const onMessage = (e: MessageEvent) => {
      if (!frame.current || e.source !== frame.current.contentWindow) return;
      const next = readClipState("youtube", e.data);
      if (!next) return;
      if (next !== "playing") stale.current = false;
      else if (stale.current) return;
      heard.current = next;
      if (!now.current.showing) return;
      if (next === "playing") {
        played.current = true;
        setPlaying(now.current.showing);
        if (now.current.stuck) {
          now.current.sound.touched();
          now.current.onStuck(false);
          // The tap left the player with the keyboard; the feed's keys need it back.
          frame.current.blur();
        }
      } else if (hasEnded(e.data)) {
        if (played.current && now.current.wanted) send(playMessages("youtube", false));
      } else if (next === "waiting" && performance.now() < soundTrial.current) {
        // Turning its sound on stopped it: on without.
        soundTrial.current = 0;
        send(playMessages("youtube"));
        now.current.sound.refused();
      }
    };
    window.addEventListener("message", onMessage);
    send(listenMessages("youtube"));
    return () => window.removeEventListener("message", onMessage);
  }, [loaded, send]);

  // Another clip is showing: give the player its video and see that it plays.
  useEffect(() => {
    setPlaying(null);
    setLate(null);
    setWanted(true);
    now.current.onStuck(false);
    played.current = false;
    soundTrial.current = 0;
    if (!showing || !video || !loaded) return;
    if (fresh.current !== video) {
      stale.current = heard.current === "playing";
      send([loadMessage(video)]);
    }
    fresh.current = null;
    // The last try is muted, for a browser that would let it play but not be heard.
    const timers = PLAY_RETRIES_MS.map((ms, i) =>
      setTimeout(() => !played.current && send(playMessages("youtube", !now.current.sound.on || i === PLAY_RETRIES_MS.length - 1)), ms),
    );
    timers.push(
      setTimeout(() => {
        setLate(showing);
        if (!played.current && heard.current === "waiting") now.current.onStuck(true);
      }, STUCK_AFTER_MS),
    );
    return () => {
      for (const t of timers) clearTimeout(t);
      send(pauseMessages("youtube"));
    };
  }, [showing, video, loaded, send]);

  // Its sound follows the feed's from the moment it plays (or, for a player that says nothing, should be playing).
  const canHear = playing || (late && !stuck);
  useEffect(() => {
    if (!showing || !canHear) return;
    soundTrial.current = sound.on ? performance.now() + SOUND_TRIAL_MS : 0;
    send([soundMessage("youtube", sound.on)]);
  }, [showing, canHear, sound.on, send]);

  // A tap on the card: pause a playing clip, play a paused one.
  const tap = clip?.tap ?? 0;
  const last = useRef({ showing, tap });
  useEffect(() => {
    const tapped = last.current.showing === showing && last.current.tap !== tap;
    last.current = { showing, tap };
    if (!tapped || !showing || !loaded) return;
    // A stop from here on is the person's, not the browser's.
    soundTrial.current = 0;
    if (heard.current ? heard.current !== "waiting" : now.current.wanted) {
      send(pauseMessages("youtube"));
      setWanted(false);
      return;
    }
    send(playMessages("youtube", !now.current.sound.on));
    setWanted(true);
    // If the player hears the tap and still won't play, only a tap on the player itself can start it.
    const t = setTimeout(() => heard.current === "waiting" && now.current.onStuck(true), TAP_WAIT_MS);
    return () => clearTimeout(t);
  }, [showing, tap, loaded, send]);

  if (!src) return null;
  return (
    <div
      className={`pointer-events-none absolute inset-0 z-[1] overflow-hidden ${showing ? "" : "opacity-0"}`}
      // Moved with a transform: a change of layout here would have the browser snap the feed again, mid-scroll.
      style={{ transform: `translateY(${showing ? index * 100 : 0}%)` }}
      aria-hidden={showing ? undefined : true}
      data-testid="feed-player"
    >
      <div className="absolute inset-0" style={{ transform: `translateX(${clip?.dragX ?? 0}px)`, transition: clip?.dragging ? "none" : "transform 260ms cubic-bezier(0.2, 0.7, 0.3, 1)" }}>
        <iframe
          ref={frame}
          src={src}
          title="Clip from YouTube"
          className={`absolute inset-0 h-full w-full border-0 ${stuck ? "pointer-events-auto" : "pointer-events-none"}`}
          allow="autoplay; encrypted-media; picture-in-picture"
          referrerPolicy="strict-origin-when-cross-origin"
          onLoad={() => setLoaded(true)}
          tabIndex={showing ? undefined : -1}
          data-testid="swipe-embed"
          data-clip={!showing ? "idle" : stuck ? "stuck" : playing ? "playing" : "loading"}
          data-wanted={wanted ? "play" : "pause"}
        />
        {/* The still lies over the player until it plays. Hiding the player instead could itself keep it from starting. */}
        {clip?.item.poster && !playing && !late && !stuck ? (
          <div className="absolute inset-0 bg-board">
            <Photo src={clip.item.poster} />
          </div>
        ) : null}
      </div>
    </div>
  );
}
