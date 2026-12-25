import { cpSync } from "node:fs";
import { defineConfig } from "tsup";

/**
 * Bundles the API and the workspace packages it imports into dist/server.js, the data load job into dist/load-bundle.js the daily backup into dist/backup.js the daily reminders into dist/reminders.js and the clean-up after old trip deletes into dist/leftovers.js.
 * npm dependencies stay external and are installed in the Docker image.
 * The .cypher files are copied next to the bundle (see repositories/queries.ts).
 */
export default defineConfig({
  entry: ["src/server.ts", "src/flight-snapshots.ts", "src/load-bundle.ts", "src/backup.ts", "src/reminders.ts", "src/leftovers.ts"],
  format: ["esm"],
  target: "node22",
  platform: "node",
  outDir: "dist",
  clean: true,
  sourcemap: true,
  noExternal: [/^@gadaboo\//],
  onSuccess: async () => {
    cpSync("src/repositories/cypher", "dist/cypher", { recursive: true });
  },
});
