import type { Repositories } from "../repositories";
import type { DayDrafts } from "./day-draft";
import type { Notifier } from "./notify/service";

export interface VoteRoundDeps {
  repos: Repositories;
  drafts: DayDrafts;
  notices: Pick<Notifier, "send">;
  /** Tells open pages; left out in the daily job. */
  notify?: (tripId: string, routeId: string | null) => void;
  log: { warn(obj: unknown, msg?: string): void };
}

const APPLY_TRIES = 3;

/**
 * Voting deadlines. One ends when it passes or when every member says they are done, whichever is first, and then the
 * current route's days are drafted from the votes and everyone is told. It is checked whenever someone opens the
 * trip's votes, and by the reminders job for trips nobody opens.
 */
export function createVoteRounds({ repos, drafts, notices, notify, log }: VoteRoundDeps) {
  /** Ends the trip's deadline if it is time. Returns true when this call ended it. */
  async function settle(tripId: string, now = new Date()): Promise<boolean> {
    const round = await repos.votes.round(tripId);
    if (!round?.endsAt) return false;
    const progress = await repos.votes.progress(tripId);
    const everyone = progress.length > 0 && progress.every((m) => m.done);
    const early = round.endsAt > now.toISOString();
    if (early && !everyone) return false;
    if (!(await repos.votes.claimRound(tripId, round.endsAt, early))) return false;

    const routeId = await repos.trips.currentRouteId(tripId);
    let drafted = false;
    // With no votes there is nothing to turn into days, and a plan nobody asked for would only be in the way.
    if (routeId && progress.some((m) => m.votes > 0)) {
      for (let i = 0; i < APPLY_TRIES && !drafted; i++) {
        try {
          const found = await drafts.preview(routeId);
          if (!found) break;
          await drafts.apply(routeId, found.draft.version);
          drafted = true;
        } catch (err) {
          if (i === APPLY_TRIES - 1) log.warn({ err, tripId }, "vote round: couldn't draft the days");
          // Someone else may be writing a draft: give them a moment.
          else await new Promise((done) => setTimeout(done, 400));
        }
      }
    }
    if (drafted) await repos.votes.roundPlanned(tripId).catch((err: unknown) => log.warn({ err, tripId }, "vote round: couldn't note that the days are planned"));
    notify?.(tripId, drafted ? routeId : null);
    await Promise.all(
      progress.map((m) =>
        notices
          .send(m.id, {
            kind: "vote",
            tripId,
            title: `Voting is over for ${round.tripName}`,
            body: drafted ? "I turned your votes into days with times. Have a look, and move anything you like." : "Open the trip to turn your votes into days.",
            url: `/trips/${tripId}/itinerary`,
            dedupeKey: `vote-over:${tripId}:${round.endsAt}`,
          })
          .catch((err: unknown) => log.warn({ err }, "vote round: couldn't send a notice")),
      ),
    );
    return true;
  }

  return {
    settle,
    /** Every deadline that has passed (the reminders job). */
    async settleDue(now = new Date()): Promise<number> {
      let ended = 0;
      for (const id of await repos.votes.roundsDue(now.toISOString())) {
        try {
          if (await settle(id, now)) ended++;
        } catch (err) {
          log.warn({ err, tripId: id }, "vote round: couldn't end it");
        }
      }
      return ended;
    },
  };
}

export type VoteRounds = ReturnType<typeof createVoteRounds>;
