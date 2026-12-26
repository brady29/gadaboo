import { SHARE_SLUG } from "@gadaboo/contracts";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { idFrom, newId, newToken } from "../src/ids";
import { newShareSlug } from "../src/routes/shares";

/**
 * The ids, tokens and slugs in the web's addresses are made of characters that encoding leaves as they are. Next hands
 * the web its route params encoded, and `pathOf` encodes every param, so any other character would be encoded twice.
 */

const SAFE = /^[A-Za-z0-9_-]+$/;
const many = (make: () => string) => Array.from({ length: 500 }, make);

describe("what the web's addresses hold is URL-safe", () => {
  it("a new Trip, Route or guide id", () => {
    for (const prefix of ["trip", "rt", "gd"]) for (const id of many(() => newId(prefix))) expect(id).toMatch(SAFE);
  });

  it("an id worked out from what it is for, whatever that says", () => {
    let n = 0;
    for (const id of many(() => idFrom("trip", "dev_ana", `request/${n++} é?`))) expect(id).toMatch(SAFE);
  });

  it("a new invite token", () => {
    for (const token of many(newToken)) expect(token).toMatch(SAFE);
  });

  it("a new share slug", () => {
    for (const slug of many(newShareSlug)) expect(slug).toMatch(SHARE_SLUG);
    expect("a/b?c%d é").not.toMatch(SHARE_SLUG);
  });

  it("the seeded Trips and Routes", () => {
    const dir = resolve(import.meta.dirname, "../../../seed");
    const read = (name: string) => JSON.parse(readFileSync(resolve(dir, name), "utf8"));
    const demo = read("demo-trip.json") as { id: string; routes: { id: string }[] };
    const routes = readdirSync(dir).filter((name) => name.endsWith("-route.json"));
    const ids = [read("trip.json").id, demo.id, ...demo.routes.map((r) => r.id), ...routes.map((name) => read(name).id)] as string[];
    expect(routes.length).toBeGreaterThan(0);
    for (const id of ids) expect(id).toMatch(SAFE);
  });
});
