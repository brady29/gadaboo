import type { Showcase } from "@/lib/public/home";
import { ThumbDownIcon, ThumbUpIcon } from "../icons";
import { NightMap } from "../night-map";

const VOTES = [
  { title: "Fushimi Inari torii trail", city: "Kyoto", for: 4, against: 0 },
  { title: "Dotonbori street food", city: "Osaka", for: 3, against: 0 },
  { title: "Jagalchi Fish Market", city: "Busan", for: 2, against: 1 },
  { title: "Osaka Castle", city: "Osaka", for: 1, against: 1 },
];

/**
 * The homepage's picture: the sample trip as the app shows it, its route on the night map and a phone with the
 * group's votes. One image to a screen reader; the same route is written out further down the page.
 */
export function ProductView({ trip }: { trip: Showcase }) {
  return (
    <div role="img" aria-label={`Gadaboo showing a sample trip, ${trip.title}: a map of its ${trip.stops.length} stops with the nights in each, and a phone where the group votes on ideas`} className="w-full bg-black lg:flex text-white" data-testid="product-view">
      <div aria-hidden className="relative mx-auto w-full max-w-[96rem] overflow-hidden px-4 pt-5 sm:px-6 lg:pt-8">
        <div className="lg:mr-[23rem] xl:mr-[27rem]">
          <div className="flex items-baseline justify-between gap-4">
            <p className="title text-2xl leading-none sm:text-3xl">{trip.title}</p>
            <p className="hidden font-mono text-xs text-[#a8a8a8] sm:block">
              {trip.nights} nights · {trip.travellers} people
            </p>
          </div>
          <NightMap stops={trip.stops.map((s) => ({ code: s.code, name: s.name, lat: s.lat, lon: s.lon, mode: s.mode }))} className="mt-3 h-52 sm:h-64 lg:h-[max(16rem,calc(100svh-30.5rem))]" />
          <ol className="mt-3 grid grid-cols-3 gap-2 pb-6 sm:grid-cols-6">
            {trip.stops.map((s) => (
              <li key={s.code} className="rounded-lg bg-[#161616] px-3 py-2.5">
                <p className="truncate text-sm font-semibold">{s.name}</p>
                <p className="mt-0.5 font-mono text-[11px] text-[#a8a8a8]">{s.nights} nights</p>
              </li>
            ))}
          </ol>
        </div>
        <div className="absolute bottom-0 right-6 top-8 hidden w-[19rem] rounded-t-[2.2rem] border-[7px] border-b-0 border-[#2a2a2a] bg-[#f5f5f5] px-4 pb-16 pt-6 text-[#0a0a0a] lg:block xl:right-14">
          <p className="title text-xl">Ideas</p>
          <p className="mt-0.5 text-xs text-[#474747]">Best liked first</p>
          <ul className="mt-3 space-y-2.5">
            {VOTES.map((v) => (
              <li key={v.title} className="rounded-xl border border-[#e2e2e2] bg-white p-3">
                <p className="text-sm font-semibold leading-snug">{v.title}</p>
                <p className="mt-0.5 text-xs text-[#5c5c5c]">{v.city}</p>
                <p className="mt-2 flex gap-3 font-mono text-xs">
                  <span className="flex items-center gap-1 rounded-md bg-[#ffc71f] px-2 py-1"><ThumbUpIcon className="h-3.5 w-3.5" />{v.for}</span>
                  <span className="flex items-center gap-1 rounded-md bg-[#ebebeb] px-2 py-1"><ThumbDownIcon className="h-3.5 w-3.5" />{v.against}</span>
                </p>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
