"use client";

import { assistantFocusIds, canRetry, hasRefs, type AssistantAttachment, type AssistantRefLabel, type AssistantTurn, type FileUrl } from "@gadaboo/contracts";
import type { GuideInline } from "@gadaboo/rules";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { Fragment, useEffect, useRef, type ReactNode, type RefObject } from "react";
import { fileSize } from "@/lib/agent-files";
import { answerPlain, parseAnswer } from "@/lib/answer-text";
import { api } from "@/lib/api";
import { mapHref, nodeId } from "@/lib/assistant";
import { keys } from "@/lib/query-keys";
import type { AgentChatView } from "@/lib/use-agent-chat";
import { CopyIcon, DownIcon, MicIcon, RetryIcon, XIcon } from "../icons";
import { Spinner } from "../ui";
import { BookingOfferCard, ChangeCard, ProposalCard, SuggestionsForEditors } from "./cards";

const CHIP_STYLE: Record<AssistantRefLabel["kind"], string> = {
  stop: "border-board/30 bg-board/5",
  city: "border-board/30 bg-board/5",
  activity: "border-tag-food/50 bg-tag-food/10",
  leg: "border-sky/40 bg-sky/10",
  hotel: "border-ok/40 bg-ok/10",
};
const CHIP_KIND: Record<AssistantRefLabel["kind"], string> = { stop: "Stop", city: "City", activity: "Activity", leg: "Ticket", hotel: "Hotel" };

const refsTo = (cityCodes: string[]) => ({ stopIds: [], activityIds: [], legIds: [], hotelIds: [], cityCodes });

/** A recorded conversation shown to the demo account, which can't ask (it would spend real money). */
export const DEMO_TURNS: AssistantTurn[] = [
  { role: "user", text: "Is there a train from Fukuoka to Nagasaki?", at: "" },
  {
    role: "assistant",
    text: "Yes. Trains from Hakata to Nagasaki run a few times an hour and take about 1.5 hours, with a quick change to the shinkansen at Takeo-Onsen. Fukuoka is already on the current route, so a night in Nagasaki would fit just after it.",
    at: "",
    tools: ["Looking for a way from FUK to NGS…", "Looking at the route…"],
    labels: [
      { kind: "city", id: "FUK", label: "Fukuoka" },
      { kind: "city", id: "NGS", label: "Nagasaki" },
    ],
    refs: refsTo(["FUK", "NGS"]),
  },
  { role: "user", text: "Which days are free?", at: "" },
  {
    role: "assistant",
    text: "Most days after Osaka have nothing planned yet. Arrival days are taken up by travel, so the best open days for a day trip are the middle days of the longer stops, like Kyoto and Seoul.",
    at: "",
    tools: ["Checking the day-by-day plan…"],
    labels: [
      { kind: "city", id: "UKY", label: "Kyoto" },
      { kind: "city", id: "SEL", label: "Seoul" },
    ],
    refs: refsTo(["UKY", "SEL"]),
  },
];

function Inline({ pieces }: { pieces: GuideInline[] }): ReactNode {
  return pieces.map((p, i) => {
    switch (p.kind) {
      case "text":
        return <Fragment key={i}>{p.text}</Fragment>;
      case "strong":
        return (
          <strong key={i} className="font-semibold">
            <Inline pieces={p.children} />
          </strong>
        );
      case "em":
        return (
          <em key={i}>
            <Inline pieces={p.children} />
          </em>
        );
      case "link":
        return (
          <a key={i} href={p.href} target="_blank" rel="noopener noreferrer nofollow ugc" className="text-sky underline underline-offset-[3px]">
            {p.text}
          </a>
        );
      case "mention":
        return <Fragment key={i}>{p.label}</Fragment>;
    }
  });
}

/** An answer's words, drawn as React elements, so any HTML in them only ever shows as text. */
export function AnswerText({ text }: { text: string }) {
  return (
    <div className="space-y-2.5 break-words">
      {parseAnswer(text).map((block, i) => {
        if (block.kind === "paragraph")
          return (
            <p key={i}>
              {block.lines.map((line, j) => (
                <Fragment key={j}>
                  {j ? <br /> : null}
                  <Inline pieces={line} />
                </Fragment>
              ))}
            </p>
          );
        const items = block.items.map((item, j) => (
          <li key={j}>
            <Inline pieces={item} />
          </li>
        ));
        return block.ordered ? (
          <ol key={i} start={block.start} className="list-decimal space-y-1 pl-5 marker:text-ink-faint">
            {items}
          </ol>
        ) : (
          <ul key={i} className="list-disc space-y-1 pl-5 marker:text-ink-faint">
            {items}
          </ul>
        );
      })}
    </div>
  );
}

/** What the agent looked at: how many things, and which on request. */
function Checked({ tools }: { tools: string[] }) {
  if (!tools.length) return null;
  return (
    <details className="group mb-2 text-[13px] text-ink-faint">
      <summary className="flex min-h-6 w-max cursor-pointer list-none items-center gap-1 hover:text-ink max-md:min-h-11 [&::-webkit-details-marker]:hidden">
        Checked {tools.length} {tools.length === 1 ? "thing" : "things"}
        <DownIcon className="h-3.5 w-3.5 -rotate-90 transition-transform duration-150 group-open:rotate-0" />
      </summary>
      <ul className="mt-1 space-y-0.5">
        {tools.map((t, i) => (
          <li key={i}>{t.replace(/…$/, "")}</li>
        ))}
      </ul>
    </details>
  );
}

/** A photo or PDF as a small tile: its picture or kind, its name and its size. */
export function FileTile({ name, kind, bytes, url, href, onRemove }: { name: string; kind: "image" | "pdf"; bytes: number; url?: string | null; href?: string; onRemove?: () => void }) {
  const inside = (
    <>
      {url && kind === "image" ? (
        <img src={url} alt="" className="h-9 w-9 shrink-0 rounded-md object-cover" />
      ) : (
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-md bg-paper-2 font-mono text-[10px] font-semibold">{kind === "pdf" ? "PDF" : "IMG"}</span>
      )}
      <span className="min-w-0">
        <span className="block truncate font-semibold">{name}</span>
        <span className="block text-ink-faint">
          {kind === "pdf" ? "PDF" : "Photo"}, {fileSize(bytes)}
        </span>
      </span>
    </>
  );
  const look = "flex max-w-[250px] items-center gap-2.5 rounded-xl border border-line bg-card p-1.5 pr-3 text-left text-[13px] leading-snug";
  if (href)
    return (
      <a href={href} target="_blank" rel="noreferrer" className={`${look} hover:border-ink-faint`} data-testid="assistant-file">
        {inside}
      </a>
    );
  return (
    <div className={look} data-testid="assistant-file">
      {inside}
      {onRemove ? (
        <button type="button" onClick={onRemove} aria-label={`Remove ${name}`} className="-mr-2 grid h-7 w-7 shrink-0 place-items-center rounded-lg text-ink-soft hover:bg-paper-2 hover:text-ink max-md:h-11 max-md:w-11">
          <XIcon className="h-4 w-4" />
        </button>
      ) : null}
    </div>
  );
}

/** A file kept with a message, opened through a short-lived address only its sender can get. */
function KeptFile({ file }: { file: AssistantAttachment }) {
  const { data } = useQuery({
    queryKey: keys.file(file.fileId ?? ""),
    queryFn: () => api<FileUrl>(`/files/${file.fileId}`),
    enabled: Boolean(file.fileId),
    // The address works for five minutes: a page left open gets a new one before that.
    staleTime: 4 * 60_000,
    refetchInterval: 4 * 60_000,
  });
  return <FileTile name={file.name} kind={file.kind} bytes={file.bytes} url={data?.url} href={data?.url} />;
}

/** The member's own message. A voice message shows what Gadaboo heard; tapping it puts the words in the box to fix. */
function Question({ text, input, files, onEdit }: { text: string; input?: AssistantTurn["input"]; files?: ReactNode; onEdit?: (text: string) => void }) {
  const bubble = "whitespace-pre-wrap rounded-2xl bg-paper-2 px-[15px] py-2.5 text-left [overflow-wrap:anywhere]";
  const heard = (
    <span className="mb-0.5 flex items-center gap-1 text-xs text-ink-faint">
      <MicIcon className="h-3 w-3" />
      {onEdit ? "Heard. Tap to edit" : "Heard"}
    </span>
  );
  return (
    <div className="ml-auto grid w-fit max-w-[90%] justify-items-end gap-1.5 md:max-w-[82%]" data-testid="assistant-question">
      {files ? <div className="flex flex-wrap justify-end gap-2">{files}</div> : null}
      {!text ? null : input === "voice" && onEdit ? (
        <button type="button" className={`${bubble} hover:bg-line`} onClick={() => onEdit(text)} data-testid="assistant-transcript" title="Edit and send again">
          {heard}
          {text}
        </button>
      ) : (
        <div className={bubble}>
          {input === "voice" ? heard : null}
          {text}
        </div>
      )}
    </div>
  );
}

interface Place {
  tripId: string;
  /** A link in the answer was followed (the drawer closes). */
  onNavigate: () => void;
  canPropose?: boolean;
  /** Before and After side by side. */
  split?: boolean;
  actorName?: string;
  /** Trip chat is on, so a viewer's suggestions can be posted there. */
  tripChat?: boolean;
  onShowPlan?: () => void;
}

const TOOL = "grid h-9 w-9 place-items-center rounded-lg text-ink-faint hover:bg-paper-2 hover:text-ink max-md:h-11 max-md:w-11";

function Answer({ turn, place, onRetry, onCopied }: { turn: AssistantTurn; place: Place; onRetry?: () => void; onCopied?: (note: string) => void }) {
  const { tripId, onNavigate, canPropose = false, split = false, actorName = "you", tripChat = false, onShowPlan } = place;
  const labels = turn.labels ?? [];
  const bookings = canPropose ? (turn.bookings ?? []) : [];
  const proposals = canPropose ? (turn.proposals ?? []) : [];
  const changes = canPropose ? (turn.changes ?? []) : [];
  const copy = () =>
    navigator.clipboard.writeText(answerPlain(turn.text)).then(
      () => onCopied?.("Copied"),
      () => onCopied?.("Couldn't copy"),
    );
  return (
    <div className="min-w-0" data-testid="assistant-answer">
      <Checked tools={turn.tools ?? []} />
      {turn.text ? <AnswerText text={turn.text} /> : null}
      {turn.error ? <p className={`mt-1 text-xs ${turn.error === "Stopped." ? "text-ink-faint" : "text-err"}`}>{turn.error}</p> : null}
      {changes.length ? (
        <ul className="mt-2.5 space-y-2" aria-label="Changes made">
          {changes.map((c) => (
            <ChangeCard key={c.changeSetId} change={c} tripId={tripId} actorName={actorName} onNavigate={onNavigate} split={split} onShowPlan={onShowPlan} />
          ))}
        </ul>
      ) : null}
      {proposals.length ? (
        <ul className="mt-2.5 space-y-2" aria-label="Suggested changes">
          {proposals.map((p) => (
            <ProposalCard key={p.id} proposal={p} tripId={tripId} onNavigate={onNavigate} split={split} />
          ))}
        </ul>
      ) : null}
      {bookings.length ? (
        <ul className="mt-2.5 space-y-2" aria-label="Bookings in your files">
          {bookings.map((b) => (
            <BookingOfferCard key={b.inboxItemId} offer={b} tripId={tripId} />
          ))}
        </ul>
      ) : null}
      {!canPropose ? <SuggestionsForEditors turn={turn} tripId={tripId} onNavigate={onNavigate} chat={tripChat} /> : null}
      {turn.citations?.length ? (
        <ol className="mt-2.5 space-y-1 border-t border-line pt-2 text-xs" aria-label="Sources">
          {turn.citations.map((c, i) => (
            <li key={c.url} className="truncate">
              <span className="mr-1 font-mono text-ink-faint">[{i + 1}]</span>
              <a href={c.url} target="_blank" rel="noopener noreferrer" className="text-sky underline-offset-2 hover:underline">
                {c.title || new URL(c.url).hostname}
              </a>
            </li>
          ))}
        </ol>
      ) : null}
      {labels.length || hasRefs(turn.refs) ? (
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5" aria-label="Things this answer is about">
          {labels.map((l) => (
            <Link
              key={`${l.kind}:${l.id}`}
              href={mapHref(tripId, [nodeId(l)])}
              onClick={onNavigate}
              className={`inline-flex max-w-full items-center gap-1 truncate rounded-full border px-2 py-0.5 text-xs hover:border-ink-faint ${CHIP_STYLE[l.kind]}`}
              title={`${CHIP_KIND[l.kind]}: show on the map`}
            >
              <span className="text-ink-faint">{CHIP_KIND[l.kind]}</span>
              <span className="truncate">{l.label}</span>
            </Link>
          ))}
          {hasRefs(turn.refs) ? (
            <Link href={mapHref(tripId, assistantFocusIds(turn.refs))} onClick={onNavigate} className="px-1 text-xs font-medium text-sky underline-offset-2 hover:underline">
              Show on map
            </Link>
          ) : null}
        </div>
      ) : null}
      {turn.at && (turn.text || onRetry) ? (
        <div className="-ml-2.5 mt-1 flex">
          {turn.text ? (
            <button type="button" onClick={() => void copy()} className={TOOL} aria-label="Copy answer" title="Copy">
              <CopyIcon className="h-4 w-4" />
            </button>
          ) : null}
          {onRetry ? (
            <button type="button" onClick={onRetry} className={TOOL} aria-label="Try again" title="Try again" data-testid="assistant-retry">
              <RetryIcon className="h-4 w-4" />
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** The messages of a finished conversation. */
export function Turns({ turns, place, chat, onEdit }: { turns: AssistantTurn[]; place: Place; chat?: AgentChatView; onEdit?: (text: string) => void }) {
  const again = chat && !chat.pending && chat.left !== 0 && canRetry(turns) ? () => void chat.ask("", { retry: true }) : undefined;
  return (
    <>
      {turns.map((t, i) =>
        t.role === "user" ? (
          <Question key={i} text={t.text} input={t.input} onEdit={onEdit} files={t.attachments?.length ? t.attachments.map((f, j) => <KeptFile key={f.fileId ?? j} file={f} />) : null} />
        ) : (
          <Answer key={i} turn={t} place={place} onRetry={i === turns.length - 1 ? again : undefined} onCopied={chat?.setNote} />
        ),
      )}
    </>
  );
}

/** One chat: its messages, and the answer coming in. */
export function Conversation({ chat, place }: { chat: AgentChatView; place: Place }) {
  const { turns, pending, setDraft } = chat;
  const edit = (text: string) => {
    setDraft(text);
    requestAnimationFrame(() => document.getElementById("assistant-question")?.focus());
  };
  return (
    <>
      <Turns turns={pending?.retry ? turns.slice(0, -1) : turns} place={place} chat={chat} onEdit={pending ? undefined : edit} />
      {pending ? (
        <>
          {pending.retry ? null : pending.listening ? (
            <div className="ml-auto w-fit rounded-2xl bg-paper-2 px-[15px] py-2.5">
              <Spinner label="Listening to your voice message" />
            </div>
          ) : (
            <Question text={pending.question} input={pending.input} files={pending.files.length ? pending.files.map((f, i) => <FileTile key={i} {...f} />) : null} />
          )}
          <div className="min-w-0" data-testid="assistant-pending">
            {pending.text ? (
              <>
                <Checked tools={pending.tools} />
                <AnswerText text={pending.text} />
              </>
            ) : (
              <Spinner label={pending.tools.at(-1)?.replace(/…$/, "") ?? (pending.files.length ? "Reading your files" : "Reading your trip")} />
            )}
          </div>
        </>
      ) : null}
    </>
  );
}

/** Keeps the end of a conversation in view while it grows, unless the reader has scrolled up. A new question always shows. */
export function useStickToEnd(box: RefObject<HTMLElement | null>, chat: AgentChatView) {
  const atEnd = useRef(true);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const onScroll = () => {
      atEnd.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, [box]);
  const { turns, pending, chatId, error } = chat;
  const asking = Boolean(pending);
  useEffect(() => {
    if (asking) atEnd.current = true;
  }, [asking]);
  useEffect(() => {
    const el = box.current;
    if (el && atEnd.current) el.scrollTop = el.scrollHeight;
  }, [box, chatId, turns.length, asking, pending?.text, pending?.tools.length, error]);
}
