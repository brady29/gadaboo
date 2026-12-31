"use client";

import type { RouteView } from "@gadaboo/contracts";
import type { TripEstimate } from "@gadaboo/rules";
import { entryKindLabel, shortDate } from "@gadaboo/rules";
import Link from "next/link";
import { useAuth } from "@/lib/auth";
import { countryName } from "@/lib/country-name";
import { ChecksBadge, LevelIcon, Panel } from "./ui";
import { useMoney } from "@/lib/money";

/** What each country on the route needs to get in and the days used against what it allows, fixed-date events, and the return date. */
export function ChecksPanel({ view, estimate = view.estimate }: { view: RouteView; estimate?: TripEstimate }) {
  const { roughCad } = useMoney();
  const { checks } = view;
  const problems = checks.checks.filter((c) => c.kind !== "total-nights" && c.kind !== "return-date" && c.kind !== "visa-days");
  const { me } = useAuth();
  const passports = [...new Set(checks.visa.flatMap((c) => (c.passport ? [c.passport] : [])))];
  const bothPassports = passports.length > 1;
  const ofDataset = checks.visa.find((c) => c.source === "dataset");
  // The rules someone sees without saying which passport they hold are the Canadian ones, and say so.
  const forWhom = bothPassports ? ` · your passports, ${passports.map(countryName).join(" and ")}` : passports[0] === "CA" ? " · Canadian passports" : passports[0] ? ` · your passport, ${countryName(passports[0])}` : "";
  return (
    <Panel title="Checks" action={<ChecksBadge level={checks.level} />}>
      <dl className="mb-4 grid grid-cols-3 gap-2 text-center">
        <div className="rounded-lg bg-paper px-2 py-2">
          <dt className="text-xs text-ink-faint">Nights</dt>
          <dd className="font-mono text-lg font-semibold" data-testid="total-nights">
            {checks.totalNights}
          </dd>
        </div>
        <div className="rounded-lg bg-paper px-2 py-2">
          <dt className="text-xs text-ink-faint">Home</dt>
          <dd className="font-mono text-lg font-semibold" data-testid="return-date">
            {shortDate(checks.returnDate)}
          </dd>
        </div>
        <div className="rounded-lg bg-paper px-2 py-2">
          <dt className="text-xs text-ink-faint">Per person, about</dt>
          <dd className="font-mono text-lg font-semibold" data-testid="checks-per-person">
            {roughCad(estimate.perPerson.total)}
          </dd>
        </div>
      </dl>

      {checks.visa.length ? (
        <div className="mb-4 space-y-3" data-testid="entry-rules">
          <div className="text-xs font-semibold text-ink-faint" data-testid="entry-rules-for">
            Getting in{forWhom}
          </div>
          {ofDataset ? (
            <p className="text-xs text-ink-soft" data-testid="entry-rules-less-certain">
              These come from an open dataset{ofDataset.checkedOn ? ` last updated ${shortDate(ofDataset.checkedOn)}, ${ofDataset.checkedOn.slice(0, 4)}` : ""}, not checked by hand. Treat them as a first look and check the
              official source before you book.
            </p>
          ) : null}
          {me && !me.isDemo && !me.passports?.length ? (
            <p className="text-xs text-ink-soft">
              Travelling on another passport?{" "}
              <Link href="/me" className="text-sky hover:underline">
                Set yours
              </Link>{" "}
              and I&apos;ll check for it. Only you see it.
            </p>
          ) : null}
          {checks.visa.map((country) => {
            const needsAction = country.kind !== "visa-free" || country.source === "dataset";
            const details = country.note || country.arrivalForm || country.sourceUrl;
            return (
              <div key={country.countryIso} data-testid="entry-rule" data-country={country.countryIso} data-kind={country.kind}>
                <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-x-2 text-sm">
                  <span className="font-medium">
                    {country.countryName}{" "}
                    <span className={`ml-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${country.kind !== "visa-free" ? "bg-warn/15 text-warn" : "bg-ok/10 text-ok"}`}>{entryKindLabel(country.kind)}</span>
                  </span>
                  <span className="text-xs text-ink-soft">
                    {bothPassports && country.passport ? `${countryName(country.passport)} passport · ` : ""}
                    {country.entries.length} entr{country.entries.length === 1 ? "y" : "ies"} ·{" "}
                    {country.daysUnknown ? "check how long you can stay" : country.windowDays ? `up to ${country.limitDays} days in any ${country.windowDays}` : `up to ${country.limitDays} days each`}
                  </span>
                </div>
                <ul className="space-y-2">
                  {country.entries.map((e, i) => {
                    // A route saved on this device before days were counted across entries has no usedDays.
                    const used = e.usedDays ?? e.days;
                    const pct = Math.min(100, (used / country.limitDays) * 100);
                    return (
                      <li key={i} data-testid="visa-entry">
                        <div className="mb-1 flex justify-between text-xs">
                          <span className="truncate pr-2 text-ink-soft">
                            {shortDate(e.arrive)} to {shortDate(e.depart)} · {e.cities.join(", ")}
                          </span>
                          <span className={`font-mono font-semibold ${e.overLimit ? "text-err" : "text-ink"}`}>
                            {country.daysUnknown ? `${used} day${used === 1 ? "" : "s"}` : `${used}/${country.limitDays}`}
                          </span>
                        </div>
                        {country.daysUnknown ? null : (
                          <div className="h-2 overflow-hidden rounded-full bg-paper-2" role="meter" aria-valuenow={used} aria-valuemin={0} aria-valuemax={country.limitDays} aria-label={`${country.countryName} entry ${i + 1} days`}>
                            <div className={`h-full rounded-full ${e.overLimit ? "bg-err" : pct > 85 ? "bg-warn" : "bg-ok"}`} style={{ width: `${pct}%` }} />
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
                {details ? (
                  // What needs doing before the trip is open; the rest is a tap away.
                  <details className="mt-1.5 text-xs text-ink-soft" open={needsAction}>
                    <summary className="cursor-pointer text-sky hover:underline">What you need</summary>
                    <div className="mt-1 space-y-1">
                      {country.note ? <p>{country.note}</p> : null}
                      {country.arrivalForm ? (
                        <p>
                          <span className="font-medium text-ink">Arrival form:</span> {country.arrivalForm}
                        </p>
                      ) : null}
                      {country.sourceUrl ? (
                        <p className="text-ink-faint">
                          {country.checkedOn ? `${country.source === "dataset" ? "Dataset updated" : "Checked"} ${shortDate(country.checkedOn)}, ${country.checkedOn.slice(0, 4)}. ` : ""}Rules change:{" "}
                          <a href={country.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-sky hover:underline">
                            confirm on {new URL(country.sourceUrl).hostname.replace(/^www\./, "")}
                          </a>{" "}
                          before booking.
                        </p>
                      ) : null}
                    </div>
                  </details>
                ) : null}
              </div>
            );
          })}
        </div>
      ) : null}

      {problems.length ? (
        <ul className="space-y-2.5">
          {problems.map((c) => (
            <li key={c.id} className="flex gap-2 text-sm">
              <LevelIcon level={c.level} className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="min-w-0">
                <div className="font-medium">{c.title}</div>
                <div className="text-xs text-ink-soft">{c.detail}</div>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-ink-soft">No fixed-date events planned yet.</p>
      )}
    </Panel>
  );
}
