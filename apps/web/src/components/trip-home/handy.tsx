"use client";

import { HANDY_KINDS, HANDY_LABEL, type HandyItem, type HandyKind, type RouteView } from "@gadaboo/contracts";
import { useState } from "react";
import { useAuth } from "@/lib/auth";
import { copyText, errorText, useHandy } from "@/lib/trip-kit";
import { useConfirm } from "../confirm";
import { useToast } from "../toast";
import { ActionMenu, Button, buttonClass, ErrorNote, Input, Label, Select } from "../ui";

const VALUE_LABEL: Record<HandyKind, string> = { door: "Code", wifi: "Network name", phone: "Number", note: "Note" };
const LABEL_HINT: Record<HandyKind, string> = { door: "Front gate", wifi: "The flat", phone: "Our host", note: "Bins, check-out, parking" };

const telHref = (n: string) => `tel:${n.replace(/[^\d+]/g, "")}`;

function CopyButton({ text, what }: { text: string; what: string }) {
  const toast = useToast();
  return (
    <Button size="sm" onClick={() => void copyText(text).then((ok) => toast(ok ? "Copied" : "Your browser didn't let me copy that", ok ? "ok" : "error"))} aria-label={`Copy ${what}`}>
      Copy
    </Button>
  );
}

function Item({ item, canEdit, onEdit, onDelete }: { item: HandyItem; canEdit: boolean; onEdit: () => void; onDelete: () => void }) {
  const name = item.label || HANDY_LABEL[item.kind];
  const detail = [item.label ? HANDY_LABEL[item.kind] : null, item.stopName].filter(Boolean).join(" · ");
  return (
    <li className="flex items-start gap-2 py-2.5" data-testid="handy-item">
      <div className="min-w-0 flex-1">
        <div className="text-xs text-ink-soft">
          <span className="font-semibold text-ink">{name}</span>
          {detail ? ` · ${detail}` : ""}
        </div>
        <div className={`mt-0.5 whitespace-pre-line break-words text-sm ${item.kind === "note" ? "" : "font-mono"}`}>{item.value}</div>
        {item.secret ? (
          <div className="mt-1 flex items-center gap-2 text-sm">
            <span className="text-xs text-ink-soft">Password</span>
            <span className="min-w-0 break-all font-mono">{item.secret}</span>
          </div>
        ) : null}
      </div>
      {item.kind === "phone" ? (
        <a href={telHref(item.value)} className={buttonClass({ size: "sm", variant: "primary" })} aria-label={`Call ${name}`}>
          Call
        </a>
      ) : null}
      <CopyButton text={item.secret ?? item.value} what={item.secret ? `the password for ${name}` : name} />
      {canEdit ? (
        <ActionMenu
          label={`More for ${name}`}
          actions={[
            { label: "Change", onSelect: onEdit },
            { label: "Delete", danger: true, onSelect: onDelete },
          ]}
        />
      ) : null}
    </li>
  );
}

function HandyForm({ item, stops, ops, onDone }: { item: HandyItem | null; stops: RouteView["stops"]; ops: ReturnType<typeof useHandy>; onDone: () => void }) {
  const [kind, setKind] = useState<HandyKind>(item?.kind ?? "door");
  const [label, setLabel] = useState(item?.label ?? "");
  const [value, setValue] = useState(item?.value ?? "");
  const [secret, setSecret] = useState(item?.secret ?? "");
  const [stopId, setStopId] = useState(item?.stopId ?? "");
  return (
    <form
      className="mt-3 grid gap-3 rounded-xl bg-paper p-3 sm:grid-cols-2"
      data-testid="handy-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (!value.trim()) return;
        ops.save.mutate(
          { ...(item ? { id: item.id } : {}), body: { kind, value: value.trim(), label: label.trim() || null, secret: kind === "wifi" ? secret.trim() || null : null, stopId: stopId || null } },
          { onSuccess: onDone },
        );
      }}
    >
      <div className="min-w-0">
        <Label htmlFor="handy-kind">What it is</Label>
        <Select id="handy-kind" className="w-full" value={kind} onChange={(e) => setKind(e.target.value as HandyKind)}>
          {HANDY_KINDS.map((k) => (
            <option key={k} value={k}>
              {HANDY_LABEL[k]}
            </option>
          ))}
        </Select>
      </div>
      <div className="min-w-0">
        <Label htmlFor="handy-label">What to call it (optional)</Label>
        <Input id="handy-label" value={label} onChange={(e) => setLabel(e.target.value)} maxLength={60} placeholder={LABEL_HINT[kind]} />
      </div>
      <div className="min-w-0">
        <Label htmlFor="handy-value">{VALUE_LABEL[kind]}</Label>
        <Input id="handy-value" value={value} onChange={(e) => setValue(e.target.value)} maxLength={300} {...(kind === "phone" ? { type: "tel" } : {})} autoComplete="off" />
      </div>
      {kind === "wifi" ? (
        <div className="min-w-0">
          <Label htmlFor="handy-secret">Password</Label>
          <Input id="handy-secret" value={secret} onChange={(e) => setSecret(e.target.value)} maxLength={120} autoComplete="off" />
        </div>
      ) : null}
      {stops.length ? (
        <div className="min-w-0">
          <Label htmlFor="handy-stop">Which stop (optional)</Label>
          <Select id="handy-stop" className="w-full" value={stopId} onChange={(e) => setStopId(e.target.value)}>
            <option value="">The whole trip</option>
            {item?.stopId && !stops.some((s) => s.id === item.stopId) ? <option value={item.stopId}>{item.stopName ?? "A stop on another route"}</option> : null}
            {stops.map((s) => (
              <option key={s.id} value={s.id}>
                {s.city.name}
              </option>
            ))}
          </Select>
        </div>
      ) : null}
      {ops.save.error ? (
        <div className="sm:col-span-2">
          <ErrorNote error={ops.save.error} />
        </div>
      ) : null}
      <div className="flex gap-2 sm:col-span-2">
        <Button type="submit" size="sm" variant="primary" disabled={!value.trim() || ops.save.isPending}>
          Save
        </Button>
        <Button size="sm" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

/** Door codes, the wifi, the host's number: one tap to copy or call. Members only, and never part of a share. */
export function KeepAtHand({ tripId, stops }: { tripId: string; stops: RouteView["stops"] }) {
  const { me } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const ops = useHandy(tripId);
  const [editing, setEditing] = useState<HandyItem | "new" | null>(null);
  const view = ops.query.data;
  // The demo is open to anyone, so it has none; a viewer sees the card once there is something on it.
  if (!view || me?.isDemo || (!view.items.length && !view.canEdit)) return null;
  const open = (what: HandyItem | "new") => {
    ops.save.reset();
    setEditing(what);
  };
  const remove = async (item: HandyItem) => {
    const yes = await confirm({ title: `Delete "${item.label || HANDY_LABEL[item.kind]}"?`, body: "It goes for everyone on the trip.", confirmLabel: "Delete", danger: true });
    if (yes) ops.remove.mutate(item.id, { onError: (e) => toast(errorText(e), "error") });
  };
  return (
    <section className="ticket p-4" aria-label="Keep at hand" data-testid="keep-at-hand">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold">Keep at hand</h2>
          <p className="mt-0.5 text-xs text-ink-soft">Door codes, the wifi, the host&apos;s number. Only people on the trip see these, never a shared link.</p>
        </div>
        {view.canEdit && editing === null ? (
          <Button size="sm" onClick={() => open("new")} aria-label="Add something to keep at hand">
            Add
          </Button>
        ) : null}
      </div>
      {view.items.length ? (
        <ul className="mt-1 divide-y divide-line">
          {view.items.map((i) => (
            <Item key={i.id} item={i} canEdit={view.canEdit} onEdit={() => open(i)} onDelete={() => void remove(i)} />
          ))}
        </ul>
      ) : null}
      {editing ? <HandyForm key={editing === "new" ? "new" : editing.id} item={editing === "new" ? null : editing} stops={stops} ops={ops} onDone={() => setEditing(null)} /> : null}
    </section>
  );
}
