import { FUNNEL_STEPS, type FunnelStep } from "@gadaboo/contracts";
import type { GraphClient } from "../db/graph";
import { cypher } from "./queries";
import { num } from "./util";

/** (:FunnelCount {id: "<day>|<step>", day, step, count}): a count per UTC day and step, with nothing about who. */
export function funnelRepository(db: GraphClient) {
  const q = (name: string) => cypher(name, db.dialect);
  return {
    async add(day: string, step: FunnelStep): Promise<number> {
      return num((await db.query<{ count: unknown }>(q("funnel/add"), { day, step }))[0]?.count);
    },
    async firstVoteByFriend(userId: string, activityId: string): Promise<boolean> {
      return (await db.query(q("funnel/first-vote"), { userId, activityId })).length > 0;
    },
    async range(from: string, to: string): Promise<{ day: string; step: FunnelStep; count: number }[]> {
      const rows = await db.query<{ day: string; step: string; count: unknown }>(q("funnel/range"), { from, to }, { readOnly: true });
      return rows.flatMap((r) => (FUNNEL_STEPS.includes(r.step as FunnelStep) ? [{ day: String(r.day), step: r.step as FunnelStep, count: num(r.count) }] : []));
    },
  };
}
