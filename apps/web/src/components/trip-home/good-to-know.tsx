"use client";

import type { GoodToKnowCountry } from "@gadaboo/contracts";
import { CURRENCIES, shortDate, timeDifferenceText } from "@gadaboo/rules";
import type { ReactNode } from "react";
import { useGoodToKnow } from "@/lib/trip-kit";

const CHECK = "Check locally";

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[7rem_minmax(0,1fr)] gap-3 py-1.5 text-sm">
      <dt className="text-ink-soft">{label}</dt>
      <dd className="break-words">{children}</dd>
    </div>
  );
}

function Country({ c, open }: { c: GoodToKnowCountry; open: boolean }) {
  const money = c.currency ? `${CURRENCIES[c.currency]?.name ?? c.currency} (${c.currency})` : CHECK;
  const power = c.volts ? `${c.volts} V` : "";
  return (
    <details className="border-t border-line py-2" open={open} data-testid="good-to-know-country" data-country={c.iso}>
      <summary className="flex min-h-8 cursor-pointer items-center text-sm font-medium">{c.name}</summary>
      <dl className="pb-1">
        <Fact label="Money">{money}</Fact>
        <Fact label="Time">{c.fromHome.length ? c.fromHome.map(timeDifferenceText).join(", then ") : CHECK}</Fact>
        <Fact label="Plugs">
          {c.plugs.length ? `Type ${c.plugs.join(", ")}` : CHECK}
          {power ? ` · ${power}` : ""}
          {c.needsAdapter ? <span className="font-medium text-warn"> · bring an adapter</span> : c.needsAdapter === false ? " · plugs from home fit" : ""}
        </Fact>
        <Fact label="Driving">{c.drives ? `On the ${c.drives}` : CHECK}</Fact>
        <Fact label="Emergency">
          {c.emergency.length ? (
            <>
              {c.emergency.map((n, i) => (
                <span key={n}>
                  {i ? ", " : ""}
                  <a href={`tel:${n}`} className="font-mono font-semibold text-sky hover:underline">
                    {n}
                  </a>
                </span>
              ))}
              <span className="block text-xs text-ink-soft">Each may reach a different service. Check which is which when you arrive.</span>
            </>
          ) : (
            CHECK
          )}
        </Fact>
      </dl>
    </details>
  );
}

/** Money, time, plugs, driving and emergency numbers for each country on the route, from the datasets named under it. */
export function GoodToKnow({ routeId, version }: { routeId: string; version: number | undefined }) {
  const view = useGoodToKnow(routeId, version).data;
  if (!view?.countries.length) return null;
  return (
    <section className="ticket p-4" aria-label="Good to know" data-testid="good-to-know">
      <h2 className="mb-2 text-sm font-semibold">Good to know</h2>
      {view.countries.map((c) => (
        <Country key={c.iso} c={c} open={view.countries.length === 1} />
      ))}
      <details className="border-t border-line pt-2 text-xs text-ink-soft">
        <summary className="flex min-h-8 cursor-pointer items-center">Where this comes from{view.checkedOn ? ` · copied ${shortDate(view.checkedOn)}, ${view.checkedOn.slice(0, 4)}` : ""}</summary>
        <ul className="space-y-1 pb-1">
          {view.sources.map((s) => (
            <li key={s.name + s.covers}>
              {s.covers}:{" "}
              <a href={s.url} target="_blank" rel="noopener noreferrer" className="text-sky hover:underline">
                {s.name}
              </a>{" "}
              ({s.licence})
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}
