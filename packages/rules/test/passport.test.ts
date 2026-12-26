import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { computeSchedule, datasetRule, passportTable, ruleForPassports, runChecks, visaSummaries, type PassportFile, type RuleStop, type VisaRule } from "../src";

const file = JSON.parse(readFileSync(new URL("../../../seed/passports.json", import.meta.url), "utf8")) as PassportFile;
const table = passportTable(file);
const small = passportTable({ name: "t", licence: "MIT", url: "https://example.com", updatedOn: "2025-01-12", destinations: "FR,IT,JP,US,ZZ", passports: { US: "90,90,90,-,n", IN: "v,v,e,v,", FR: "-,f,90,t,f" } });
const canadian: VisaRule = { visaFreeDays: 90, kind: "visa-free", passport: "CA", sourceUrl: "https://travel.gc.ca/x", checkedOn: "2026-12-05" };
const stop = (id: string, iso: string, nights: number, visaRule: VisaRule | null): RuleStop => ({ id, nights, cityName: id, countryIso: iso, countryName: iso, visaRule });

describe("entry rules for other passports", () => {
  it("reads the stored dataset: 199 passports, each with a row for every destination", () => {
    expect(table.passports).toHaveLength(199);
    expect(table.updatedOn).toBe("2025-01-12");
    expect(table.code("US", "US")).toBe("-");
    expect(table.code("US", "JP")).toBe("90");
    expect(table.code("XX", "JP")).toBeNull();
    expect(table.code("US", "XX")).toBeNull();
  });

  it("marks every rule as coming from the dataset, with its date and somewhere official to check", () => {
    expect(datasetRule(small, "US", "JP")).toEqual({ visaFreeDays: 90, kind: "visa-free", passport: "US", source: "dataset", sourceUrl: "https://travel.state.gov/", checkedOn: "2025-01-12" });
    expect(datasetRule(small, "IN", "JP")).toMatchObject({ kind: "e-visa", daysUnknown: true, passport: "IN", sourceUrl: "https://www.iata.org/en/travel-centre/" });
    expect(datasetRule(small, "IN", "ZZ")).toBeNull();
  });

  it("keeps the Canadian rule untouched for someone who has set no passport", () => {
    expect(ruleForPassports(canadian, "JP", [], small)).toBe(canadian);
    expect(ruleForPassports(null, "JP", [], small)).toBeNull();
  });

  it("never gives a Canadian rule to another passport, even when the dataset has nothing", () => {
    expect(ruleForPassports(canadian, "JP", ["IN"], small)).toMatchObject({ passport: "IN", kind: "e-visa" });
    expect(ruleForPassports(canadian, "PR", ["IN"], small)).toBeNull();
    expect(ruleForPassports(canadian, "JP", ["CA"], small)).toBe(canadian);
  });

  it("uses whichever of two passports is easier, and says which", () => {
    expect(ruleForPassports(canadian, "FR", ["IN", "US"], small)?.passport).toBe("US");
    expect(ruleForPassports(canadian, "JP", ["US", "CA"], small)).toBe(canadian);
  });

  it("counts Schengen days together for visitors, and not at all for its own citizens", () => {
    const us = visaSummaries(computeSchedule("2027-05-01", [stop("Paris", "FR", 50, datasetRule(small, "US", "FR")), stop("Rome", "IT", 50, datasetRule(small, "US", "IT"))]));
    expect(us).toHaveLength(1);
    expect(us[0]).toMatchObject({ countryName: "Schengen area", limitDays: 90, windowDays: 180, source: "dataset" });
    expect(us[0]!.entries[0]!.overLimit).toBe(true);
    const fr = runChecks("2027-05-01", [stop("Paris", "FR", 200, datasetRule(small, "FR", "FR")), stop("Rome", "IT", 200, datasetRule(small, "FR", "IT"))]);
    expect(fr.visa.map((v) => v.daysUnknown)).toEqual([true, true]);
    expect(fr.checks.filter((c) => c.kind.startsWith("visa"))).toEqual([]);
  });

  it("warns when the dataset says a passport isn't admitted", () => {
    const r = runChecks("2027-05-01", [stop("Z", "ZZ", 3, datasetRule(small, "US", "ZZ"))]);
    expect(r.checks.find((c) => c.kind === "visa-policy")).toMatchObject({ level: "warn", title: "ZZ may not admit your passport" });
  });
});
