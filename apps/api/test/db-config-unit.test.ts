import { describe, expect, it } from "vitest";
import { loadConfig } from "../src/config";
import { dbConfigFromEnv } from "../src/db";

// The jobs read their database settings here and the API reads them in config.ts. No database is needed.

const NAMES = ["DB_DIALECT", "FALKORDB_URL", "FALKORDB_GRAPH", "NEO4J_URI", "NEO4J_USER", "NEO4J_PASSWORD", "NEO4J_DATABASE", "DB_QUERY_TIMEOUT_MS"] as const;

describe("the jobs' database settings", () => {
  it.each(NAMES)("an empty %s loads as it does for the API", (name) =>
    expect(dbConfigFromEnv({ [name]: "" })[name]).toEqual(loadConfig({ APP_JWT_SECRET: "x".repeat(32), [name]: "" })[name]));

  it("an empty or missing FALKORDB_GRAPH is the default graph, and a named one is kept", () => {
    expect(dbConfigFromEnv({ FALKORDB_GRAPH: "" }).FALKORDB_GRAPH).toBe("trippr");
    expect(dbConfigFromEnv({}).FALKORDB_GRAPH).toBe("trippr");
    expect(dbConfigFromEnv({ FALKORDB_GRAPH: "gadaboo_restored" }).FALKORDB_GRAPH).toBe("gadaboo_restored");
  });
});
