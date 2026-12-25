// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { draftFromWords, placesIn, saveDescription, takeDescription, travellersIn } from "./describe-trip";
import { readBook } from "./home-airports";
import { EMPTY_DRAFT } from "./signup-draft";

const book = readBook(JSON.parse(readFileSync("public/data/home-airports.json", "utf8")));
const names = (text: string) => placesIn(book, text).map((p) => (p.kind === "city" ? p.city.name : p.country.name));

describe("reading a described trip in the browser", () => {
  it("finds cities and countries in the order they come up", () => {
    expect(names("Ten days in Portugal for 6 friends: lisbon, Porto and a beach")).toEqual(["Portugal", "Lisbon", "Porto"]);
    expect(names("New York then Mexico City")).toEqual(["New York City", "Mexico City"]);
    expect(names("somewhere warm")).toEqual([]);
  });

  it("takes an everyday word for a place only when it has a capital", () => {
    expect(names("a nice trip where we split the costs")).toEqual([]);
    expect(names("Nice and Rome")).toEqual(["Nice", "Rome"]);
  });

  it("finds the group size", () => {
    expect(travellersIn("for 6 friends")).toBe(6);
    expect(travellersIn("eight of us")).toBe(8);
    expect(travellersIn("60 people")).toBeNull();
    expect(travellersIn("10 days")).toBeNull();
  });

  it("keeps earlier answers the words don't mention", () => {
    const was = { ...EMPTY_DRAFT, startDate: "2027-05-01", travellers: 3 };
    expect(draftFromWords(was, book, "Rome")).toMatchObject({ startDate: "2027-05-01", travellers: 3, places: [{ kind: "city" }] });
  });

  it("hands the words to /start once", () => {
    saveDescription(" A week in Porto ");
    expect(takeDescription()).toBe("A week in Porto");
    expect(takeDescription()).toBeNull();
  });
});
