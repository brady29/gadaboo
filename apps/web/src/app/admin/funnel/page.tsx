"use client";

import { endpoints, FUNNEL_LABEL, FUNNEL_STEPS } from "@gadaboo/contracts";
import { shortDate } from "@gadaboo/rules";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { BoardHeader, RequireAuth } from "@/components/shell";
import { ErrorNote, Label, Select, Spinner } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { call } from "@/lib/call";
import { keys } from "@/lib/query-keys";

const RANGES = [7, 30, 90];

function Funnel() {
  const [days, setDays] = useState(30);
  const q = useQuery({ queryKey: keys.funnel(days), queryFn: () => call(endpoints.funnel.view, { query: { days } }), retry: false });
  const forbidden = q.error instanceof ApiError && q.error.status === 403;
  const most = q.data ? Math.max(1, ...FUNNEL_STEPS.map((s) => q.data.totals[s])) : 1;
  return (
    <>
      <BoardHeader title="Funnel" doc="Funnel" width="max-w-5xl" />
      <main className="mx-auto max-w-5xl space-y-6 px-4 py-5 sm:px-6">
        {q.isPending ? <Spinner /> : null}
        {forbidden ? <p className="text-sm text-ink-soft">Only Gadaboo&apos;s admins can see this page.</p> : q.error ? <ErrorNote error={q.error} /> : null}
        {q.data ? (
          <>
            <section className="ticket p-4 sm:p-5" aria-label="Totals" data-testid="funnel-totals">
              <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
                <h2 className="text-sm font-semibold">
                  {shortDate(q.data.from)} to {shortDate(q.data.to)}
                </h2>
                <div>
                  <Label htmlFor="funnel-days">Show the last</Label>
                  <Select id="funnel-days" value={days} onChange={(e) => setDays(Number(e.target.value))}>
                    {RANGES.map((n) => (
                      <option key={n} value={n}>
                        {n} days
                      </option>
                    ))}
                  </Select>
                </div>
              </div>
              <ul className="space-y-2">
                {FUNNEL_STEPS.map((s) => (
                  <li key={s} className="grid grid-cols-[minmax(0,12rem)_1fr_auto] items-center gap-3 text-sm">
                    <span>{FUNNEL_LABEL[s]}</span>
                    <span className="h-2 rounded-full bg-paper-2" aria-hidden>
                      <span className="block h-2 rounded-full bg-accent" style={{ width: `${(q.data.totals[s] / most) * 100}%` }} />
                    </span>
                    <span className="font-mono text-xs font-semibold">{q.data.totals[s].toLocaleString("en-CA")}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-xs text-ink-soft">
                Counts per day (UTC) and nothing about who. Browsers that send Do Not Track or Global Privacy Control aren&apos;t counted, so read these as trends. A visit is the app opened while signed out, so one person can
                make several.
              </p>
            </section>
            <section className="ticket p-4 sm:p-5" aria-label="By day">
              <h2 className="mb-2 text-sm font-semibold">By day</h2>
              {q.data.days.length ? (
                <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Counts by day">
                  <table className="w-full min-w-[44rem] text-left text-xs">
                    <thead className="text-ink-soft">
                      <tr>
                        <th scope="col" className="py-2 pr-3 font-semibold">
                          Day
                        </th>
                        {FUNNEL_STEPS.map((s) => (
                          <th key={s} scope="col" className="px-2 py-2 text-right font-semibold">
                            {FUNNEL_LABEL[s]}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {q.data.days.map((d) => (
                        <tr key={d.day}>
                          <th scope="row" className="py-2 pr-3 font-medium">
                            {shortDate(d.day)}
                          </th>
                          {FUNNEL_STEPS.map((s) => (
                            <td key={s} className="px-2 py-2 text-right font-mono">
                              {d.counts[s] ?? 0}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-sm text-ink-soft">Nothing counted yet.</p>
              )}
            </section>
          </>
        ) : null}
      </main>
    </>
  );
}

export default function AdminFunnelPage() {
  return (
    <RequireAuth>
      <Funnel />
    </RequireAuth>
  );
}
