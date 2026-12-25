import type { GraphClient } from "../db/graph";
import { cypher } from "./queries";
import { num } from "./util";

/** How many place rating lookups went to Google today, as one (:Usage) counter shared by every instance. */
export function ratingsRepository(db: GraphClient) {
  return {
    /** Counts one more and returns the day's total, this one included. */
    async take(day: string): Promise<number> {
      const key = "google-places";
      const [row] = await db.query<{ calls: unknown }>(cypher("usage/add", db.dialect), { id: `${key}:${day}`, key, day, calls: 1, inputTokens: 0, outputTokens: 0, costMicros: 0 });
      return num(row?.calls);
    },
  };
}
