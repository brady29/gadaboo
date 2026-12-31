import { MAX_POLL_OPTIONS, POLL_ANSWERS, type GroupPoll, type InviteIdea, type PollAnswer, type Role } from "@gadaboo/contracts";
import type { When } from "@gadaboo/rules";
import type { GraphClient } from "../db/graph";
import { DEMO_USER_ID } from "../demo";
import { newId, nowIso } from "../ids";
import { parseCover } from "./media";
import { cypher } from "./queries";
import { num, optNum, parseJson } from "./util";

/** An idea as the day draft reads it. `votes` says who voted what: it is for arithmetic on the server and goes no further. */
export interface DraftIdeaRow {
  id: string;
  title: string;
  cityCode: string;
  when: When | null;
  lat: number | null;
  lon: number | null;
  category: string | null;
  openingHours: string | null;
  durationMin: number | null;
  bestTime: string | null;
  indoor: boolean | null;
  score: number;
  tags: string[];
  votes: { userId: string; value: number; strong: boolean }[];
}

export interface VoteRound {
  tripName: string;
  endsAt: string | null;
  plannedAt: string | null;
  startedBy: string | null;
  startedByName: string | null;
  setupAnswers: string | null;
}

export interface PollOptionRow {
  id: string;
  poll: GroupPoll;
  from: string | null;
  to: string | null;
  city: { code: string; name: string; countryName: string } | null;
  answers: { userId: string; answer: PollAnswer }[];
}

type RawIdea = { id: string; title: string; when: unknown; lat: unknown; lon: unknown; category: string | null; openingHours: string | null; durationMin: unknown; bestTime: string | null; indoor: boolean | null; score: unknown };

const ideaRow = (a: RawIdea, cityCode: string, tags: string[], votes: DraftIdeaRow["votes"]): DraftIdeaRow => ({
  id: a.id,
  title: a.title,
  cityCode,
  when: parseJson<When>(a.when),
  lat: optNum(a.lat),
  lon: optNum(a.lon),
  category: a.category ?? null,
  openingHours: a.openingHours ?? null,
  durationMin: optNum(a.durationMin),
  bestTime: a.bestTime ?? null,
  indoor: typeof a.indoor === "boolean" ? a.indoor : null,
  score: num(a.score),
  tags,
  votes,
});

/** Deciding as a group: voting progress and deadlines, what the day draft reads, polls, private limits, invite votes. */
export function votesRepository(db: GraphClient) {
  const q = (name: string) => cypher(name, db.dialect);
  const read = { readOnly: true };
  return {
    async progress(tripId: string): Promise<{ id: string; votes: number; done: boolean }[]> {
      const rows = await db.query<{ id: string; votes: unknown; doneAt: string | null }>(q("votes/progress"), { tripId }, read);
      return rows.filter((r) => r.id !== DEMO_USER_ID).map((r) => ({ id: r.id, votes: num(r.votes), done: r.doneAt != null }));
    },
    async round(tripId: string): Promise<VoteRound | null> {
      const [row] = await db.query<VoteRound>(q("votes/round"), { tripId }, read);
      return row ?? null;
    },
    async startRound(tripId: string, userId: string, endsAt: string) {
      await db.query(q("votes/round-start"), { tripId, userId, endsAt });
    },
    async stopRound(tripId: string) {
      await db.query(q("votes/round-stop"), { tripId });
    },
    /** True for the one caller that ends this deadline. */
    async claimRound(tripId: string, endsAt: string, early: boolean): Promise<boolean> {
      return (await db.query(q("votes/round-claim"), { tripId, endsAt, early, demoId: DEMO_USER_ID })).length > 0;
    },
    /** Remembers that the votes became days just now. */
    async roundPlanned(tripId: string) {
      await db.query(q("votes/round-planned"), { tripId, now: nowIso() });
    },
    async roundsDue(now: string): Promise<string[]> {
      return (await db.query<{ id: string }>(q("votes/rounds-due"), { now }, read)).map((r) => r.id);
    },
    async setDone(tripId: string, userId: string, done: boolean) {
      await db.query(q("votes/done"), { tripId, userId, doneAt: done ? nowIso() : null });
    },
    async veto(tripId: string, userId: string): Promise<{ activityId: string; title: string } | null> {
      const [row] = await db.query<{ activityId: string; title: string }>(q("votes/my-veto"), { tripId, userId }, read);
      return row ?? null;
    },

    async draftVoted(tripId: string, routeId: string): Promise<DraftIdeaRow[]> {
      const rows = await db.query<{ activity: RawIdea; cityCode: string; votes: ({ userId: string | null; value: unknown; strong: boolean | null } | null)[]; tags: string[] }>(
        q("activities/draft-voted"),
        { tripId, routeId },
        read,
      );
      return rows.map((r) =>
        ideaRow(
          r.activity,
          r.cityCode,
          r.tags ?? [],
          (r.votes ?? []).flatMap((v) => (v?.userId && v.userId !== DEMO_USER_ID ? [{ userId: v.userId, value: num(v.value), strong: v.strong === true }] : [])),
        ),
      );
    },
    async draftSpare(tripId: string, routeId: string, cityCode: string, food: boolean): Promise<DraftIdeaRow[]> {
      const rows = await db.query<{ activity: RawIdea }>(q("activities/draft-spare"), { tripId, routeId, cityCode, food }, read);
      return rows.map((r) => ideaRow(r.activity, cityCode, [], []));
    },
    async likedElsewhere(tripId: string, cityCodes: string[]): Promise<{ id: string; title: string; cityName: string; ups: number }[]> {
      const rows = await db.query<{ id: string; title: string; cityName: string; ups: unknown }>(q("activities/liked-elsewhere"), { tripId, cityCodes }, read);
      return rows.map((r) => ({ ...r, ups: num(r.ups) }));
    },

    async budgets(tripId: string): Promise<{ id: string; amount: number | null }[]> {
      const rows = await db.query<{ id: string; amount: unknown }>(q("votes/budgets"), { tripId }, read);
      return rows.filter((r) => r.id !== DEMO_USER_ID).map((r) => ({ id: r.id, amount: optNum(r.amount) }));
    },
    async setBudget(tripId: string, userId: string, amount: number | null) {
      await db.query(q("votes/budget-set"), { tripId, userId, amount });
    },

    async options(tripId: string): Promise<PollOptionRow[]> {
      const rows = await db.query<{ id: string; poll: GroupPoll; dateFrom: string | null; dateTo: string | null; cityCode: string | null; cityName: string | null; countryName: string | null; answers: { userId: string | null; answer: string | null }[] }>(
        q("votes/options"),
        { tripId },
        read,
      );
      return rows.map((r) => ({
        id: r.id,
        poll: r.poll,
        from: r.dateFrom ?? null,
        to: r.dateTo ?? null,
        city: r.cityCode && r.cityName ? { code: r.cityCode, name: r.cityName, countryName: r.countryName ?? "" } : null,
        answers: (r.answers ?? []).flatMap((a) => (a?.userId && POLL_ANSWERS.includes(a.answer as PollAnswer) ? [{ userId: a.userId, answer: a.answer as PollAnswer }] : [])),
      }));
    },
    /** Null when the poll is full or has that option already. */
    async addOption(tripId: string, userId: string, option: { poll: GroupPoll; from?: string; to?: string; cityCode?: string }): Promise<string | null> {
      const [row] = await db.query<{ id: string }>(q("votes/option-create"), {
        tripId,
        userId,
        id: newId("opt"),
        poll: option.poll,
        key: option.cityCode ?? `${option.from}/${option.to}`,
        from: option.from ?? null,
        to: option.to ?? null,
        cityCode: option.cityCode ?? null,
        max: MAX_POLL_OPTIONS,
        now: nowIso(),
      });
      return row?.id ?? null;
    },
    async option(id: string, userId: string) {
      const [row] = await db.query<{ tripId: string; role: Role | null; poll: GroupPoll; dateFrom: string | null; dateTo: string | null; cityCode: string | null }>(q("votes/option-role"), { id, userId }, read);
      return row ?? null;
    },
    async removeOption(id: string) {
      await db.query(q("votes/option-delete"), { id });
    },
    async answer(id: string, userId: string, answer: PollAnswer | null) {
      if (answer) await db.query(q("votes/option-answer"), { id, userId, answer, now: nowIso() });
      else await db.query(q("votes/option-unanswer"), { id, userId });
    },

    /** The member behind a Telegram account, when they linked their own chat and are on this trip. */
    async telegramVoter(tripId: string, telegramId: string): Promise<string | null> {
      const [row] = await db.query<{ id: string }>(q("votes/telegram-voter"), { tripId, telegramId }, read);
      return row?.id ?? null;
    },
    /** The next few ideas to ask a chat about, remembering them so the next ask brings others. */
    async telegramIdeas(tripId: string, chatId: string): Promise<{ id: string; title: string; summary: string | null; cityName: string }[]> {
      const [row] = await db.query<{ asked: string[] | null }>(q("votes/telegram-asked"), { chatId }, read);
      const asked = row?.asked ?? [];
      const next = (skip: string[]) => db.query<{ id: string; title: string; summary: string | null; cityName: string }>(q("votes/telegram-ideas"), { tripId, asked: skip }, read);
      let ideas = await next(asked);
      // Been through them all: start again.
      const again = !ideas.length && asked.length > 0;
      if (again) ideas = await next([]);
      if (ideas.length) await db.query(q("votes/telegram-asked-set"), { chatId, asked: [...(again ? [] : asked), ...ideas.map((i) => i.id)].slice(-400) });
      return ideas;
    },
    async tally(tripId: string, activityId: string): Promise<{ title: string; ups: number; downs: number } | null> {
      const [row] = await db.query<{ title: string; ups: unknown; downs: unknown }>(q("votes/tally"), { tripId, activityId }, read);
      return row ? { title: row.title, ups: num(row.ups), downs: num(row.downs) } : null;
    },

    async inviteIdeas(token: string): Promise<InviteIdea[]> {
      const rows = await db.query<{ id: string; title: string; category: string | null; summary: string | null; cover: unknown; cityName: string }>(q("invites/ideas"), { token }, read);
      return rows.map((r) => ({ id: r.id, title: r.title, cityName: r.cityName, category: r.category ?? null, summary: r.summary ?? null, cover: parseCover(r.cover) }));
    },
    /** The ones of these that are ideas on this trip. */
    async ideasOnTrip(tripId: string, ids: string[]): Promise<Set<string>> {
      const rows = await db.query<{ id: string }>(q("invites/idea-ids"), { tripId, ids }, read);
      return new Set(rows.map((r) => r.id));
    },
  };
}

export type VotesRepository = ReturnType<typeof votesRepository>;
