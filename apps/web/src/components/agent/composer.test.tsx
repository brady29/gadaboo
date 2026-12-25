import { cleanup, createEvent, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AgentChatView } from "@/lib/use-agent-chat";
import { Composer } from "./composer";

afterEach(cleanup);

const view = (patch: Partial<AgentChatView> = {}) =>
  ({
    chatId: "main",
    data: { canPropose: true, askFirst: false, dailyLimit: 60 },
    draft: "",
    files: [],
    pending: null,
    left: 48,
    note: null,
    error: null,
    setDraft: vi.fn(),
    add: vi.fn(async () => {}),
    removeFile: vi.fn(),
    ask: vi.fn(async () => {}),
    stop: vi.fn(),
    setAskFirst: vi.fn(async () => {}),
    ...patch,
  }) as unknown as AgentChatView;
const box = () => screen.getByLabelText("Message Gadaboo");
const file = { id: "f1", file: new File(["x"], "ticket.pdf", { type: "application/pdf" }), kind: "pdf" as const, url: null };

describe("the message box", () => {
  it("sends on Enter, but not on Shift+Enter or with nothing written", () => {
    const chat = view({ draft: "Which days are free?" });
    const { rerender } = render(<Composer chat={chat} />);
    fireEvent.keyDown(box(), { key: "Enter", shiftKey: true });
    expect(chat.ask).not.toHaveBeenCalled();
    fireEvent.keyDown(box(), { key: "Enter" });
    expect(chat.ask).toHaveBeenCalledWith("Which days are free?");

    const empty = view({ draft: "  " });
    rerender(<Composer chat={empty} />);
    expect((screen.getByRole("button", { name: "Send" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.keyDown(box(), { key: "Enter" });
    expect(empty.ask).not.toHaveBeenCalled();
  });

  it("sends files without words, and takes one off", () => {
    const chat = view({ files: [file] });
    render(<Composer chat={chat} />);
    fireEvent.click(screen.getByRole("button", { name: "Remove ticket.pdf" }));
    expect(chat.removeFile).toHaveBeenCalledWith("f1");
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(chat.ask).toHaveBeenCalledWith("");
  });

  it("adds a pasted photo, but pastes the words when there are words", () => {
    const chat = view();
    render(<Composer chat={chat} />);
    const photo = new File(["x"], "shot.png", { type: "image/png" });
    const paste = (words: string) => {
      const event = createEvent.paste(box(), { clipboardData: { files: [photo], getData: () => words } });
      fireEvent(box(), event);
      return event.defaultPrevented;
    };
    expect(paste("A row from a sheet")).toBe(false);
    expect(chat.add).not.toHaveBeenCalled();
    expect(paste("")).toBe(true);
    expect(chat.add).toHaveBeenCalledWith([photo]);
  });

  it("stops an answer, keeping what is typed meanwhile", () => {
    const chat = view({ draft: "Next one", pending: {} as AgentChatView["pending"] });
    render(<Composer chat={chat} />);
    fireEvent.keyDown(box(), { key: "Enter" });
    expect(chat.ask).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Stop" }));
    expect(chat.stop).toHaveBeenCalled();
  });

  it("switches to asking first, and closes at the daily limit", () => {
    const chat = view();
    const { rerender } = render(<Composer chat={chat} />);
    expect(screen.getByRole("status").textContent).toBe("48 of 60 questions left today");
    fireEvent.click(screen.getByRole("button", { name: "Makes small changes" }));
    fireEvent.click(screen.getByRole("menuitemradio", { name: /Asks before changes/ }));
    expect(chat.setAskFirst).toHaveBeenCalledWith(true);
    rerender(<Composer chat={view({ left: 0, draft: "More" })} />);
    expect((box() as HTMLTextAreaElement).disabled).toBe(true);
    expect(screen.getByRole("status").textContent).toContain("Ask me again tomorrow.");
  });
});
