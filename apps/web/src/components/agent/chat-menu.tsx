"use client";

import { AGENT_CHAT_TITLE } from "@gadaboo/contracts";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { agentHref, agentPath, groupChats, newChatId, openChat, useAgentChats, useChatEdits, type ListedChat } from "@/lib/agent-chats";
import { chatStateKey, stopAnswer, useAnswering, useChatState } from "@/lib/agent-store";
import { useAuth } from "@/lib/auth";
import { useTripLive } from "@/lib/live";
import { useTrips } from "@/lib/queries";
import { tripTile } from "@/lib/routes";
import { focusSoon, type Fold } from "@/lib/use-fold";
import { Wordmark } from "../brand";
import { BackIcon, DownIcon, MoreIcon, PanelIcon, PlusIcon } from "../icons";
import { MenuChoice, Popover } from "../popover";
import { ErrorNote } from "../ui";

const ROW = "flex w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-sm transition-colors min-h-11 md:min-h-9";
const QUIET = "text-amber-soft hover:bg-board-2 hover:text-amber";

/** The agent page's menu, in place of the app's: New chat, and every trip with my chats under it. */
export function ChatMenu({ fold, path, account }: { fold: Fold; path: string; account: ReactNode }) {
  const { open, phone, set } = fold;
  const router = useRouter();
  const { tripId, chatId } = openChat(path);
  const trips = useTrips();
  const chats = useAgentChats();
  // The page stays live while it is open: the group's changes show in the plan.
  useTripLive(tripId);
  const [shown, setShown] = useState<Record<string, boolean>>({});
  const { me } = useAuth();
  const answering = useAnswering().filter((a) => a.userId === me?.id);
  const groups = groupChats(trips.data ?? [], chats.data ?? [], { tripId, chatId }, answering);

  // Leaving the page stops answers still coming in; moving between its chats doesn't.
  useEffect(
    () => () => {
      setTimeout(() => {
        if (!agentPath(window.location.pathname)) stopAnswer();
      });
    },
    [],
  );
  const hide = useCallback(() => {
    set(false);
    focusSoon("chats-show");
  }, [set]);
  useEffect(() => {
    if (!phone || !open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !e.defaultPrevented && hide();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [hide, open, phone]);

  const start = () => {
    // One empty chat is enough: the open one, when nothing was asked in it yet.
    const current = groups.find((g) => g.trip.id === tripId)?.chats.find((c) => c.id === chatId);
    if (!current?.unsaved || current.answering) router.push(agentHref(tripId, newChatId()));
    else document.getElementById("assistant-question")?.focus();
    if (phone) set(false);
  };

  return (
    <aside
      className={`flex shrink-0 flex-col gap-2.5 bg-board px-2.5 py-3 text-amber-soft transition-[margin,visibility] duration-200 ease-out print:hidden ${
        phone ? `fixed inset-y-0 left-0 z-40 w-[300px] ${open ? "" : "invisible -ml-[300px]"}` : `relative z-40 h-dvh w-[272px] ${open ? "" : "invisible -ml-[272px]"}`
      }`}
      aria-label="Chats"
      data-testid="chat-menu"
      data-fold={open ? "out" : "in"}
    >
      <div className="flex items-center justify-between pl-2">
        <Link href="/" className="text-xl text-amber" aria-label="Gadaboo, all trips">
          <Wordmark />
        </Link>
        <button id="chats-hide" onClick={hide} aria-label="Hide chats" title="Hide chats" className="grid h-11 w-11 place-items-center rounded-lg hover:bg-board-3 hover:text-amber md:h-10 md:w-10">
          <PanelIcon className="h-[18px] w-[18px]" />
        </button>
      </div>
      <Link href={`/trips/${tripId}`} className={`${ROW} ${QUIET}`}>
        <BackIcon className="h-[18px] w-[18px] shrink-0" />
        Back to the trip
      </Link>
      <button onClick={start} className={`${ROW} bg-accent font-semibold text-on-accent hover:bg-accent-hover md:min-h-10`} data-testid="new-chat">
        <PlusIcon className="h-[18px] w-[18px] shrink-0" />
        New chat
      </button>
      <nav aria-label="Trips and chats" className="-mx-1 mt-1 min-h-0 flex-1 overflow-y-auto px-1 [scrollbar-color:var(--color-board-3)_transparent] [scrollbar-width:thin]">
        {chats.error && !chats.data ? <OnCard error={chats.error} /> : null}
        {groups.map(({ trip, chats: mine }) => {
          const unfolded = shown[trip.id] ?? trip.id === tripId;
          return (
            <div key={trip.id}>
              <button
                onClick={() => setShown((s) => ({ ...s, [trip.id]: !unfolded }))}
                aria-expanded={unfolded}
                className={`${ROW} min-h-11 font-semibold text-amber hover:bg-board-2 md:min-h-11`}
              >
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-md bg-board-3 font-mono text-[10px] font-semibold">{tripTile(trip.name)}</span>
                <span className="min-w-0 flex-1 truncate">{trip.name}</span>
                <DownIcon className={`h-4 w-4 shrink-0 text-amber-soft transition-transform duration-150 ${unfolded ? "" : "-rotate-90"}`} />
              </button>
              {unfolded ? (
                <ul className="mb-2.5 grid grid-cols-1 gap-px">
                  {mine.map((chat) => (
                    <ChatRow key={chat.id} chat={chat} current={trip.id === tripId && chat.id === chatId} onOpen={() => phone && set(false)} />
                  ))}
                  {/* A trip with no chats yet: this opens an empty one. */}
                  {!mine.length && !chats.isPending ? (
                    <li>
                      <Link href={agentHref(trip.id)} onClick={() => phone && set(false)} className={`${ROW} pl-12 ${QUIET}`}>
                        Start a chat
                      </Link>
                    </li>
                  ) : null}
                </ul>
              ) : null}
            </div>
          );
        })}
      </nav>
      <div className="border-t border-board-3 pt-2">{account}</div>
    </aside>
  );
}

/** An error on the black menu, on a card so it reads by day too. */
const OnCard = ({ error }: { error: unknown }) => (
  <div className="my-1 rounded-lg bg-card">
    <ErrorNote error={error} />
  </div>
);

/** One chat: a link, and its ⋯ menu to rename or delete it. */
function ChatRow({ chat, current, onOpen }: { chat: ListedChat; current: boolean; onOpen: () => void }) {
  const router = useRouter();
  const { me } = useAuth();
  const { rename, remove } = useChatEdits();
  const { pending } = useChatState(chatStateKey(me?.id ?? "", chat.tripId, chat.id));
  const more = useRef<HTMLButtonElement>(null);
  const [menu, setMenu] = useState(false);
  const [name, setName] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const close = useCallback(() => setMenu(false), []);

  const cancelled = useRef(false);

  const saveName = async () => {
    if (cancelled.current) return;
    const next = name?.trim();
    setName(null);
    if (!next || next === chat.title) return;
    setError(null);
    await rename(chat, next).catch(setError);
  };
  const drop = async () => {
    setMenu(false);
    setError(null);
    try {
      stopAnswer(chatStateKey(me?.id ?? "", chat.tripId, chat.id));
      await remove(chat);
      // The trip's latest chat takes its place, or an empty one.
      if (current) router.replace(agentHref(chat.tripId));
    } catch (e) {
      setError(e);
    }
  };

  return (
    <li className="group relative" data-testid="chat-row">
      {name !== null ? (
        <input
          autoFocus
          value={name}
          maxLength={AGENT_CHAT_TITLE}
          aria-label="Chat name"
          onFocus={(e) => e.target.select()}
          onChange={(e) => setName(e.target.value)}
          onBlur={() => void saveName()}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing) e.currentTarget.blur();
            if (e.key === "Escape") {
              e.stopPropagation();
              // Taking the box away can count as leaving it, which would save.
              cancelled.current = true;
              setName(null);
            }
          }}
          className="ml-[38px] h-11 w-[calc(100%-40px)] rounded-lg border border-[#8cb8ff] bg-board-2 px-2.5 text-base text-amber outline-none md:h-9 md:text-sm"
        />
      ) : (
        <>
          <Link
            href={agentHref(chat.tripId, chat.id)}
            aria-current={current ? "page" : undefined}
            onClick={onOpen}
            className={`${ROW} pl-12 ${chat.unsaved ? "" : "pr-11 md:pr-10"} ${current ? "bg-board-3 font-medium text-amber" : QUIET}`}
          >
            <span className="min-w-0 flex-1 truncate">{chat.title}</span>
            {pending ? <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-accent" title="Answering" /> : null}
          </Link>
          {chat.unsaved ? null : (
            <button
              ref={more}
              onClick={() => setMenu((m) => !m)}
              aria-haspopup="menu"
              aria-expanded={menu}
              aria-label={`Options for ${chat.title}`}
              className={`absolute right-0 top-0 grid h-11 w-11 place-items-center rounded-lg text-amber-soft hover:bg-board-3 hover:text-amber md:right-0.5 md:top-0.5 md:h-8 md:w-8 ${
                current || menu ? "" : "md:opacity-0 md:focus-visible:opacity-100 md:group-hover:opacity-100"
              }`}
            >
              <MoreIcon className="h-[18px] w-[18px]" />
            </button>
          )}
        </>
      )}
      {menu ? (
        <Popover anchor={more.current} onClose={close} label={`Options for ${chat.title}`} under tone="card">
          <MenuChoice
            onPick={() => {
              setMenu(false);
              cancelled.current = false;
              setName(chat.title);
            }}
          >
            Rename
          </MenuChoice>
          <MenuChoice danger help="Its files go too" onPick={() => void drop()}>
            Delete chat
          </MenuChoice>
        </Popover>
      ) : null}
      {error ? <OnCard error={error} /> : null}
    </li>
  );
}
