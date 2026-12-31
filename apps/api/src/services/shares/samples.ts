import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { seedActivities, seedRoute, type SeedActivity, type SeedRoute } from "../../db/seed";
import type { GraphClient } from "../../db/graph";
import { newToken, nowIso } from "../../ids";
import { cypher } from "../../repositories/queries";
import { DEMO_SHARE_OWNER } from "./demo";

/** seed/sample-trips.json: made-up trips by Gadaboo for the Popular trips gallery. */
export const SAMPLE_TRIPS_FILE = "sample-trips.json";

interface SampleTrip {
  id: string;
  name: string;
  startDate: string;
  travellers: number;
  activities: SeedActivity[];
  route: SeedRoute;
}

/**
 * Gadaboo's own sample trips as listed shared trips, owned by the account nobody signs in as and labelled as samples
 * in the gallery. Every id is fixed and every write is a MERGE, so running it again changes nothing, and a trip whose
 * link was taken down stays down. They aren't marked `sample`: that is the one trip the demo account may open.
 */
export async function seedSampleTrips(db: GraphClient, options: { seedDir: string }): Promise<{ made: string[] }> {
  const file = join(options.seedDir, SAMPLE_TRIPS_FILE);
  if (!existsSync(file)) return { made: [] };
  const { trips } = JSON.parse(readFileSync(file, "utf8")) as { trips: SampleTrip[] };
  const q = (name: string) => cypher(name, db.dialect);
  const made: string[] = [];
  for (const trip of trips) {
    const id = `share-${trip.id}`;
    const [before] = await db.query<{ made: boolean }>(q("shares/sample-made"), { id }, { readOnly: true });
    if (before?.made) continue;
    const now = nowIso();
    await db.query(q("seed/trip"), { id: trip.id, name: trip.name, startDate: trip.startDate, homeCity: null, travellers: trip.travellers, now });
    await db.query(q("seed/sample-member"), { tripId: trip.id, members: [{ id: DEMO_SHARE_OWNER, name: "Gadaboo", role: "owner" }], now });
    await seedActivities(db, trip.id, trip.activities);
    await seedRoute(db, trip.id, { ...trip.route, isCurrent: true }, now);
    await db.query(q("shares/sample"), { id, slug: newToken().slice(0, 10), routeId: trip.route.id, userId: DEMO_SHARE_OWNER, now });
    made.push(trip.id);
  }
  return { made };
}
