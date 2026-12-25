import { allEndpoints } from "@gadaboo/contracts";
import { afterAll, beforeAll, expect, it } from "vitest";
import { startHarness, type Harness } from "./harness";

/** The table of endpoints the web and Member actions call (contracts), checked against the routes the app has. */

let h: Harness;

beforeAll(async () => {
  h = await startHarness();
});

afterAll(async () => {
  await h?.close();
});

it("every endpoint in the table is a route", () => {
  // From the table of routes, since hasRoute() also accepts a path whose parameters go by other names.
  const routes = new Set(h.app.routeTable.map((r) => `${r.method} ${r.url}`));
  const named = allEndpoints().map((e) => `${e.method} ${e.path}`);
  expect(named.length).toBeGreaterThan(20);
  expect(named.filter((name) => !routes.has(name))).toEqual([]);
});
