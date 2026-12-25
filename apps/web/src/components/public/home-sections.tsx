import Link from "next/link";
import { FAQ, type Showcase } from "@/lib/public/home";
import { ModeIcon } from "../icons";

/** One whole route on the homepage: its stops, what the entry checks say, and what to book first. */
export function RouteShowcase({ trip }: { trip: Showcase }) {
  return (
    <section aria-labelledby="route-title" className="mx-auto w-full max-w-[96rem] px-4 pt-16 sm:px-6 sm:pt-24" data-testid="route-showcase">
      <h2 id="route-title" className="title max-w-4xl text-4xl leading-none text-ink sm:text-6xl">
        Six cities, two countries, one plan
      </h2>
      <p className="mt-4 max-w-2xl text-base text-ink-soft">
        {trip.title}, {trip.dates}, for {trip.travellers} people from {trip.home}. The group is made up; the checks are the ones every Gadaboo route gets.
      </p>
      <div className="mt-8 grid gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-16">
        <ol className="border-t border-line">
          {trip.stops.map((s) => (
            <li key={s.code} className="flex items-center gap-4 border-b border-line py-3">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-paper-2 text-ink-soft" title={s.modeLabel}>
                <ModeIcon mode={s.mode} className="h-4 w-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold text-ink">{s.name}</span>
                <span className="block text-sm text-ink-soft">{s.country}</span>
              </span>
              <span className="text-right">
                <span className="block font-semibold text-ink">{s.nights} nights</span>
                <span className="block font-mono text-xs text-ink-soft">{s.dates}</span>
              </span>
            </li>
          ))}
        </ol>
        <div className="space-y-8">
          <div>
            <h3 className="title text-2xl text-ink">Entry rules</h3>
            <p className="mt-1 text-sm text-ink-soft">For Canadian passports. Check the source again before you book.</p>
            <ul className="mt-3 space-y-3">
              {trip.visas.map((v) => (
                <li key={v.country} className="rounded-xl border border-line bg-card p-4">
                  <p className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                    <b className="text-ink">{v.country}</b>
                    <span className={`text-sm font-semibold ${v.ok ? "text-ok" : "text-err"}`}>
                      {v.label}, {v.days} of {v.limit} days
                    </span>
                  </p>
                  {v.form ? <p className="mt-1 text-sm text-ink-soft">{v.form}</p> : null}
                  <p className="mt-2 text-xs text-ink-faint">
                    <a href={v.sourceUrl} className="underline underline-offset-2 hover:text-ink">Government of Canada travel page</a>, checked {v.checked}
                  </p>
                </li>
              ))}
              {trip.warnings.map((w) => (
                <li key={w.title} className="rounded-xl border border-warn/40 bg-warn/10 p-4 text-sm">
                  <b>{w.title}.</b> {w.detail}
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h3 className="title text-2xl text-ink">Next to book</h3>
            <ol className="mt-3 divide-y divide-line border-y border-line">
              {trip.toBook.map((b) => (
                <li key={b.title} className="py-3">
                  <p className="flex items-baseline justify-between gap-4">
                    <b className="text-ink">{b.title}</b>
                    <span className="shrink-0 font-mono text-xs text-ink-soft">{b.date}</span>
                  </p>
                  <p className="mt-0.5 text-sm text-ink-soft">{b.why}</p>
                </li>
              ))}
            </ol>
          </div>
          <Link href="/sample" prefetch={false} className="inline-block font-semibold text-sky underline-offset-4 hover:underline">
            Open the whole sample trip
          </Link>
        </div>
      </div>
    </section>
  );
}

export function HomeFaq() {
  return (
    <section aria-labelledby="faq-title" className="mx-auto grid w-full max-w-[96rem] gap-x-16 gap-y-6 px-4 pt-16 sm:px-6 sm:pt-24 lg:grid-cols-[minmax(0,5fr)_minmax(0,8fr)]" data-testid="home-faq">
      <h2 id="faq-title" className="title text-4xl leading-none text-ink sm:text-6xl">
        Before you start
      </h2>
      <div className="border-t border-line">
        {FAQ.map(({ q, a }) => (
          <details key={q} className="group border-b border-line">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 text-lg font-semibold text-ink [&::-webkit-details-marker]:hidden">
              {q}
              <span aria-hidden className="text-2xl font-normal leading-none text-ink-faint transition-transform group-open:rotate-45">+</span>
            </summary>
            <p className="max-w-2xl pb-5 leading-relaxed text-ink-soft">{a}</p>
          </details>
        ))}
      </div>
    </section>
  );
}
