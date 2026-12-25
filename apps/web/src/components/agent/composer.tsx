"use client";

import { ASSISTANT_MAX_MESSAGE } from "@gadaboo/contracts";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { FILE_ACCEPT } from "@/lib/agent-files";
import type { AgentChatView } from "@/lib/use-agent-chat";
import { DownIcon, PlusIcon, SendIcon, StopIcon } from "../icons";
import { MenuChoice, Popover } from "../popover";
import { VoiceButton } from "../voice-button";
import { FileTile } from "./conversation";

const ICON = "grid h-11 w-11 shrink-0 place-items-center rounded-lg transition-colors md:h-10 md:w-10 disabled:opacity-50";

/** As tall as its words, up to the most its style allows. */
function fitHeight(el: HTMLTextAreaElement) {
  el.style.height = "auto";
  el.style.height = `${el.scrollHeight}px`;
}

/** The message box: words, photos and PDFs (by button or paste), a voice message, and how the agent makes changes. */
export function Composer({ chat, autoFocus = false }: { chat: AgentChatView; autoFocus?: boolean }) {
  const { data, draft, files, pending, left, note, setDraft, add, removeFile, ask, stop } = chat;
  const input = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const out = left === 0;
  const canSend = !pending && !out && Boolean(draft.trim() || files.length);

  useLayoutEffect(() => {
    if (input.current) fitHeight(input.current);
  }, [draft]);
  // Its width changes when the menu or the plan folds and when a phone is turned, and the words then wrap differently.
  useEffect(() => {
    const el = input.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    let width = el.clientWidth;
    const observer = new ResizeObserver(() => {
      if (el.clientWidth === width) return;
      width = el.clientWidth;
      fitHeight(el);
    });
    fitHeight(el);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  // Not on a phone, where it would bring the keyboard up over the page.
  useEffect(() => {
    if (autoFocus && window.matchMedia("(pointer: fine)").matches) input.current?.focus();
  }, [autoFocus, chat.chatId]);

  const send = () => {
    if (canSend) void ask(draft);
  };
  const take = (list: FileList | null) => {
    if (list?.length) void add([...list]);
    input.current?.focus();
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
    >
      <div className="rounded-2xl border border-line bg-card p-2 shadow-[var(--lift)] transition-colors focus-within:border-ink-faint">
        {files.length ? (
          <div className="flex flex-wrap gap-2 px-1 pb-1.5 pt-1">
            {files.map((f) => (
              <FileTile key={f.id} name={f.file.name} kind={f.kind} bytes={f.file.size} url={f.url} onRemove={() => removeFile(f.id)} />
            ))}
          </div>
        ) : null}
        <label htmlFor="assistant-question" className="sr-only">
          Message Gadaboo
        </label>
        <textarea
          id="assistant-question"
          ref={input}
          rows={1}
          value={draft}
          maxLength={ASSISTANT_MAX_MESSAGE}
          placeholder={files.length ? "Ask about it, or just send it" : "Message Gadaboo"}
          disabled={out}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
            e.preventDefault();
            send();
          }}
          onPaste={(e) => {
            // Text copied from a document can bring a picture of itself along: the words are what was meant.
            if (!e.clipboardData.files.length || e.clipboardData.getData("text/plain")) return;
            e.preventDefault();
            take(e.clipboardData.files);
          }}
          className="block max-h-[200px] w-full resize-none bg-transparent px-2.5 py-2 text-base leading-normal text-ink outline-none! placeholder:text-ink-faint"
        />
        <div className="flex items-center gap-0.5">
          <input
            ref={picker}
            type="file"
            multiple
            accept={FILE_ACCEPT}
            className="hidden"
            tabIndex={-1}
            aria-label="Add photos or PDFs"
            data-testid="assistant-files"
            onChange={(e) => {
              take(e.target.files);
              e.target.value = "";
            }}
          />
          <button type="button" onClick={() => picker.current?.click()} disabled={out} className={`${ICON} text-ink-soft hover:bg-paper-2 hover:text-ink`} aria-label="Add photos or PDFs" title="Add photos or PDFs">
            <PlusIcon className="h-[18px] w-[18px]" />
          </button>
          {data?.canPropose ? <HowItChanges askFirst={Boolean(data.askFirst)} onPick={chat.setAskFirst} /> : null}
          <span className="flex-1" />
          {pending ? (
            <button type="button" onClick={stop} className={`${ICON} bg-accent text-on-accent hover:bg-accent-hover`} aria-label="Stop" title="Stop">
              <StopIcon className="h-[18px] w-[18px]" />
            </button>
          ) : (
            <>
              <VoiceButton quiet label="Voice message: hold to talk" onClip={(clip) => void ask("", { clip })} disabled={out} />
              <button
                type="submit"
                disabled={!canSend}
                className={`${ICON} bg-accent text-on-accent hover:bg-accent-hover disabled:bg-paper-2 disabled:text-ink-faint disabled:opacity-100`}
                aria-label="Send"
                title="Send"
              >
                <SendIcon className="h-[18px] w-[18px]" />
              </button>
            </>
          )}
        </div>
      </div>
      <p className="mt-1.5 min-h-[18px] text-center text-xs text-ink-faint" role="status" data-testid="assistant-note">
        {note ?? (out ? "That's all the questions I can answer today. Ask me again tomorrow." : data ? `${left} of ${data.dailyLimit} questions left today` : "")}
      </p>
    </form>
  );
}

/** Whether small changes are made straight away or every change waits for a yes: the member's own setting. */
function HowItChanges({ askFirst, onPick }: { askFirst: boolean; onPick: (askFirst: boolean) => Promise<void> }) {
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const pick = (next: boolean) => {
    close();
    button.current?.focus();
    if (next !== askFirst) void onPick(next);
  };
  return (
    <>
      <button
        ref={button}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        data-testid="assistant-ask-first"
        className="inline-flex h-11 min-w-0 items-center gap-1 rounded-lg px-2 text-[13px] text-ink-soft hover:bg-paper-2 hover:text-ink md:h-9"
      >
        <span className="truncate">{askFirst ? "Asks before changes" : "Makes small changes"}</span>
        <DownIcon className="h-3.5 w-3.5 shrink-0" />
      </button>
      {open ? (
        <Popover anchor={button.current} onClose={close} label="How Gadaboo makes changes" under tone="card">
          <MenuChoice on={!askFirst} help="Each one has an Undo. Bigger ones ask first." onPick={() => pick(false)}>
            Makes small changes
          </MenuChoice>
          <MenuChoice on={askFirst} help="Nothing changes until you approve it." onPick={() => pick(true)}>
            Asks before changes
          </MenuChoice>
        </Popover>
      ) : null}
    </>
  );
}

/** Files dragged over the window, wherever they are let go. Gives whether to show the drop target. */
export function useFileDrop(chat: AgentChatView): boolean {
  const [over, setOver] = useState(false);
  const { add, canAsk } = chat;
  useEffect(() => {
    if (!canAsk) return;
    const files = (e: DragEvent) => Boolean(e.dataTransfer?.types.includes("Files"));
    const drag = (e: DragEvent) => {
      if (!files(e)) return;
      e.preventDefault();
      setOver(true);
    };
    const leave = (e: DragEvent) => {
      // No element is being entered: the pointer left the window.
      if (!e.relatedTarget) setOver(false);
    };
    const drop = (e: DragEvent) => {
      if (!files(e)) return;
      e.preventDefault();
      setOver(false);
      void add([...e.dataTransfer!.files]);
    };
    document.addEventListener("dragenter", drag);
    document.addEventListener("dragover", drag);
    document.addEventListener("dragleave", leave);
    document.addEventListener("drop", drop);
    return () => {
      document.removeEventListener("dragenter", drag);
      document.removeEventListener("dragover", drag);
      document.removeEventListener("dragleave", leave);
      document.removeEventListener("drop", drop);
    };
  }, [add, canAsk]);
  return over && canAsk;
}

export const DropTarget = () => (
  <div
    className="pointer-events-none absolute inset-2 z-20 grid place-items-center rounded-2xl border-2 border-dashed border-sky bg-paper/90 text-center font-semibold"
    data-testid="assistant-drop"
  >
    <div>
      Drop to add to your message
      <span className="block font-normal text-ink-soft">Up to 3 photos or PDFs, 10 MB each</span>
    </div>
  </div>
);
