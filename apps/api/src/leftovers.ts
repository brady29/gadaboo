/**
 * Clears out what trips deleted in the past left behind (see db/leftovers.ts), run once by hand (pnpm db:leftovers) or
 * as a Cloud Run Job beside the API (node dist/leftovers.js). It only counts unless it is told to delete.
 *
 *   --delete   remove what it finds. This can't be undone: take a backup first (docs/operations.md, section 1)
 */
import { createGraphClient, dbConfigFromEnv } from "./db";
import { sweepLeftovers } from "./db/leftovers";

const remove = process.argv.includes("--delete");
const config = dbConfigFromEnv();
const db = await createGraphClient(config);
try {
  const found = await sweepLeftovers(db, { remove });
  console.log(JSON.stringify({ level: 30, msg: remove ? "leftovers removed" : "leftovers found; nothing was changed (--delete removes them)", dialect: db.dialect, ...found }));
} finally {
  await db.close();
}
