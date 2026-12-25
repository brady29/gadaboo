"use client";

import type { PackingItemView, PackingView } from "@gadaboo/contracts";
import { useParams } from "next/navigation";
import { useState } from "react";
import { BoardHeader, BoardStat, RequireAuth } from "@/components/shell";
import { Button, ErrorNote, Input, Label, Select, Spinner } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { useTrip } from "@/lib/queries";
import { usePacking } from "@/lib/trip-kit";

type Ops = ReturnType<typeof usePacking>;

function ItemRow({ item, view, me, ops }: { item: PackingItemView; view: PackingView; me: string | undefined; ops: Ops }) {
  const shared = item.list === "shared";
  const canEdit = shared ? view.canEdit : true;
  // Whoever is bringing something can tick it off, whatever their role.
  const canTick = canEdit || item.bringer === me;
  const bringer = view.members.find((m) => m.id === item.bringer);
  // Held locally from the click until the saved answer arrives, so the box never springs back.
  const [pending, setPending] = useState<boolean | null>(null);
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2" data-testid="packing-item" data-packed={item.packed}>
      <label className={`flex min-h-8 min-w-0 flex-[1_1_12rem] items-center gap-3 text-sm ${canTick ? "cursor-pointer" : ""}`}>
        <input
          type="checkbox"
          className="h-4 w-4 shrink-0"
          checked={pending ?? item.packed}
          disabled={!canTick || pending !== null}
          onChange={(e) => {
            const packed = e.target.checked;
            setPending(packed);
            ops.check.mutate({ id: item.id, packed }, { onSettled: () => setPending(null) });
          }}
        />
        <span className={`min-w-0 break-words ${item.packed ? "text-ink-faint line-through" : "font-medium"}`}>
          {item.label}
          {item.quantity && item.quantity > 1 ? <span className="ml-1.5 font-mono text-xs font-normal text-ink-soft">× {item.quantity}</span> : null}
        </span>
      </label>
      {shared && view.canEdit ? (
        <Select
          aria-label={`Who brings it: ${item.label}`}
          className="ml-7 h-8 max-w-40 flex-1 text-xs sm:ml-0 sm:flex-none"
          value={item.bringer ?? ""}
          onChange={(e) => ops.patch.mutate({ id: item.id, body: { bringer: e.target.value || null } })}
        >
          <option value="">Nobody yet</option>
          {view.members.map((m) => (
            <option key={m.id} value={m.id}>
              {m.id === me ? `${m.name} (you)` : m.name}
            </option>
          ))}
        </Select>
      ) : shared ? (
        <span className="ml-7 text-xs text-ink-soft sm:ml-0">{bringer ? (bringer.id === me ? "You bring it" : bringer.name) : "Nobody yet"}</span>
      ) : null}
      {canEdit ? (
        <Button size="sm" variant="ghost" onClick={() => ops.remove.mutate(item.id)} aria-label={`Delete ${item.label}`}>
          ✕
        </Button>
      ) : null}
    </li>
  );
}

function AddItem({ list, view, ops }: { list: "shared" | "mine"; view: PackingView; ops: Ops }) {
  const [label, setLabel] = useState("");
  const [quantity, setQuantity] = useState("");
  const [bringer, setBringer] = useState("");
  const id = `pack-${list}`;
  return (
    <form
      className="flex flex-wrap items-end gap-2 border-t border-line pt-3"
      data-testid={`add-packing-${list}`}
      onSubmit={(e) => {
        e.preventDefault();
        if (!label.trim()) return;
        const n = Number(quantity);
        ops.add.mutate(
          { label: label.trim(), list, ...(n >= 1 ? { quantity: Math.min(99, Math.floor(n)) } : {}), ...(list === "shared" && bringer ? { bringer } : {}) },
          { onSuccess: () => (setLabel(""), setQuantity("")) },
        );
      }}
    >
      <div className="min-w-0 flex-[1_1_10rem]">
        <Label htmlFor={`${id}-label`}>{list === "shared" ? "Something the group needs" : "Something of yours"}</Label>
        <Input id={`${id}-label`} value={label} onChange={(e) => setLabel(e.target.value)} maxLength={80} placeholder={list === "shared" ? "First aid kit" : "Rain jacket"} />
      </div>
      <div className="w-20">
        <Label htmlFor={`${id}-quantity`}>How many</Label>
        <Input id={`${id}-quantity`} type="number" min={1} max={99} value={quantity} onChange={(e) => setQuantity(e.target.value)} />
      </div>
      {list === "shared" ? (
        <div className="min-w-0">
          <Label htmlFor={`${id}-who`}>Who brings it</Label>
          <Select id={`${id}-who`} className="max-w-40" value={bringer} onChange={(e) => setBringer(e.target.value)}>
            <option value="">Nobody yet</option>
            {view.members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </Select>
        </div>
      ) : null}
      <Button type="submit" variant="primary" disabled={!label.trim() || ops.add.isPending}>
        Add
      </Button>
    </form>
  );
}

function List({ list, view, me, ops }: { list: "shared" | "mine"; view: PackingView; me: string | undefined; ops: Ops }) {
  const items = view[list];
  const canAdd = list === "shared" ? view.canEdit : view.canKeepOwn;
  return (
    <section className="ticket p-4 sm:p-5" aria-label={list === "shared" ? "For the group" : "Just yours"} data-testid={`packing-${list}`}>
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold">{list === "shared" ? "For the group" : "Just yours"}</h2>
        <span className="text-xs text-ink-soft">{items.length ? `${items.filter((i) => i.packed).length} of ${items.length} packed` : ""}</span>
      </div>
      <p className="text-xs text-ink-soft">{list === "shared" ? "One of each is enough. Everyone on the trip sees this list." : "Only you can see this list. The others on the trip can't, whatever their role."}</p>
      {items.length ? (
        <ul className="mt-1 divide-y divide-line">
          {items.map((i) => (
            <ItemRow key={i.id} item={i} view={view} me={me} ops={ops} />
          ))}
        </ul>
      ) : (
        <p className="py-3 text-sm text-ink-soft">Nothing here yet.</p>
      )}
      {canAdd ? <AddItem list={list} view={view} ops={ops} /> : null}
    </section>
  );
}

function Packing({ tripId }: { tripId: string }) {
  const { me } = useAuth();
  const trip = useTrip(tripId);
  const ops = usePacking(tripId);
  const view = ops.query.data;
  const left = view ? [...view.mine, ...view.shared.filter((i) => i.bringer === me?.id)].filter((i) => !i.packed).length : 0;
  return (
    <>
      <BoardHeader title="Packing" doc={["Packing", trip.data?.trip.name]} width="max-w-5xl" meta={view ? <BoardStat label="Left for you" value={left} /> : null} />
      <main className="mx-auto max-w-5xl space-y-5 px-4 py-5 sm:px-6">
        {ops.query.isPending ? <Spinner /> : null}
        {ops.query.error ? <ErrorNote error={ops.query.error} /> : null}
        {view ? (
          <>
            <div className="grid items-start gap-5 lg:grid-cols-2">
              <List list="shared" view={view} me={me?.id} ops={ops} />
              {view.canKeepOwn ? <List list="mine" view={view} me={me?.id} ops={ops} /> : null}
            </div>
            {view.suggestions.length ? (
              <section className="ticket p-4 sm:p-5" aria-label="Suggestions" data-testid="packing-suggestions">
                <h2 className="mb-2 text-sm font-semibold">Suggested for this route</h2>
                <ul className="grid gap-x-8 gap-y-2 lg:grid-cols-2">
                  {view.suggestions.map((s) => (
                    <li key={`${s.list}-${s.label}`} className="flex items-center gap-3 text-sm">
                      <div className="min-w-0 flex-1">
                        <div>
                          {s.label}
                          {s.quantity && s.quantity > 1 ? <span className="ml-1.5 font-mono text-xs text-ink-soft">× {s.quantity}</span> : null}
                        </div>
                        <div className="text-xs text-ink-soft">
                          {s.list === "shared" ? "For the group" : "For your list"} · {s.why}
                        </div>
                      </div>
                      <Button size="sm" disabled={ops.add.isPending} onClick={() => ops.add.mutate({ label: s.label, list: s.list, quantity: s.quantity })} aria-label={`Add ${s.label}`}>
                        Add
                      </Button>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
          </>
        ) : null}
      </main>
    </>
  );
}

export default function PackingPage() {
  const { tripId } = useParams<{ tripId: string }>();
  return (
    <RequireAuth>
      <Packing tripId={tripId} />
    </RequireAuth>
  );
}
