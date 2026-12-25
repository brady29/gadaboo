"use client";

import type { Me } from "@gadaboo/contracts";
import { deviceCurrency } from "@/lib/money";
import { CURRENCIES, DISPLAY_CURRENCIES } from "@gadaboo/rules";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { countryName } from "@/lib/country-name";
import { unsubscribe as unsubscribePush } from "@/lib/push";
import { forgetOutbox } from "@/lib/outbox";
import { keys, refreshAfter } from "@/lib/query-keys";
import { errorText } from "@/lib/trip-kit";
import { useToast } from "./toast";
import { Button, ErrorNote, Input, Label, Select } from "./ui";

/** Settings about the person: their passports, the currency for estimates, and deleting the account. */

const card = "ticket p-4 sm:p-5";

export function PassportSettings() {
  const { me, updateMe } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const list = useQuery({ queryKey: keys.passports, queryFn: () => api<{ countries: string[] }>("/passports"), staleTime: 24 * 60 * 60_000 });
  const mine = me?.passports ?? [];
  const save = useMutation({
    mutationFn: (passports: string[]) => api<Me>("/me", { method: "PATCH", body: { passports } }),
    onSuccess: async (user) => {
      updateMe(user);
      // Every route's checks were made for the passports before.
      await refreshAfter(qc, { kind: "passports" });
      toast("Saved", "ok");
    },
  });
  const options = (list.data?.countries ?? mine).map((iso) => ({ iso, name: countryName(iso) })).sort((a, b) => a.name.localeCompare(b.name));
  const pick = (at: 0 | 1, iso: string) => {
    const next = [...mine];
    if (iso) next[at] = iso;
    else next.splice(at, 1);
    save.mutate([...new Set(next.filter(Boolean))]);
  };
  return (
    <section className={card} aria-label="Your passport" data-testid="passport-settings">
      <h2 className="text-sm font-semibold">Your passport</h2>
      <p className="mb-3 mt-1 text-xs text-ink-soft">
        The entry checks on a route run for this passport when you look at it. Only you see it: the others on your trips don&apos;t. Until you choose, I show the rules for Canadian passports. Those are checked by hand; the
        rest come from an open dataset and are less certain.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="min-w-0">
          <Label htmlFor="passport-1">Country</Label>
          <Select id="passport-1" className="w-full" value={mine[0] ?? ""} disabled={save.isPending || list.isPending} onChange={(e) => pick(0, e.target.value)}>
            <option value="">Not said</option>
            {options.map((o) => (
              <option key={o.iso} value={o.iso}>
                {o.name}
              </option>
            ))}
          </Select>
        </div>
        {mine.length ? (
          <div className="min-w-0">
            <Label htmlFor="passport-2">A second passport (optional)</Label>
            <Select id="passport-2" className="w-full" value={mine[1] ?? ""} disabled={save.isPending || list.isPending} onChange={(e) => pick(1, e.target.value)}>
              <option value="">None</option>
              {options
                .filter((o) => o.iso !== mine[0])
                .map((o) => (
                  <option key={o.iso} value={o.iso}>
                    {o.name}
                  </option>
                ))}
            </Select>
          </div>
        ) : null}
      </div>
      {list.error || save.error ? (
        <div className="mt-3">
          <ErrorNote error={save.error ?? list.error} />
        </div>
      ) : null}
    </section>
  );
}

export function CurrencySettings() {
  const { me, updateMe } = useAuth();
  const toast = useToast();
  const save = useMutation({
    mutationFn: (displayCurrency: string | null) => api<Me>("/me", { method: "PATCH", body: { displayCurrency } }),
    onSuccess: (user) => (updateMe(user), toast("Saved", "ok")),
  });
  return (
    <section className={card} aria-label="Currency" data-testid="currency-settings">
      <h2 className="text-sm font-semibold">Currency</h2>
      <p className="mb-3 mt-1 text-xs text-ink-soft">
        Estimates are shown in this currency, converted from Canadian dollars at the latest rate, so they&apos;re approximate. Bookings, fares and what you type stay in Canadian dollars, and a trip&apos;s expenses keep
        their own currency.
      </p>
      <Label htmlFor="display-currency">Show estimates in</Label>
      <Select id="display-currency" className="w-full sm:w-72" value={me?.displayCurrency ?? ""} disabled={save.isPending} onChange={(e) => save.mutate(e.target.value || null)}>
        <option value="">Match my device ({deviceCurrency()})</option>
        {DISPLAY_CURRENCIES.map((c) => (
          <option key={c} value={c}>
            {CURRENCIES[c]!.name} ({c})
          </option>
        ))}
      </Select>
      {save.error ? (
        <div className="mt-3">
          <ErrorNote error={save.error} />
        </div>
      ) : null}
    </section>
  );
}

const WORDS = "delete my account";

/** Deletes the account and everything about it. The words are typed, since there is no way back. */
export function DeleteAccount() {
  const { me, deleteSignIn, signOut } = useAuth();
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const remove = useMutation({
    mutationFn: async () => {
      // This device's notifications go first, while the account can still ask for that.
      await unsubscribePush().catch(() => undefined);
      return api<{ deleted: string[]; left: string[]; passedOn: unknown[] }>("/me", { method: "DELETE", body: { confirm: WORDS } });
    },
    onSuccess: async () => {
      if (me) await forgetOutbox(me.id).catch(() => undefined);
      const gone = await deleteSignIn().catch(() => false);
      await signOut().catch((e: unknown) => toast(errorText(e), "error"));
      toast(gone ? "Your account is deleted" : "Your trips and data are deleted. Your sign-in is still with our sign-in provider: ask us to remove it.", gone ? "ok" : "error");
      router.replace("/");
    },
  });
  return (
    <section className={card} aria-label="Delete your account" id="delete" data-testid="delete-account">
      <h2 className="text-sm font-semibold">Delete your account</h2>
      <p className="mt-1 text-xs text-ink-soft">Deletes your account and what Gadaboo keeps about you. It can&apos;t be undone.</p>
      {open ? (
        <form
          className="mt-3 space-y-3 text-sm"
          onSubmit={(e) => {
            e.preventDefault();
            if (typed.trim().toLowerCase() === WORDS) remove.mutate();
          }}
        >
          <ul className="list-disc space-y-1 pl-5 text-ink-soft">
            <li>Trips only you are on are deleted, with everything in them.</li>
            <li>Trips you share carry on without you. Where you&apos;re the only owner, someone else on the trip becomes the owner: an editor if there is one.</li>
            <li>Your private packing lists, the documents you didn&apos;t share with everyone, and your votes, comments, messages, photos and settings are deleted.</li>
            <li>On trips you share, ideas you added, items on the shared packing list and documents you shared with everyone stay, without your name.</li>
            <li>Shared expenses stay, under the name &quot;Former member&quot;, so the others&apos; sums don&apos;t change.</li>
          </ul>
          <div>
            <Label htmlFor="delete-words">Type &quot;{WORDS}&quot; to go ahead</Label>
            <Input id="delete-words" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" autoCapitalize="none" className="sm:max-w-72" />
          </div>
          {remove.error ? <ErrorNote error={remove.error} /> : null}
          <div className="flex gap-2">
            <Button type="submit" variant="danger" disabled={typed.trim().toLowerCase() !== WORDS || remove.isPending}>
              {remove.isPending ? "Deleting…" : "Delete my account"}
            </Button>
            <Button variant="ghost" onClick={() => (setOpen(false), setTyped(""))} disabled={remove.isPending}>
              Keep it
            </Button>
          </div>
        </form>
      ) : (
        <Button size="sm" variant="danger" className="mt-3" onClick={() => setOpen(true)}>
          Delete your account
        </Button>
      )}
    </section>
  );
}
