"use client";

import { ASSISTANT_SUGGESTIONS } from "@gadaboo/contracts";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { agentHref, newChatId } from "@/lib/agent-chats";
import { chatState, chatStateKey, setChatState, stopAnswer } from "@/lib/agent-store";
import { useAuth } from "@/lib/auth";
import { useChatUnread } from "@/lib/chat";
import { useAgentChat, useLatestChat } from "@/lib/use-agent-chat";
import { SwitchedOff } from "./agent/agent-page";
import { Composer, DropTarget, useFileDrop } from "./agent/composer";
import { Conversation, useStickToEnd } from "./agent/conversation";
import { ExpandIcon, PlusIcon, XIcon } from "./icons";
import { ErrorNote, Spinner } from "./ui";

const HEAD_BUTTON = "grid h-11 w-11 shrink-0 place-items-center rounded-lg hover:bg-board-3";

/**
 * The Gadaboo agent in a drawer, for a quick question beside whatever page is open. It shows the trip's latest chat;
 * the expand button carries that chat, with anything half written or still being answered, to the full page
 * (components/agent). Loaded on demand from the Gadaboo agent button, so none of this is in the main bundle.
 *
 * `initialDraft` fills the message box when the drawer opens (Today's "Ask Gadaboo"); nothing is sent until the
 * member sends it.
 */
export default function AssistantPanel({ tripId, onClose, initialDraft }: { tripId: string; onClose: () => void; initialDraft?: string }) {
  const router = useRouter();
  const { me } = useAuth();
  const { chatId, setChatId, error: latestError } = useLatestChat(tripId);
  const chat = useAgentChat(tripId, chatId);
  const { data, turns, pending, canAsk } = chat;
  const tripChat = Boolean(useChatUnread(tripId).data?.enabled);
  const dropping = useFileDrop(chat);
  const panel = useRef<HTMLDivElement>(null);
  const log = useRef<HTMLDivElement>(null);
  useStickToEnd(log, chat);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // Closing the drawer stops an answer still coming in; expanding it doesn't.
  const key = chatId ? chatStateKey(me?.id ?? "", tripId, chatId) : null;
  const open = useRef<{ key: string | null; expanding: boolean }>({ key: null, expanding: false });
  open.current.key = key;
  useEffect(() => {
    panel.current?.focus();
    const now = open.current;
    return () => {
      if (now.key && !now.expanding) stopAnswer(now.key);
    };
  }, []);

  useEffect(() => {
    if (key && initialDraft && !chatState(key).draft) setChatState(key, { draft: initialDraft });
  }, [initialDraft, key]);

  const expand = () => {
    open.current.expanding = true;
    router.push(agentHref(tripId, chatId ?? undefined));
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Gadaboo agent">
      <button className="stage-backdrop absolute inset-0 hidden bg-board/40 sm:block" aria-label="Close the Gadaboo agent" onClick={onClose} />
      <div ref={panel} tabIndex={-1} className="stage-drawer relative flex h-[100dvh] w-full flex-col bg-paper text-ink shadow-2xl focus:outline-none sm:max-w-md" data-testid="assistant-panel">
        <div className="flex items-center gap-1 bg-board py-2 pl-4 pr-2 pt-[max(0.5rem,env(safe-area-inset-top))] text-amber-soft">
          <h2 className="title min-w-0 flex-1 truncate text-xl font-semibold text-amber">Gadaboo agent</h2>
          {canAsk && turns.length ? (
            <button onClick={() => setChatId(newChatId())} disabled={Boolean(pending)} className={`${HEAD_BUTTON} disabled:opacity-50`} aria-label="New chat" title="New chat">
              <PlusIcon />
            </button>
          ) : null}
          <button onClick={expand} className={HEAD_BUTTON} aria-label="Open the full page" title="Open the full page" data-testid="assistant-expand">
            <ExpandIcon />
          </button>
          <button onClick={onClose} className={HEAD_BUTTON} aria-label="Close">
            <XIcon />
          </button>
        </div>

        <div ref={log} className="flex-1 overflow-y-auto overscroll-contain p-4 text-sm leading-relaxed" aria-live="polite" aria-busy={Boolean(pending)}>
          <div className="grid grid-cols-1 gap-5">
            {chat.loading && !latestError ? <Spinner /> : null}
            {latestError || chat.loadError ? <ErrorNote error={latestError ?? chat.loadError} /> : null}
            {data?.reason ? <SwitchedOff reason={data.reason} tripId={tripId} onNavigate={onClose} /> : null}
            {canAsk && !turns.length && !pending ? (
              <div className="space-y-2">
                <p className="text-ink-soft">
                  {data?.canPropose ? "Ask me anything about this trip, or tell me what to change." : "Ask me anything about this trip. I can read the plan but not change it."}
                </p>
                <div className="flex flex-col items-start gap-1.5">
                  {ASSISTANT_SUGGESTIONS.map((s) => (
                    <button
                      key={s}
                      onClick={() => void chat.ask(s)}
                      disabled={chat.left === 0}
                      className="min-h-11 rounded-full border border-line bg-card px-3 py-1.5 text-left text-sm hover:border-ink-faint disabled:opacity-50 sm:min-h-0"
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
            {canAsk ? <Conversation chat={chat} place={{ tripId, onNavigate: onClose, canPropose: Boolean(data?.canPropose), actorName: me?.name ?? "you", tripChat }} /> : null}
            {chat.error ? <ErrorNote error={chat.error} /> : null}
          </div>
        </div>

        {canAsk ? (
          <div className="px-3 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
            <Composer chat={chat} />
          </div>
        ) : null}
        {dropping ? <DropTarget /> : null}
      </div>
    </div>
  );
}
