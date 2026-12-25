"use client";

import { TasteNudge } from "@/components/taste-quiz";
import type { RouteSummary, RouteView, TripDetail } from "@gadaboo/contracts";
import { TRIP_SHAPE_LABEL, movesBetweenPlaces, shortDate, tripShape, type TripShape } from "@gadaboo/rules";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { WriteItUp } from "@/components/guides";
import { Photo } from "@/components/photo";
import { RouteLineGlobe } from "@/components/route-line-globe";
import { SaveOffline } from "@/components/save-offline";
import { ScreenError } from "@/components/screen-error";
import { BoardHeader, BoardStat, RequireAuth } from "@/components/shell";
import { Timeline } from "@/components/timeline";
import { DecideTogether } from "@/components/trip-home/group";
import { GoodToKnow } from "@/components/trip-home/good-to-know";
import { KeepAtHand } from "@/components/trip-home/handy";
import { NextUp, StageCard, useTripNow } from "@/components/trip-home/now";
import { TravellersPanel } from "@/components/trip-home/people";
import { AllRoutes } from "@/components/trip-home/routes";
import { ArchivedBanner, TripSettings } from "@/components/trip-home/settings";
import { TripTiles } from "@/components/trip-home/tiles";
import { Button, ButtonLink, buttonClass, ChecksBadge, Spinner } from "@/components/ui";
import { routeCityCovers } from "@/lib/photo";
import { useRoute, useTrip } from "@/lib/queries";
import { routeHref } from "@/lib/routes";
import { PLANNER_NAME, useTripSetup } from "@/lib/setup";
import { useMoney } from "@/lib/money";

/** The line under the map: nights and stops on a tour, nights in one place on a stay, just the day on a day trip. */
function routeCaption(shape: TripShape, route: RouteSummary): string {
  const nights = `${route.totalNights} night${route.totalNights === 1 ? "" : "s"}`;
  if (shape === "day" && route.totalNights === 0) return route.stopCount > 1 ? `A day out · ${route.stopCount} places` : "A day out";
  if (shape !== "tour" && route.stopCount <= 1) return nights;
  return `${nights} · ${route.stopCount} stop${route.stopCount === 1 ? "" : "s"}`;
}

/**
 * The route the group is going with. Where and in what order comes first, in words and as the strip; the line map
 * under it is for looking at. Dates, cost and the countdown are in the page's header.
 */
function CurrentRoute({ trip, route, view }: { trip: TripDetail; route: RouteSummary; view: RouteView | undefined }) {
  const router = useRouter();
  const shape = tripShape(trip.trip);
  const tour = movesBetweenPlaces(shape);
  const href = routeHref(trip.trip.id, route.id);
  return (
    <section className="ticket" aria-label="Current route">
      <div className="flex items-start justify-between gap-3 p-4 pb-3">
        <div className="min-w-0">
          <h2 className="title text-lg font-semibold leading-snug">
            <Link href={href} className="hover:underline">
              {route.name}
            </Link>
          </h2>
          <p className="mt-0.5 text-xs text-ink-faint">
            {tour ? "Current route" : TRIP_SHAPE_LABEL[shape].title} · {routeCaption(shape, route)}
          </p>
        </div>
        <ButtonLink href={href} size="sm">
          {tour ? "Open route" : "Open the plan"}
        </ButtonLink>
      </div>
      <div className="space-y-3 px-4 pb-4">
        <p className="text-sm text-ink-soft" data-testid="route-cities">
          {route.cities.join(" → ") || "No stops yet"}
        </p>
        {view ? <Timeline view={view} variant="inline" /> : <div className="h-12 animate-pulse rounded-md bg-paper-2" />}
        <ChecksBadge level={route.checksLevel} />
      </div>
      {view?.stops.length ? (
        // The route's line view; clicking it opens the route on the 3D globe.
        <RouteLineGlobe view={view} className="h-64 rounded-b-[13px] border-t border-line sm:h-80" onShowStop={(stopId) => router.push(`${href}#stop-${stopId}`)} />
      ) : null}
    </section>
  );
}

/**
 * What trip setup did, or is doing, with a link to the full plan. Unfinished, it is the first thing on the page
 * (`part="open"`); once done it is a note to look back on, further down (`part="done"`).
 */
function SetupCard({ tripId, isOwner, part }: { tripId: string; isOwner: boolean; part: "open" | "done" }) {
  const setup = useTripSetup(tripId);
  const s = setup.data;
  if (!s || s.state === "none" || (s.state === "ready" && !isOwner)) return null;
  if ((s.state === "done") !== (part === "done")) return null;
  const href = `/trips/${tripId}/setup`;
  const text =
    s.state === "done" && s.result
      ? s.result.summary
      : s.state === "running"
        ? "I'm setting this trip up: choosing cities, stays and ideas."
        : s.state === "ready"
          ? "Your setup answers are saved. I can draft a first plan from them."
          : "I couldn't finish setting up this trip. Your answers are saved, so you can try again.";
  return (
    <section className="rounded-2xl border border-line bg-card p-4" data-testid="setup-card">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xs font-semibold text-ink-soft">
          {s.state === "done" && s.result ? `Set up by ${PLANNER_NAME[s.result.planner]}` : "Trip setup"}
        </h2>
        <Link href={href} className="text-sm font-medium text-accent-text hover:underline">
          {s.state === "done" ? "See the plan" : s.state === "running" ? "Watch" : isOwner ? "Set it up" : "Open"}
        </Link>
      </div>
      <p className="mt-1.5 line-clamp-3 text-sm text-ink-soft">{text}</p>
    </section>
  );
}

/**
 * Shown once to someone who has just joined from an invite link. They used to land on the trip's home page with no
 * word about what they could now do or where to start; voting on the ideas is the first useful thing a friend does.
 */
function Welcome({ trip }: { trip: TripDetail }) {
  const router = useRouter();
  const params = useSearchParams();
  if (params.get("welcome") !== "1") return null;
  const base = `/trips/${trip.trip.id}`;
  const current = trip.routes.find((r) => r.isCurrent) ?? trip.routes[0];
  const can =
    trip.role === "viewer"
      ? "You can look around, vote on ideas and comment."
      : "You can vote on ideas, comment, and change the plan: stops, nights, tickets and hotels.";
  return (
    <>
      <section className="rounded-2xl border border-ok/40 bg-ok/10 p-4" aria-labelledby="welcome-heading" data-testid="welcome-card">
        <h2 id="welcome-heading" className="font-semibold">
          You&apos;re in. Welcome to {trip.trip.name}
        </h2>
        <p className="mt-1 text-sm text-ink-soft">{can} A good place to start is the ideas: vote them up or down to say what you&apos;d like to do.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <ButtonLink href={`${base}/swipe`} variant="primary" size="sm">
            Vote on the ideas
          </ButtonLink>
          {current ? (
            <ButtonLink href={routeHref(trip.trip.id, current.id)} size="sm">
              See the route
            </ButtonLink>
          ) : null}
          <ButtonLink href="/guide" size="sm" variant="ghost">
            How Gadaboo works
          </ButtonLink>
          <Button size="sm" variant="ghost" className="ml-auto" onClick={() => router.replace(base)}>
            Got it
          </Button>
        </div>
      </section>
      {/* Just joined: the taste quiz, so the group's ideas and the agent fit them from the start. */}
      <TasteNudge intro={`Your answers help ${trip.trip.name} fit you too.`} />
    </>
  );
}

/** The current route's cities, one photo after another, behind the trip's name. Credits are on the stop cards. */
function CoverStrip({ covers }: { covers: ReturnType<typeof routeCityCovers> }) {
  const shown = covers.slice(0, 6);
  return (
    <div className="flex h-full" data-testid="cover-strip">
      {shown.map((c, i) => (
        <div key={c.code} className="h-full min-w-0 flex-1">
          <Photo cover={c.cover} aspect="fill" alt="" credit={false} eager={i < 3} sizes={`${Math.ceil(100 / shown.length)}vw`} />
        </div>
      ))}
    </div>
  );
}

function TripHome({ tripId }: { tripId: string }) {
  const { roughCad } = useMoney();
  const trip = useTrip(tripId);
  // As everywhere: the route marked current, else the first.
  const current = trip.data?.routes.find((r) => r.isCurrent) ?? trip.data?.routes[0];
  const currentView = useRoute(current?.id ?? "");
  const now = useTripNow(tripId, trip.data, current, currentView);

  if (trip.isPending) return <div className="mx-auto max-w-6xl px-4 py-8"><Spinner /></div>;
  if (trip.error) return <ScreenError error={trip.error} what="trip" tripId={tripId} onRetry={() => void trip.refetch()} />;
  const t = trip.data;
  const covers = routeCityCovers(currentView.data);
  // A stay or a day trip has one plan; the list of routes only shows once someone made a second one.
  const showRoutes = movesBetweenPlaces(tripShape(t.trip)) || t.routes.length > 1;
  const { stage, dates, clock } = now;
  const away = stage === "soon" || stage === "on";
  const isOwner = t.role === "owner";
  const archived = Boolean(t.trip.archivedAt);
  const offline = <SaveOffline tripId={tripId} currentRouteId={current?.id ?? null} />;

  return (
    <>
      <BoardHeader
        title={t.trip.name}
        backdrop={covers.length ? <CoverStrip covers={covers} /> : undefined}
        meta={
          <>
            <BoardStat label="Departs" value={shortDate(dates.setOff)} />
            {t.trip.homeCity ? <BoardStat label="From" value={t.trip.homeCity} /> : null}
            {current?.stopCount ? <BoardStat label="Home" value={shortDate(dates.returnDate)} /> : null}
            {clock ? <BoardStat label={clock.label} value={clock.value} /> : null}
            {current?.stopCount ? (
              <BoardStat label="Per person" value={<span data-testid="trip-per-person">≈{roughCad(current.estimatePerPersonCad ?? current.perPersonCad)}</span>} />
            ) : null}
            <BoardStat label="Group size" value={t.trip.travellers ?? 1} />
          </>
        }
        actions={
          // Beside the page the invite box is already in view; stacked, it is a long way down.
          isOwner && !archived ? (
            <a href="#invite" className={buttonClass({ variant: "board", size: "sm" }, "xl:hidden")}>
              Invite
            </a>
          ) : null
        }
      />
      {/* Two columns when the page itself is wide enough (the menu takes 255px of a laptop screen). */}
      <div className="@container">
        <main className="mx-auto grid max-w-6xl grid-cols-1 gap-4 px-4 py-4 sm:px-6 @[60rem]:grid-cols-[minmax(0,1fr)_300px] @[60rem]:gap-5" data-stage={stage}>
          <div className="min-w-0 space-y-4">
            <Suspense fallback={null}>
              <Welcome trip={t} />
            </Suspense>
            <ArchivedBanner trip={t} />
            <SetupCard tripId={tripId} isOwner={isOwner} part="open" />
            <StageCard tripId={tripId} now={now} />
            {/* An archived trip asks nothing of anyone, and afterwards the settling-up card already says what is left. */}
            {archived || (stage === "after" && now.spent) ? null : <NextUp tripId={tripId} now={now} />}
            {/* Voting, dates and money are settled before the trip, by more than one person. */}
            {!archived && stage !== "on" && stage !== "after" && (t.members.length > 1 || (t.trip.travellers ?? 1) > 1) ? <DecideTogether trip={t} hasStops={Boolean(current?.stopCount)} /> : null}
            <TripTiles tripId={tripId} now={now} />
            <KeepAtHand tripId={tripId} stops={currentView.data?.stops ?? []} />
            <WriteItUp tripId={tripId} />
            {current ? <CurrentRoute trip={t} route={current} view={currentView.data} /> : null}
            {current ? <GoodToKnow routeId={current.id} version={currentView.data?.route.version} /> : null}
            {showRoutes ? <AllRoutes trip={t} folded={stage !== "planning"} /> : null}
            <SetupCard tripId={tripId} isOwner={isOwner} part="done" />
          </div>
          <aside className="space-y-4" aria-label="People and settings">
            <TravellersPanel trip={t} />
            {/* The week before and on the road, a copy on the phone matters; otherwise it is a setting. */}
            {away || !isOwner ? offline : null}
            <TripSettings trip={t}>{away ? null : offline}</TripSettings>
          </aside>
        </main>
      </div>
    </>
  );
}

export default function TripPage() {
  const { tripId } = useParams<{ tripId: string }>();
  return (
    <RequireAuth>
      <TripHome tripId={tripId} />
    </RequireAuth>
  );
}
