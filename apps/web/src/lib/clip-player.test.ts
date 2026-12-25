import { describe, expect, it } from "vitest";
import { hasEnded, listenMessages, loadMessage, pauseMessages, playMessages, playerSrc, readClipState, soundMessage, youtubeId } from "./clip-player";

describe("talking to a clip's player", () => {
  it("tells YouTube the page's origin, once, and leaves other players' addresses alone", () => {
    expect(playerSrc("youtube", "https://www.youtube-nocookie.com/embed/abc?autoplay=1&mute=1", "https://gadaboo.example")).toBe(
      "https://www.youtube-nocookie.com/embed/abc?autoplay=1&mute=1&origin=https%3A%2F%2Fgadaboo.example",
    );
    expect(playerSrc("youtube", "https://www.youtube-nocookie.com/embed/abc", "https://gadaboo.example")).toBe("https://www.youtube-nocookie.com/embed/abc?origin=https%3A%2F%2Fgadaboo.example");
    const withOrigin = "https://www.youtube-nocookie.com/embed/abc?autoplay=1&origin=https%3A%2F%2Fa.example";
    expect(playerSrc("youtube", withOrigin, "https://gadaboo.example")).toBe(withOrigin);
    expect(playerSrc("tiktok", "https://www.tiktok.com/player/v1/1?autoplay=1", "https://gadaboo.example")).toBe("https://www.tiktok.com/player/v1/1?autoplay=1");
  });

  it("loads a player ahead of its turn without starting it", () => {
    expect(playerSrc("youtube", "https://www.youtube-nocookie.com/embed/abc?autoplay=1&mute=1", "https://g.example", false)).toBe("https://www.youtube-nocookie.com/embed/abc?autoplay=0&mute=1&origin=https%3A%2F%2Fg.example");
    expect(playerSrc("tiktok", "https://www.tiktok.com/player/v1/1?autoplay=1&muted=1", "https://g.example", false)).toBe("https://www.tiktok.com/player/v1/1?autoplay=0&muted=1");
    expect(playerSrc("instagram", "https://www.instagram.com/reel/abc/embed", "https://g.example", false)).toBe("https://www.instagram.com/reel/abc/embed");
  });

  it("gives a YouTube player another video, and hears when one ends", () => {
    expect(youtubeId("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1")).toBe("dQw4w9WgXcQ");
    expect(youtubeId("https://www.tiktok.com/player/v1/1")).toBeNull();
    expect(JSON.parse(loadMessage("dQw4w9WgXcQ") as string)).toEqual({ event: "command", func: "loadVideoById", args: ["dQw4w9WgXcQ", 0] });
    expect(hasEnded(JSON.stringify({ event: "onStateChange", info: 0 }))).toBe(true);
    expect(hasEnded(JSON.stringify({ event: "infoDelivery", info: { playerState: 0 } }))).toBe(true);
    expect(hasEnded(JSON.stringify({ event: "infoDelivery", info: { currentTime: 0 } }))).toBe(false);
    expect(hasEnded(JSON.stringify({ event: "onStateChange", info: 2 }))).toBe(false);
    expect(hasEnded("x")).toBe(false);
  });

  it("asks each player to play muted, in its own words", () => {
    expect(listenMessages("youtube").map((m) => JSON.parse(m as string))).toEqual([{ event: "listening", id: "gadaboo", channel: "widget" }]);
    expect(playMessages("youtube").map((m) => JSON.parse(m as string).func)).toEqual(["mute", "playVideo"]);
    expect(playMessages("tiktok")).toEqual([
      { type: "mute", "x-tiktok-player": true },
      { type: "play", "x-tiktok-player": true },
    ]);
    // Resuming after a pause keeps the sound as it was, and pausing has its own words.
    expect(playMessages("youtube", false).map((m) => JSON.parse(m as string).func)).toEqual(["playVideo"]);
    expect(playMessages("tiktok", false)).toEqual([{ type: "play", "x-tiktok-player": true }]);
    expect(pauseMessages("youtube").map((m) => JSON.parse(m as string).func)).toEqual(["pauseVideo"]);
    expect(pauseMessages("tiktok")).toEqual([{ type: "pause", "x-tiktok-player": true }]);
    expect(pauseMessages("instagram")).toEqual([]);
    expect(listenMessages("tiktok")).toEqual([]);
    expect(playMessages("instagram")).toEqual([]);
    expect(JSON.parse(soundMessage("youtube", true) as string).func).toBe("unMute");
    expect(soundMessage("tiktok", false)).toEqual({ type: "mute", "x-tiktok-player": true });
    expect(soundMessage("instagram", true)).toBeNull();
  });

  it("reads what YouTube says about playback", () => {
    const say = (o: unknown) => readClipState("youtube", JSON.stringify(o));
    expect(say({ event: "onStateChange", info: 1 })).toBe("playing");
    expect(say({ event: "onStateChange", info: 3 })).toBe("starting");
    expect(say({ event: "onStateChange", info: -1 })).toBe("waiting");
    expect(say({ event: "onStateChange", info: 2 })).toBe("waiting");
    expect(say({ event: "onReady" })).toBe("waiting");
    expect(say({ event: "initialDelivery", info: { playerState: 5, muted: true } })).toBe("waiting");
    expect(say({ event: "infoDelivery", info: { playerState: 1 } })).toBe("playing");
    // Progress reports carry no state.
    expect(say({ event: "infoDelivery", info: { currentTime: 1.2 } })).toBeNull();
    expect(readClipState("youtube", "not json")).toBeNull();
    expect(readClipState("youtube", null)).toBeNull();
    expect(readClipState("youtube", { event: "onStateChange", info: 1 })).toBe("playing");
  });

  it("reads what TikTok says, and ignores messages that aren't from its player", () => {
    expect(readClipState("tiktok", { type: "onStateChange", value: 1, "x-tiktok-player": true })).toBe("playing");
    expect(readClipState("tiktok", { type: "onStateChange", value: 3, "x-tiktok-player": true })).toBe("starting");
    expect(readClipState("tiktok", { type: "onStateChange", value: 2, "x-tiktok-player": true })).toBe("waiting");
    expect(readClipState("tiktok", { type: "onPlayerReady", "x-tiktok-player": true })).toBe("waiting");
    expect(readClipState("tiktok", { type: "onStateChange", value: 1 })).toBeNull();
    expect(readClipState("tiktok", "x")).toBeNull();
    expect(readClipState("instagram", { type: "onStateChange", value: 1, "x-tiktok-player": true })).toBeNull();
  });
});
