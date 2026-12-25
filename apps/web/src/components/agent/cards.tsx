"use client";

import type {
  AssistantBookingOffer,
  AssistantChangeCard,
  AssistantDiff,
  AssistantProposal,
  AssistantProposalStatus,
  AssistantThread,
  AssistantTurn,
  ChatMessage,
  InboxItem,
} from "@gadaboo/contracts";
import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { api } from "@/lib/api";
import { diffKind, targetLink } from "@/lib/assistant";
import { decideProposal, undoChangeSet, useAction } from "@/lib/assistant-actions";
import { keys, refreshAfter } from "@/lib/query-keys";
import { routeHref } from "@/lib/routes";
import { Button, ErrorNote } from "../ui";

/** The cards under an answer: changes made, changes to approve, bookings found in a file, and a viewer's suggestions. */

const STATUS_LABEL: Record<AssistantProposalStatus, string> = {
  open: "Suggested",
  applied: "Applied",
  dismissed: "Dismissed",
  stale: "Out of date",
  failed: "Couldn't apply",
};
const STATUS_STYLE: Record<AssistantProposalStatus, string> = {
  open: "bg-mark/20 text-ink",
  applied: "bg-ok/15 text-ok",
  dismissed: "bg-paper-2 text-ink-faint",
  stale: "bg-stamp/10 text-stamp",
  failed: "bg-err/10 text-err",
};

const DIFF_ROW: Record<ReturnType<typeof diffKind>, { mark: string; style: string; label: string }> = {
  same: { mark: " ", style: "text-ink-faint", label: "unchanged" },
  added: { mark: "+", style: "bg-ok/10 text-ok", label: "added" },
  removed: { mark: "−", style: "bg-err/10 text-err line-through", label: "removed" },
  changed: { mark: "~", style: "bg-mark/15 text-ink", label: "changed" },
};

/**
 * What a suggestion changes, as the part of the plan it touches looks now and
 * after Apply. Stacked in the sidebar (each changed line shows its old text
 * struck through above the new); side by side when the panel is full screen.
 */
function DiffView({ diff, split }: { diff: AssistantDiff; split: boolean }) {
  if (split) {
    return (
      <div className="mt-2 overflow-hidden rounded-lg border border-line text-xs" data-testid="assistant-diff" data-layout="split">
        <div className="border-b border-line bg-paper-2 px-2.5 py-1 font-medium text-ink-soft">{diff.title}</div>
        <div className="grid grid-cols-2 divide-x divide-line">
          <div className="px-2.5 py-1 text-xs text-ink-faint">Before</div>
          <div className="px-2.5 py-1 text-xs text-ink-faint">After</div>
          {diff.rows.map((row, i) => {
            const kind = diffKind(row);
            return (
              <div key={i} className="contents">
                <div className={`border-t border-line px-2.5 py-1 ${kind === "same" ? "text-ink-faint" : kind === "added" ? "" : "bg-err/10 text-err"}`}>
                  {row.before ?? <span className="sr-only">nothing</span>}
                </div>
                <div className={`border-t border-line px-2.5 py-1 ${kind === "same" ? "text-ink-faint" : kind === "removed" ? "" : "bg-ok/10 text-ok"}`}>
                  {row.after ?? <span className="sr-only">removed</span>}
                </div>
              </div>
            );
          })}
        </div>
        {diff.more ? <div className="border-t border-line px-2.5 py-1 text-ink-faint">{diff.more}</div> : null}
      </div>
    );
  }
  return (
    <div className="mt-2 overflow-hidden rounded-lg border border-line text-xs" data-testid="assistant-diff" data-layout="stacked">
      <div className="flex items-center justify-between border-b border-line bg-paper-2 px-2.5 py-1">
        <span className="font-medium text-ink-soft">{diff.title}</span>
        <span className="text-xs text-ink-faint">Before → after</span>
      </div>
      <ul>
        {diff.rows.flatMap((row, i) => {
          const kind = diffKind(row);
          const line = (key: string, k: typeof kind, text: string) => (
            <li key={key} className={`flex gap-2 px-2.5 py-0.5 ${DIFF_ROW[k].style}`}>
              <span aria-hidden className="w-2 shrink-0 font-mono">
                {DIFF_ROW[k].mark}
              </span>
              <span className="sr-only">{DIFF_ROW[k].label}: </span>
              <span className="min-w-0">{text}</span>
            </li>
          );
          if (kind === "changed") return [line(`${i}-b`, "removed", row.before!), line(`${i}-a`, "added", row.after!)];
          return [line(String(i), kind, (row.after ?? row.before)!)];
        })}
      </ul>
      {diff.more ? <div className="border-t border-line px-2.5 py-1 text-ink-faint">{diff.more}</div> : null}
    </div>
  );
}

/** One suggested change: what it does, Apply and Dismiss, and what happened. Editors and owners only. */
export function ProposalCard({ proposal, tripId, onNavigate, split }: { proposal: AssistantProposal; tripId: string; onNavigate: () => void; split: boolean }) {
  const qc = useQueryClient();
  const { busy, error, run } = useAction<"apply" | "dismiss">();
  // Open suggestions always show the change, so it is seen before it is approved; done ones only on request,
  // also when a card on screen goes stale, as its view no longer matches the plan.
  const [showDiff, setShowDiff] = useState(false);

  const act = (action: "apply" | "dismiss") => run(action, () => decideProposal(qc, { in: "assistant", tripId }, proposal, action));

  const link = proposal.status === "applied" && proposal.target ? targetLink(tripId, proposal.target) : null;
  const done = proposal.status !== "open";
  // The plan changed since (stale) or the change couldn't be made (failed): the view is only what was suggested.
  const outdated = proposal.status === "stale" || proposal.status === "failed";
  return (
    <li
      className={`rounded-xl border bg-card p-3.5 ${done ? "border-line" : "border-ink-faint"}`}
      data-testid="assistant-proposal"
      data-status={proposal.status}
    >
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className={`font-medium leading-snug ${proposal.status === "dismissed" ? "text-ink-faint line-through" : ""}`}>{proposal.summary}</div>
          {proposal.detail ? <div className="mt-0.5 text-xs text-ink-soft">{proposal.detail}</div> : null}
        </div>
        <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_STYLE[proposal.status]}`}>
          {STATUS_LABEL[proposal.status]}
        </span>
      </div>
      {proposal.diff ? (
        proposal.status === "open" || showDiff ? (
          <>
            {outdated ? (
              <p className="mt-1.5 text-xs text-ink-faint">
                {proposal.status === "stale" ? "As suggested. The plan has changed since, so this may not match it." : "As suggested. It wasn't applied."}
              </p>
            ) : null}
            <DiffView diff={proposal.diff} split={split} />
            {proposal.status !== "open" ? (
              <button onClick={() => setShowDiff(false)} className="mt-1 text-xs text-ink-faint underline-offset-2 hover:underline">
                Hide before and after
              </button>
            ) : null}
          </>
        ) : (
          <button onClick={() => setShowDiff(true)} className="mt-1 text-xs text-ink-faint underline-offset-2 hover:underline">
            {outdated ? "Show before and after as suggested" : "Show before and after"}
          </button>
        )
      ) : null}
      {proposal.note && proposal.status !== "open" ? (
        <p className={`mt-1 text-xs ${proposal.status === "applied" ? "text-ink-soft" : proposal.status === "dismissed" ? "text-ink-faint" : "text-err"}`}>{proposal.note}</p>
      ) : null}
      {proposal.status === "open" ? (
        <div className="mt-2 flex gap-2">
          <Button size="sm" className="max-md:h-11" variant="primary" onClick={() => void act("apply")} disabled={busy !== null}>
            {busy === "apply" ? "Applying…" : "Approve and apply"}
          </Button>
          <Button size="sm" className="max-md:h-11" variant="ghost" onClick={() => void act("dismiss")} disabled={busy !== null}>
            Dismiss
          </Button>
        </div>
      ) : null}
      {link ? (
        <Link href={link.href} onClick={onNavigate} className="mt-1.5 inline-block text-xs font-medium text-sky underline-offset-2 hover:underline">
          {link.label}
        </Link>
      ) : null}
      {error ? (
        <div className="mt-1.5">
          <ErrorNote error={error} />
        </div>
      ) : null}
    </li>
  );
}

/** A change the agent made: what changed, before and after, and Undo. Editors and owners only. */
export function ChangeCard({
  change,
  tripId,
  actorName,
  onNavigate,
  split,
  onShowPlan,
}: {
  change: AssistantChangeCard;
  tripId: string;
  actorName: string;
  onNavigate: () => void;
  split: boolean;
  /** Set where the plan can be shown beside the conversation. */
  onShowPlan?: () => void;
}) {
  const qc = useQueryClient();
  const { busy, error, run } = useAction<"undo">();
  const undone = change.status === "undone";
  const [showDiff, setShowDiff] = useState(!undone);

  const undo = () => run("undo", () => undoChangeSet(qc, tripId, change.changeSetId));

  return (
    <li className="rounded-xl border border-line bg-card p-3.5" data-testid="assistant-change" data-status={change.status}>
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className={`font-medium leading-snug ${undone ? "text-ink-faint line-through" : ""}`}>{change.summary}</div>
          <div className="mt-0.5 text-xs text-ink-soft">
            Changed by Gadaboo for {actorName}
            {change.via === "voice" ? " from a voice message. If it heard you wrong, Undo puts it back." : ""}
          </div>
        </div>
        <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${undone ? "bg-paper-2 text-ink-faint" : "bg-ok/15 text-ok"}`}>
          {undone ? "Undone" : "Changed"}
        </span>
      </div>
      {change.lines.length > 1 ? (
        <ul className="mt-1 list-disc pl-4 text-xs text-ink-soft">
          {change.lines.map((l, i) => (
            <li key={i}>{l}</li>
          ))}
        </ul>
      ) : null}
      {change.diffs.length ? (
        showDiff ? (
          <>
            {change.diffs.map((d, i) => (
              <DiffView key={i} diff={d} split={split} />
            ))}
            <button onClick={() => setShowDiff(false)} className="mt-1 text-xs text-ink-faint underline-offset-2 hover:underline">
              Hide before and after
            </button>
          </>
        ) : (
          <button onClick={() => setShowDiff(true)} className="mt-1 text-xs text-ink-faint underline-offset-2 hover:underline">
            Show before and after
          </button>
        )
      ) : null}
      {change.note ? <p className="mt-1 text-xs text-ink-soft">{change.note}</p> : null}
      <div className="mt-2 flex items-center gap-3">
        {!undone ? (
          <Button size="sm" className="max-md:h-11" onClick={() => void undo()} disabled={busy !== null} data-testid="assistant-undo">
            {busy ? "Undoing…" : "Undo"}
          </Button>
        ) : null}
        {onShowPlan ? (
          <Button size="sm" className="max-md:h-11" variant="ghost" onClick={onShowPlan}>
            Show in the plan
          </Button>
        ) : change.routeId ? (
          <Link href={routeHref(tripId, change.routeId)} onClick={onNavigate} className="text-xs font-medium text-sky underline-offset-2 hover:underline">
            Open the route
          </Link>
        ) : null}
      </div>
      {error ? (
        <div className="mt-1.5">
          <ErrorNote error={error} />
        </div>
      ) : null}
    </li>
  );
}

/** A booking read from a photo or PDF, offered rather than added: Save as booking or Not now. Editors and owners only. */
export function BookingOfferCard({ offer, tripId }: { offer: AssistantBookingOffer; tripId: string }) {
  const qc = useQueryClient();
  const [state, setState] = useState(offer);
  const [busy, setBusy] = useState<"save" | "dismiss" | null>(null);
  const [error, setError] = useState<unknown>(null);
  const act = async (action: "save" | "dismiss") => {
    setBusy(action);
    setError(null);
    try {
      const item = await api<InboxItem>(`/inbox/${encodeURIComponent(offer.inboxItemId)}/${action === "save" ? "accept" : "dismiss"}`, { method: "POST" });
      setState((s) => ({ ...s, status: item.status === "applied" ? "saved" : item.status === "dismissed" ? "dismissed" : item.status === "failed" ? "failed" : "open", note: item.note }));
      refreshAfter(qc, { kind: "changeSet", tripId });
      refreshAfter(qc, { kind: "inbox", tripId });
    } catch (e) {
      setError(e);
    } finally {
      setBusy(null);
    }
  };
  return (
    <li className="rounded-xl border border-line bg-card p-3.5" data-testid="assistant-booking" data-status={state.status}>
      <div className="text-xs font-medium text-ink-faint">{state.kind === "leg" ? "Ticket in your file" : "Hotel booking in your file"}</div>
      <div className="font-medium leading-snug">{state.summary}</div>
      {state.note ? <p className="mt-0.5 text-xs text-ink-soft">{state.note}</p> : null}
      {state.status === "open" ? (
        <div className="mt-2 flex gap-2">
          <Button size="sm" className="max-md:h-11" variant="primary" onClick={() => void act("save")} disabled={busy !== null}>
            {busy === "save" ? "Saving…" : "Save as booking"}
          </Button>
          <Button size="sm" className="max-md:h-11" variant="ghost" onClick={() => void act("dismiss")} disabled={busy !== null}>
            Not now
          </Button>
        </div>
      ) : (
        <p className="mt-1 text-xs text-ink-soft">{state.status === "saved" ? "Saved to the trip." : state.status === "dismissed" ? "Not saved." : "Couldn't save it. It's in the Inbox."}</p>
      )}
      {error ? <ErrorNote error={error} /> : null}
    </li>
  );
}

/** A viewer's suggestions for the editors, and "Ask the editors in chat", which posts them there as a card. */
export function SuggestionsForEditors({ turn, tripId, onNavigate, chat }: { turn: AssistantTurn; tripId: string; onNavigate: () => void; chat: boolean }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const suggestions = turn.suggestions ?? [];
  if (!suggestions.length) return null;
  const post = async () => {
    setBusy(true);
    setError(null);
    try {
      const message = await api<ChatMessage>(`/trips/${tripId}/chat/suggestions`, { method: "POST", body: { proposalIds: suggestions.map((p) => p.id) } });
      qc.setQueriesData<AssistantThread>({ queryKey: keys.assistantThread(tripId) }, (old) =>
        old ? { ...old, turns: old.turns.map((t) => (t.suggestions?.some((p) => p.id === suggestions[0]!.id) ? { ...t, suggestionsPosted: message.id } : t)) } : old,
      );
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="mt-2.5 rounded-xl border border-line bg-card p-3.5" data-testid="assistant-suggestions">
      <div className="text-xs font-medium text-ink-soft">For an editor to apply</div>
      <ul className="mt-1 list-disc pl-4 text-sm">
        {suggestions.map((p) => (
          <li key={p.id}>{p.summary}</li>
        ))}
      </ul>
      {turn.suggestionsPosted ? (
        <Link href={`/trips/${tripId}/chat`} onClick={onNavigate} className="mt-1.5 inline-block text-xs font-medium text-sky underline-offset-2 hover:underline">
          Posted in chat. Open the chat
        </Link>
      ) : chat ? (
        <Button size="sm" className="mt-2 max-md:h-11" onClick={() => void post()} disabled={busy} data-testid="ask-editors">
          {busy ? "Posting…" : "Ask the editors in chat"}
        </Button>
      ) : null}
      {error ? <ErrorNote error={error} /> : null}
    </div>
  );
}
