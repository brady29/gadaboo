"use client";

import type { MyPayDetails, PayDetailsBody, PayDetailsView } from "@gadaboo/contracts";
import { PAY_HINT, PAY_KINDS, PAY_LABEL, payLink, readPayDetail, type PayDetail, type PayKind } from "@gadaboo/rules";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { keys } from "@/lib/query-keys";
import { copyText } from "@/lib/trip-kit";
import { useToast } from "./toast";
import { Button, buttonClass, ErrorNote, Input, Label, Spinner } from "./ui";

/** How to pay the people I owe on this trip. The API only answers with those. */
export function usePayDetails(tripId: string) {
  const { status, me } = useAuth();
  return useQuery({ queryKey: keys.payDetails(tripId), queryFn: () => api<PayDetailsView>(`/trips/${tripId}/pay-details`), enabled: status === "signedIn" && !me?.isDemo && Boolean(tripId) });
}

/** Under "You pay Kai": their ways of being paid, each to copy or open. */
export function PayThem({ details, name }: { details: PayDetail[] | undefined; name: string }) {
  const toast = useToast();
  if (!details?.length) return <p className="w-full text-xs text-ink-soft">{name} hasn&apos;t said how they like to be paid.</p>;
  return (
    <ul className="w-full space-y-1.5" data-testid="pay-them">
      {details.map((d) => {
        const href = payLink(d);
        return (
          <li key={d.kind} className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-ink-soft">{PAY_LABEL[d.kind]}</span>
            <span className="min-w-0 break-all font-mono">{d.value}</span>
            <span className="ml-auto flex gap-1.5">
              <Button size="sm" onClick={() => void copyText(d.value).then((ok) => toast(ok ? "Copied" : "Your browser didn't let me copy that", ok ? "ok" : "error"))} aria-label={`Copy ${name}'s ${PAY_LABEL[d.kind]}`}>
                Copy
              </Button>
              {href ? (
                <a href={href} target="_blank" rel="noopener noreferrer" className={buttonClass({ size: "sm" })}>
                  Open {PAY_LABEL[d.kind]}
                </a>
              ) : null}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function PayForm({ saved }: { saved: PayDetail[] }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [typed, setTyped] = useState<Partial<Record<PayKind, string>>>(() => Object.fromEntries(saved.map((d) => [d.kind, d.value])));
  const save = useMutation({
    mutationFn: (body: PayDetailsBody) => api<MyPayDetails>("/me/pay-details", { method: "PUT", body }),
    onSuccess: (view) => {
      qc.setQueryData(keys.myPay, view);
      setTyped(Object.fromEntries(view.details.map((d) => [d.kind, d.value])));
      toast("Saved", "ok");
    },
  });
  const filled = PAY_KINDS.filter((k) => typed[k]?.trim());
  const problems = Object.fromEntries(filled.map((k) => [k, readPayDetail(k, typed[k]!).problem]));
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (filled.some((k) => problems[k])) return;
        save.mutate({ details: filled.map((kind) => ({ kind, value: typed[kind]! })) });
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        {PAY_KINDS.map((k) => (
          <div key={k} className="min-w-0">
            <Label htmlFor={`pay-${k}`}>{PAY_LABEL[k]}</Label>
            <Input
              id={`pay-${k}`}
              value={typed[k] ?? ""}
              onChange={(e) => setTyped((t) => ({ ...t, [k]: e.target.value }))}
              placeholder={PAY_HINT[k]}
              maxLength={200}
              autoComplete="off"
              autoCapitalize="none"
              aria-invalid={Boolean(problems[k]) || undefined}
              aria-describedby={problems[k] ? `pay-${k}-problem` : undefined}
            />
            {problems[k] ? (
              <p id={`pay-${k}-problem`} className="mt-1 text-xs text-warn">
                {problems[k]}
              </p>
            ) : null}
          </div>
        ))}
      </div>
      {save.error ? <ErrorNote error={save.error} /> : null}
      <Button type="submit" variant="primary" size="sm" disabled={save.isPending || filled.some((k) => problems[k])}>
        Save
      </Button>
    </form>
  );
}

/** On my account page: how trip-mates who owe me can pay me back. */
export function MyPaySettings() {
  const q = useQuery({ queryKey: keys.myPay, queryFn: () => api<MyPayDetails>("/me/pay-details") });
  return (
    <section className="ticket p-4 sm:p-5" id="pay" aria-label="How to pay you back" data-testid="my-pay">
      <h2 className="text-sm font-semibold">How to pay you back</h2>
      <p className="mb-3 mt-1 text-xs text-ink-soft">Shown only to trip-mates who owe you when a trip settles up. Never put a bank account or card number here.</p>
      {q.isPending ? <Spinner /> : q.error ? <ErrorNote error={q.error} /> : <PayForm saved={q.data.details} />}
    </section>
  );
}
