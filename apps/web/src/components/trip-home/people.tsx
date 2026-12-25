"use client";

import { endpoints, type Invite, type Role, type TripDetail } from "@gadaboo/contracts";
import { shortDate } from "@gadaboo/rules";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useConfirm } from "@/components/confirm";
import { CheckIcon, CopyIcon } from "@/components/icons";
import { SwapIcon, usePulse } from "@/components/motion";
import { useToast } from "@/components/toast";
import { Button, ErrorNote, Input, Panel, Select, Tag } from "@/components/ui";
import { call } from "@/lib/call";
import { useAuth } from "@/lib/auth";
import { refreshAfter } from "@/lib/query-keys";

function InviteFriends({ tripId }: { tripId: string }) {
  const [role, setRole] = useState<"editor" | "viewer">("editor");
  const [invite, setInvite] = useState<Invite | null>(null);
  const create = useMutation({
    mutationFn: () => call(endpoints.trips.invite, { params: { id: tripId }, body: { role } }),
    onSuccess: setInvite,
  });
  return (
    <div id="invite" className="scroll-mt-20">
      <h3 className="text-xs font-semibold text-ink">Invite friends</h3>
      <div className="mt-1.5 flex gap-2">
        <Select aria-label="Role for the invite" value={role} onChange={(e) => setRole(e.target.value as "editor" | "viewer")} className="h-9 min-w-0 flex-1">
          <option value="editor">Editor: can edit</option>
          <option value="viewer">Viewer: votes only</option>
        </Select>
        <Button size="sm" variant="primary" className="h-9" onClick={() => create.mutate()} disabled={create.isPending}>
          Create link
        </Button>
      </div>
      {invite ? (
        <div className="mt-2 space-y-1.5">
          <Input readOnly value={invite.url} onFocus={(e) => e.currentTarget.select()} aria-label="Invite link" className="h-9" />
          <div className="flex items-center justify-between text-xs text-ink-soft">
            <span>
              {invite.role} link, expires {shortDate(invite.expiresAt.slice(0, 10))}
            </span>
            <CopyButton text={invite.url} />
          </div>
        </div>
      ) : null}
      {create.error ? <ErrorNote error={create.error} /> : null}
    </div>
  );
}

/** Copies the link; its icon turns into a tick for a moment (crossfading with a blur) and the button gives a beat. */
function CopyButton({ text }: { text: string }) {
  const toast = useToast();
  const [done, setDone] = useState(false);
  const confirm = usePulse();
  useEffect(() => {
    if (!done) return;
    const t = window.setTimeout(() => setDone(false), 1600);
    return () => window.clearTimeout(t);
  }, [done]);
  return (
    <Button
      size="sm"
      className={confirm.className}
      aria-label={done ? "Link copied" : "Copy the link"}
      onClick={() => {
        void navigator.clipboard?.writeText(text).then(
          () => {
            setDone(true);
            confirm.pulse();
          },
          () => toast("I couldn't copy that. Select the link and copy it by hand.", "error"),
        );
      }}
    >
      <SwapIcon on={done} onIcon={<CheckIcon className="h-3.5 w-3.5 text-ok" />} offIcon={<CopyIcon className="h-3.5 w-3.5" />} />
      {done ? "Copied" : "Copy"}
    </Button>
  );
}

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");

/** Who is on the trip; owners also invite people here. */
export function TravellersPanel({ trip }: { trip: TripDetail }) {
  const qc = useQueryClient();
  const router = useRouter();
  const toast = useToast();
  const confirm = useConfirm();
  const { me } = useAuth();
  const tripId = trip.trip.id;
  const isOwner = trip.role === "owner";
  const owners = trip.members.filter((m) => m.role === "owner").length;
  const onError = (e: unknown) => toast(e instanceof Error ? e.message : "That didn't save", "error");

  const setRole = useMutation({
    mutationFn: ({ userId, role }: { userId: string; role: Role }) =>
      call(endpoints.trips.setMemberRole, { params: { id: tripId, userId }, body: { role } }),
    onSuccess: () => refreshAfter(qc, { kind: "members", tripId }),
    onError,
  });
  const remove = useMutation({
    mutationFn: (userId: string) => call(endpoints.trips.removeMember, { params: { id: tripId, userId } }),
    onSuccess: (_data, userId) => {
      if (userId === me?.id) {
        // You left: only the list is refreshed. Asking for the trip again from this page would just be refused.
        refreshAfter(qc, { kind: "tripList" });
        router.push("/");
        return;
      }
      refreshAfter(qc, { kind: "members", tripId });
    },
    onError,
  });

  return (
    <Panel title={`Members · ${trip.members.length}`}>
      <ul className="space-y-2" data-testid="members">
        {trip.members.map((m) => {
          const self = m.id === me?.id;
          const lastOwner = m.role === "owner" && owners === 1;
          return (
            <li key={m.id} className="flex items-center gap-2.5 text-sm">
              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-paper-2 font-mono text-[10px] font-semibold text-ink-soft">
                {initials(m.name)}
              </span>
              <span className="min-w-0 flex-1 truncate">
                {m.name}
                {self ? <span className="text-ink-faint"> (you)</span> : null}
              </span>
              {isOwner && !self ? (
                <Select
                  aria-label={`Role for ${m.name}`}
                  value={m.role}
                  disabled={setRole.isPending}
                  onChange={(e) => setRole.mutate({ userId: m.id, role: e.target.value as Role })}
                  className="h-8 text-xs"
                >
                  <option value="viewer">viewer</option>
                  <option value="editor">editor</option>
                  <option value="owner">owner</option>
                </Select>
              ) : (
                <Tag tone={m.role === "owner" ? "dark" : "plain"}>{m.role}</Tag>
              )}
              {(isOwner && !self) || (self && !lastOwner && !me?.isDemo) ? (
                <button
                  className="text-xs text-err hover:underline disabled:opacity-50"
                  disabled={remove.isPending}
                  aria-label={self ? "Leave this trip" : `Remove ${m.name}`}
                  onClick={async () => {
                    const yes = await confirm(
                      self
                        ? { title: `Leave ${trip.trip.name}?`, body: "You'll need a new invite to come back.", confirmLabel: "Leave the trip", danger: true }
                        : {
                            title: `Remove ${m.name} from ${trip.trip.name}?`,
                            body: "They lose access straight away. Their votes and what they added stay.",
                            confirmLabel: "Remove",
                            danger: true,
                          },
                    );
                    if (yes) remove.mutate(m.id);
                  }}
                >
                  {self ? "Leave" : "Remove"}
                </button>
              ) : null}
            </li>
          );
        })}
      </ul>
      {isOwner && owners === 1 ? <p className="mt-3 text-xs text-ink-faint">To leave, first make someone else an owner.</p> : null}
      {isOwner ? (
        <div className="mt-4 border-t border-line pt-4">
          <InviteFriends tripId={tripId} />
        </div>
      ) : null}
    </Panel>
  );
}
