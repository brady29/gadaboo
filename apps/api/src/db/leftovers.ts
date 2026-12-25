import { cypher } from "../repositories/queries";
import type { GraphClient } from "./graph";

/**
 * What deleting a Trip used to leave behind, before cypher/trips/delete.cypher took everything repositories/ownership.ts
 * lists: change sets (whose undo data can hold a booking reference), share links, reports on its guides and the photos
 * found for its ideas. Mail a person had added to it stays theirs, without the trip's id.
 *
 * Counts them, and removes them only with `remove`. Something is only ever left over when the trip, guide or idea it
 * was for isn't in the graph at all. Safe to run again.
 */
const KINDS = {
  changeSets: "leftovers/changesets",
  shares: "leftovers/shares",
  guideReports: "leftovers/guide-reports",
  media: "leftovers/media",
  heldMessages: "leftovers/held-messages",
} as const;

export type Leftovers = Record<keyof typeof KINDS, number>;

export async function sweepLeftovers(db: GraphClient, { remove }: { remove: boolean }): Promise<Leftovers> {
  const count = async (name: string, params: Record<string, unknown> = {}) => {
    const [row] = await db.query<{ n: unknown }>(cypher(name, db.dialect), params);
    return Number(row?.n ?? 0);
  };
  // With no trips at all everything would look left over.
  if (!(await count("leftovers/trips"))) throw new Error("There are no trips in this graph. Check FALKORDB_GRAPH and the database it points at.");
  const found = {} as Leftovers;
  for (const [kind, name] of Object.entries(KINDS)) found[kind as keyof Leftovers] = await count(name, { remove });
  return found;
}
