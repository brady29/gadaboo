import { PACES, type LeftOut, type StopDraft, type TripPace } from "@gadaboo/rules";
import { z } from "zod";
import type { RouteView } from "./dto";
import type { Cover } from "./media";
import { isoDate } from "./schemas";

/**
 * Deciding as a group: must dos and vetoes, who has finished voting, a voting deadline, the day draft made from the
 * votes, and polls on dates and places. How anyone voted is never shared; only counts are.
 */

/** Must dos one member can have in each city, and vetoes on the whole trip. */
export const MUST_DOS_PER_CITY = 3;
export const VETOES_PER_TRIP = 1;

export const voteDoneBody = z.object({ done: z.boolean() });
export type VoteDoneBody = z.input<typeof voteDoneBody>;
/** Starts a voting deadline. When it passes, or everyone is done, the current route's days are drafted. */
export const voteRoundBody = z.object({ hours: z.number().int().min(1).max(168).default(24) });
export type VoteRoundBody = z.input<typeof voteRoundBody>;
/** One member, or everyone who hasn't finished. */
export const voteRemindBody = z.object({ memberId: z.string().min(1).max(100).nullish() });
export type VoteRemindBody = z.input<typeof voteRemindBody>;

export interface VotesView {
  tripId: string;
  /** started: they have voted on something. Not how much: a count that moves with an idea's would say who voted what. */
  members: { id: string; name: string; started: boolean; done: boolean }[];
  round: { endsAt: string; startedBy: string | null } | null;
  /** When a deadline last turned the votes into days. */
  plannedAt: string | null;
  mine: { votes: number; done: boolean; veto: { activityId: string; title: string } | null };
  canEdit: boolean;
}

const csv = z
  .string()
  .max(4000)
  .optional()
  .transform((s) => (s ? s.split(",").filter(Boolean).slice(0, 40) : []));
const flag = z.union([z.boolean(), z.enum(["true", "false"]).transform((v) => v === "true")]);
const pace = z.enum(PACES as unknown as [TripPace, ...TripPace[]]);

export const dayDraftQuery = z.object({ pace: pace.optional(), fill: flag.optional(), yes: csv, no: csv });
export type DayDraftQuery = z.input<typeof dayDraftQuery>;
const ids = z.array(z.string().min(1).max(200)).max(40).default([]);
export const dayDraftBody = z.object({ version: z.number().int().min(0), pace: pace.optional(), fill: z.boolean().optional(), yes: ids, no: ids });
export type DayDraftBody = z.input<typeof dayDraftBody>;

export interface DayDraftView {
  routeId: string;
  version: number;
  pace: TripPace;
  stops: StopDraft[];
  /** Liked ideas in cities this route doesn't stop in. */
  elsewhere: (LeftOut & { cityName: string })[];
  /** Members none of whose favourites are in it: whether you are one, and how many others (names would give votes away). */
  unlucky: { you: boolean; others: number };
  /** Whether the route already holds drafted plans that can be cleared. */
  drafted: boolean;
}
export interface DayDraftResult {
  draft: DayDraftView;
  view: RouteView;
}

export interface RainSwapView {
  stopId: string;
  stopDay: number;
  date: string;
  outId: string;
  outTitle: string;
  inId: string;
  inTitle: string;
  startTime: string | null;
  durationMin: number;
}

// --- polls ----------------------------------------------------------------------------------------

export const GROUP_POLLS = ["dates", "place"] as const;
export type GroupPoll = (typeof GROUP_POLLS)[number];
export const POLL_ANSWERS = ["yes", "maybe", "no"] as const;
export type PollAnswer = (typeof POLL_ANSWERS)[number];
export const MAX_POLL_OPTIONS = 12;

export const pollOptionBody = z.discriminatedUnion("poll", [
  z.object({ poll: z.literal("dates"), from: isoDate, to: isoDate }),
  z.object({ poll: z.literal("place"), cityCode: z.string().min(2).max(12) }),
]);
export type PollOptionBody = z.input<typeof pollOptionBody>;
export const pollAnswerBody = z.object({ answer: z.enum(POLL_ANSWERS).nullable() });
export type PollAnswerBody = z.input<typeof pollAnswerBody>;

export interface PollOptionView {
  id: string;
  poll: GroupPoll;
  from: string | null;
  to: string | null;
  city: { code: string; name: string; countryName: string } | null;
  yes: number;
  maybe: number;
  no: number;
  mine: PollAnswer | null;
  /** Dates only: who can't come, and who hasn't said, so the group can talk to them. Place votes are counts alone. */
  cant: string[];
  waiting: string[];
  /** The most yes votes and fewest no votes; none while nobody has answered. */
  best: boolean;
}
export interface PollsView {
  tripId: string;
  people: number;
  options: PollOptionView[];
  canEdit: boolean;
  isOwner: boolean;
}

// --- each person's limit ---------------------------------------------------------------------------

export const budgetLimitBody = z.object({ amountCad: z.number().int().min(50).max(1_000_000).nullable() });
export type BudgetLimitBody = z.input<typeof budgetLimitBody>;
export interface BudgetLimitView {
  /** The caller's own; nobody else ever gets it. */
  mine: number | null;
  answered: number;
  people: number;
  /** The most that works for everyone who answered, rounded down; null until enough people have. */
  groupLimitCad: number | null;
  /** How many answers it takes before the group's number shows. */
  needed: number;
}

// --- votes from the invite page ---------------------------------------------------------------------

export interface InviteIdea {
  id: string;
  title: string;
  cityName: string;
  category: string | null;
  summary: string | null;
  cover: Cover | null;
}
export const acceptInviteBody = z.object({
  votes: z
    .array(z.object({ activityId: z.string().min(1).max(200), value: z.union([z.literal(1), z.literal(-1)]) }))
    .max(40)
    .default([]),
});
export type AcceptInviteBody = z.input<typeof acceptInviteBody>;
