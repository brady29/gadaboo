import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ModeIcon } from "@/components/icons";
import { PublicPage } from "@/components/public/page";
import { PlanCityButton } from "@/components/public/plan-city-button";
import { Prose } from "@/components/public/prose";
import { Tag } from "@/components/static";
import { destinationLd } from "@/lib/public/json-ld";
import { publicMetadata } from "@/lib/public/metadata";
import {
  airportsOf,
  allPlaces,
  areasOf,
  COST_NOTE,
  dayCosts,
  durationLabel,
  entryFacts,
  linksTo,
  MODE_LABEL,
  nearbyPlaces,
  pickFacts,
  picksByGroup,
  PICKS_LABEL,
  placeBySlug,
  placeCredits,
  placeDescription,
  placePath,
  placeTitle,
} from "@/lib/public/places";
import { slugify } from "@/lib/public/slug";
import { longDate } from "@gadaboo/rules";

/** One city, from the seed files: every page is made when the site is built. */
export const dynamic = "force-static";
export const dynamicParams = false;
export const generateStaticParams = () => allPlaces().map((p) => ({ slug: p.slug }));

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const place = placeBySlug((await params).slug);
  return place ? publicMetadata({ title: placeTitle(place), description: placeDescription(place), path: placePath(place.slug) }) : {};
}

const H2 = "title scroll-mt-6 text-2xl leading-tight text-ink";
const LINK = "font-medium text-sky underline-offset-4 hover:underline";

export default async function PlacePage({ params }: Props) {
  const place = placeBySlug((await params).slug);
  if (!place) notFound();
  const groups = picksByGroup(place.picks);
  const areas = areasOf(place.code);
  const costs = dayCosts(place);
  const ports = airportsOf(place.code);
  const ways = linksTo(place.code);
  const entry = entryFacts(place.countryIso);
  const path = placePath(place.slug);
  const city = { code: place.code, name: place.name, country: place.countryName, iso: place.countryIso, slug: place.slug, lat: place.lat, lon: place.lon };
  return (
    <PublicPage
      title={place.name}
      doc={placeTitle(place)}
      intro={`${place.countryName} · ${place.picks.length} ideas for a group trip`}
      trail={[{ name: "Places", path: "/places" }, { name: place.name, path }]}
      data={[destinationLd({ name: place.name, country: place.countryName, path, description: placeDescription(place), lat: place.lat, lon: place.lon, attractions: place.picks.slice(0, 12).map((p) => ({ name: p.title, description: p.summary, lat: p.lat, lon: p.lon })) })]}
      width="max-w-5xl"
    >
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <PlanCityButton city={city} className="h-12 px-6 !text-base" />
        <p className="max-w-md text-sm text-ink-soft">Start a trip with {place.name} filled in. Your group votes on ideas like these, and adds its own.</p>
      </div>
      <nav aria-label="On this page" className="mt-6 flex flex-wrap gap-1.5 text-sm">
        {[...groups.map((g) => g.title), ...(areas.length ? ["Where to stay"] : []), "What a day costs", "Getting there"].map((t) => (
          <a key={t} href={`#${slugify(t)}`} className="rounded-full border border-line bg-card px-3 py-1.5 hover:border-ink-faint">{t}</a>
        ))}
      </nav>
      <p className="mt-6 text-sm text-ink-soft" data-testid="ai-label">{PICKS_LABEL} Written {longDate(place.writtenOn)}.</p>

      <div className="mt-6 space-y-12">
        {groups.map((g) => (
          <section key={g.title} aria-labelledby={slugify(g.title)}>
            <h2 id={slugify(g.title)} className={H2}>{g.title}</h2>
            <ul className="mt-4 grid gap-x-8 sm:grid-cols-2">
              {g.picks.map((p) => (
                <li key={p.id} className="border-t border-line py-4">
                  <h3 className="font-semibold">
                    {p.title}
                    {p.nameLocal && p.nameLocal !== p.title ? <span className="ml-2 font-normal text-ink-faint">{p.nameLocal}</span> : null}
                  </h3>
                  <p className="mt-1 text-sm leading-relaxed text-ink-soft">{p.summary}</p>
                  <p className="mt-1.5 text-xs text-ink-faint">{pickFacts(p)}</p>
                </li>
              ))}
            </ul>
          </section>
        ))}

        {areas.length ? (
          <section aria-labelledby="where-to-stay">
            <h2 id="where-to-stay" className={H2}>Where to stay</h2>
            <p className="mt-2 text-sm text-ink-soft">Neighbourhoods to put to the group&apos;s vote, not recommendations.</p>
            <ul className="mt-4 grid gap-3 sm:grid-cols-2">
              {areas.map((a) => (
                <li key={a.id} className="rounded-xl border border-line bg-card p-4">
                  <h3 className="font-semibold">{a.name}</h3>
                  {a.note ? <p className="mt-1 text-sm text-ink-soft">{a.note}</p> : null}
                  <div className="mt-2 flex flex-wrap gap-1.5">{a.vibes.map((v) => <Tag key={v}>{v}</Tag>)}</div>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <section aria-labelledby="what-a-day-costs">
          <h2 id="what-a-day-costs" className={H2}>What a day costs</h2>
          <ul className="mt-4 grid gap-3 sm:grid-cols-3">
            {costs.rows.map((r) => (
              <li key={r.label} className="rounded-xl border border-line bg-card p-4">
                <h3 className="text-sm text-ink-soft">{r.label}</h3>
                <p className="title mt-1 text-3xl">${r.total}</p>
                <p className="mt-2 text-xs leading-relaxed text-ink-faint">Stay ${r.stay} · food ${r.food} · activities ${r.activities} · around town ${r.local}</p>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-ink-faint">{COST_NOTE}{costs.assumed ? " This country's price level is a guess." : ""}</p>
        </section>

        <section aria-labelledby="getting-there">
          <h2 id="getting-there" className={H2}>Getting there</h2>
          <p className="mt-3 text-sm text-ink-soft">
            {ports.length ? <>Airports: {ports.map((a) => `${a.name} (${a.code})`).join(", ")}.</> : <>No airport of its own in our list: look at the nearest big city.</>}
          </p>
          {ways.length ? (
            <>
              <ul className="mt-3 max-w-2xl divide-y divide-line border-y border-line">
                {ways.map((w) => (
                  <li key={`${w.code}-${w.mode}`} className="flex items-center gap-3 py-2.5 text-sm">
                    <ModeIcon mode={w.mode} className="h-4 w-4 shrink-0 text-ink-faint" aria-hidden />
                    <Link href={placePath(w.slug)} prefetch={false} className={LINK}>{w.name}</Link>
                    <span className="ml-auto text-right text-ink-soft">{MODE_LABEL[w.mode] ?? w.mode}, about {durationLabel(w.minutes)}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-xs text-ink-faint">Estimates from {longDate(ways[0]!.asOf)}. Check times before you book.</p>
            </>
          ) : null}
          {entry ? (
            <div className="mt-6 max-w-2xl rounded-xl border border-line bg-card p-4 text-sm" data-testid="entry-facts">
              <h3 className="font-semibold">Entry for Canadian passports: {entry.label.toLowerCase()}</h3>
              <p className="mt-1 text-ink-soft">{entry.note}{entry.arrivalForm ? ` Arrival form: ${entry.arrivalForm}` : ""}</p>
              <p className="mt-2 text-xs text-ink-faint">
                <a href={entry.sourceUrl} className="underline underline-offset-2">Government of Canada page</a>, checked {longDate(entry.checkedOn)}. Rules change and differ by passport, so check yours.
              </p>
            </div>
          ) : null}
        </section>

        <section aria-labelledby="nearby">
          <h2 id="nearby" className={H2}>Nearby</h2>
          <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-sm">
            {nearbyPlaces(place).map((n) => (
              <li key={n.place.code}><Link href={placePath(n.place.slug)} prefetch={false} className={LINK}>{n.place.name}</Link> <span className="text-ink-faint">{n.km} km</span></li>
            ))}
          </ul>
        </section>

        <section aria-label="Sources" className="border-t border-line pt-4 [&_*]:!text-xs">
          <Prose markdown={placeCredits.join("\n\n")} />
        </section>
      </div>
    </PublicPage>
  );
}
