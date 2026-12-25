import { expect, it, vi } from "vitest";
import { chatState, chatStateKey, forgetChats, setChatState, startAnswer } from "./agent-store";

it("drops drafts, photo previews and answers when the account changes", () => {
  const revoke = vi.fn();
  vi.stubGlobal("URL", Object.assign(URL, { revokeObjectURL: revoke }));
  const key = chatStateKey("u1", "t1", "main");
  setChatState(key, { draft: "Secret", files: [{ id: "f", file: new File(["x"], "a.png"), kind: "image", url: "blob:1" }] });
  const { signal } = startAnswer(key);
  forgetChats();
  expect(signal.aborted).toBe(true);
  expect(revoke).toHaveBeenCalledWith("blob:1");
  expect(chatState(key)).toMatchObject({ draft: "", files: [] });
  vi.unstubAllGlobals();
});
