/**
 * Only `services/route-edits` writes a Route, and only the booking settler records a write with no role check
 * (ADR 0006). Reads the source. No database.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = resolve(import.meta.dirname, "../src");
const MODULE = "services/route-edits/";

const files = readdirSync(SRC, { recursive: true, encoding: "utf8" })
  .map((path) => path.replaceAll("\\", "/"))
  .filter((path) => path.endsWith(".ts"))
  .sort();
const filesMatching = (pattern: RegExp, among: string[]) => among.filter((path) => pattern.test(readFileSync(join(SRC, path), "utf8")));

/**
 * Every call that changes a Route, also one split across lines. `create`, `duplicate` and `delete` make and remove
 * whole Routes, so they aren't here. Nor are `writeDraft` and `clearDraft`: the day draft (services/day-draft) writes
 * many plans at once with the Route held, which its own endpoints check the role for.
 */
const WRITES = /\.\s*routes\s*\.\s*(patch|addStop|reorder|setNights|patchStop|deleteStop|addLeg|addHomeLeg|patchLeg|setLegHub|reseqLegs|deleteLeg|setStay|demoteOtherStays|deleteStay|plan|unplan)\s*\(/;

describe("who writes a Route", () => {
  it("only the route-edits module writes a Route", () => {
    expect(filesMatching(WRITES, files.filter((path) => !path.startsWith(MODULE) && !path.startsWith("repositories/")))).toEqual([]);
    // The pattern does find the calls where they are made.
    expect(filesMatching(WRITES, files.filter((path) => path.startsWith(MODULE)))).toEqual(["legs", "plans", "stays", "stops"].map((name) => `${MODULE}${name}.ts`));
  });

  it("only the booking settler records a write with no role check", () => {
    expect(filesMatching(/routeEdits\s*\.\s*record\s*\(/, files)).toEqual(["services/booking/service.ts"]);
  });
});
