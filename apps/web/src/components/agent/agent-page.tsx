"use client";

import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { agentHref, openChat, useAgentChats } from "@/lib/agent-chats";
import { useAuth } from "@/lib/auth";
import { useChatUnread } from "@/lib/chat";
import { useTrip, useTrips } from "@/lib/queries";
import { usePageTitle } from "@/lib/title";
import { useAgentChat, useLatestChat, type AgentChatView } from "@/lib/use-agent-chat";
import { focusSoon, useFold } from "@/lib/use-fold";
import { shortDate } from "@gadaboo/rules";
import { DownIcon, PanelIcon, RouteIcon } from "../icons";
import { MenuChoice, Popover } from "../popover";
import { Button, ErrorNote, Spinner } from "../ui";
import { Composer, DropTarget, useFileDrop } from "./composer";
import { Conversation, DEMO_TURNS, Turns, useStickToEnd } from "./conversation";
import { useChatMenu } from "./menu-context";
import { PlanPanel } from "./plan-panel";

const SUGGESTIONS = ["What's still unbooked?", "Which days are free?", "Move a night between stops"];
/** Below this the plan covers the conversation instead of sitting beside it. */
const NARROW = "(max-width: 1100px)";

/** The Gadaboo agent as a page of its own: one chat, with the chats in the menu and the plan beside it. */
export function AgentPage() {
  const { tripId, chatId } = openChat(usePathname());
  return chatId ? <Chat key={`${tripId}/${chatId}`} tripId={tripId} chatId={chatId} /> : <Latest key={tripId} tripId={tripId} />;
}

/** An address without a chat goes on to the trip's latest one. */
function Latest({ tripId }: { tripId: string }) {
  const router = useRouter();
  const { chatId, error } = useLatestChat(tripId);
  useEffect(() => {
    if (chatId) router.replace(agentHref(tripId, chatId));
  }, [chatId, router, tripId]);
  return <main className="p-6">{error ? <ErrorNote error={error} /> : <Spinner />}</main>;
}

function Chat({ tripId, chatId }: { tripId: string; chatId: string }) {
  const chat = useAgentChat(tripId, chatId);
  const { data, turns, pending } = chat;
  const { me } = useAuth();
  const trip = useTrip(tripId);
  const listed = useAgentChats().data?.find((c) => c.tripId === tripId && c.id === chatId);
  const tripChat = Boolean(useChatUnread(tripId).data?.enabled);
  const menu = useChatMenu();
  const plan = useFold("trippr.agent.plan", NARROW);
  const log = useRef<HTMLDivElement>(null);
  useStickToEnd(log, chat);
  const dropping = useFileDrop(chat);
  const { set: setPlan } = plan;
  const closePlan = useCallback(() => {
    setPlan(false);
    focusSoon("plan-show");
  }, [setPlan]);
  const showPlan = () => {
    setPlan(true);
    if (plan.phone) focusSoon("plan-hide");
  };
  // On a phone the plan covers the conversation, so the keyboard stays out of what is behind it.
  const covered = plan.open && plan.phone && window.matchMedia("(max-width: 767px)").matches;

  const title = listed?.title ?? data?.title ?? (pending?.question || "New chat");
  const tripName = trip.data?.trip.name ?? "";
  usePageTitle(title, tripName);
  const empty = chat.canAsk && !turns.length && !pending;
  // Side by side needs room for two dates and nights in each half.
  const [split] = useState(() => window.matchMedia("(min-width: 640px)").matches);

  return (
    <div className="relative flex min-h-0 flex-1" inert={menu.phone && menu.open}>
      <main inert={covered} className="relative flex min-w-0 flex-1 flex-col text-[15px] leading-relaxed" data-testid="agent-page">
        <header className="flex h-14 shrink-0 items-center gap-1.5 border-b border-line px-1.5 md:px-3">
          {menu.open && !menu.phone ? null : (
            <button
              id="chats-show"
              onClick={() => {
                menu.set(true);
                focusSoon("chats-hide");
              }}
              aria-label="Show chats" title="Show chats" className="grid h-11 w-11 shrink-0 place-items-center rounded-lg text-ink-soft hover:bg-paper-2 hover:text-ink md:h-10 md:w-10">
              <PanelIcon className="h-[18px] w-[18px]" />
            </button>
          )}
          <div className="flex min-w-0 flex-1 items-start max-md:flex-col md:items-center md:gap-1.5">
            <h1 className="title max-w-full truncate text-base font-bold leading-tight md:text-lg" data-testid="chat-title">
              {title}
            </h1>
            <TripPicker tripId={tripId} name={tripName} />
          </div>
          {plan.open ? null : (
            <Button id="plan-show" size="sm" onClick={showPlan} aria-label="Show the plan" className="h-9 max-md:h-11 max-md:w-11 max-md:border-transparent max-md:bg-transparent max-md:px-0">
              <RouteIcon className="h-[18px] w-[18px]" />
              <span className="max-md:hidden">Show plan</span>
            </Button>
          )}
        </header>

        <div
          ref={log}
          className={`overflow-y-auto overscroll-contain px-4 [scrollbar-color:var(--color-line)_transparent] [scrollbar-gutter:stable_both-edges] [scrollbar-width:thin] md:px-5 ${empty ? "mt-auto min-h-0 shrink pb-5 pt-6" : "min-h-0 flex-1 pb-5 pt-5 md:pt-7"}`}
          aria-live="polite"
          aria-busy={Boolean(pending)}
        >
          <div className="mx-auto grid max-w-[720px] grid-cols-1 gap-[26px]">
            {chat.loading ? <Spinner /> : null}
            {chat.loadError ? <ErrorNote error={chat.loadError} /> : null}
            {data?.reason ? <SwitchedOff reason={data.reason} tripId={tripId} /> : null}
            {empty ? (
              <div>
                <h2 className="title text-[27px] font-bold leading-[1.15] [text-wrap:balance] md:text-[32px]">What should we plan{tripName ? ` for ${tripName}` : ""}?</h2>
                <p className="mt-2 text-ink-soft">Ask a question{data?.canPropose ? ", tell me what to change," : ""} or drop in a booking.</p>
              </div>
            ) : null}
            {chat.canAsk ? (
              <Conversation
                chat={chat}
                place={{ tripId, onNavigate: () => {}, canPropose: Boolean(data?.canPropose), split, actorName: me?.name ?? "you", tripChat, onShowPlan: showPlan }}
              />
            ) : null}
            {chat.error ? <ErrorNote error={chat.error} /> : null}
          </div>
        </div>

        {chat.canAsk ? (
          <div className={`shrink-0 px-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] md:px-5 ${empty ? "mb-auto" : ""}`}>
            <div className="mx-auto max-w-[720px]">
              <Composer chat={chat} autoFocus />
              {empty ? <Suggestions chat={chat} canPropose={Boolean(data?.canPropose)} /> : null}
            </div>
          </div>
        ) : null}
        {dropping ? <DropTarget /> : null}
      </main>
      {plan.open ? <PlanPanel tripId={tripId} turns={turns} over={plan.phone} onClose={closePlan} /> : null}
    </div>
  );
}

function Suggestions({ chat, canPropose }: { chat: AgentChatView; canPropose: boolean }) {
  return (
    <div className="mt-2 flex flex-wrap gap-2">
      {SUGGESTIONS.filter((s) => canPropose || !s.startsWith("Move")).map((s) => (
        <Button key={s} onClick={() => void chat.ask(s)} disabled={chat.left === 0} className="h-9 font-medium max-md:h-11">
          {s}
        </Button>
      ))}
    </div>
  );
}

/** Why the agent can't be asked here; the demo account sees a recorded example. */
export function SwitchedOff({ reason, tripId, onNavigate = () => {} }: { reason: "demo" | "off"; tripId: string; onNavigate?: () => void }) {
  return (
    <>
      <div className="rounded-xl border border-line bg-card px-3.5 py-3 text-sm" data-testid="assistant-off">
        {reason === "demo"
          ? "I'm switched off for the demo account, so public visitors don't run up a bill. Here's a recorded example of how I help."
          : "I'm not switched on here, but everything else in Gadaboo works as usual."}
      </div>
      {reason === "demo" ? (
        <>
          <div className="text-xs text-ink-faint">Example conversation</div>
          <Turns turns={DEMO_TURNS} place={{ tripId, onNavigate }} />
        </>
      ) : null}
    </>
  );
}

/** The trip this chat is about. Picking another opens that trip's latest chat. */
function TripPicker({ tripId, name }: { tripId: string; name: string }) {
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const trips = (useTrips().data ?? []).filter((t) => !t.archivedAt || t.id === tripId);
  return (
    <>
      <button
        ref={button}
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        data-testid="agent-trip"
        className="relative inline-flex h-5 max-w-full items-center gap-1 rounded-lg text-[13px] text-ink-soft hover:text-ink max-md:after:absolute max-md:after:-inset-x-2 max-md:after:-bottom-2.5 max-md:after:-top-1 md:h-8 md:px-2 md:hover:bg-paper-2"
      >
        <span className="truncate">{name || "Trip"}</span>
        <DownIcon className="h-3.5 w-3.5 shrink-0" />
      </button>
      {open ? (
        <Popover anchor={button.current} onClose={close} label="Switch trip" under tone="card">
          {trips.map((t) => (
            <MenuChoice key={t.id} href={t.id === tripId ? undefined : agentHref(t.id)} on={t.id === tripId} help={`Starts ${shortDate(t.startDate)}`} onPick={close}>
              {t.name}
            </MenuChoice>
          ))}
        </Popover>
      ) : null}
    </>
  );
}
