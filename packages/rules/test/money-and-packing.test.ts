import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  adapterCountries,
  approxFromCad,
  currencyForLocale,
  hoursFromHome,
  payLink,
  readPayDetail,
  receiptTotal,
  roughly,
  splitReceipt,
  suggestedPacking,
  timeDifferenceText,
  withoutCardNumbers,
  type CountryFactsFile,
  type PackingInput,
} from "../src";

const sum = (list: { cents: number }[]) => list.reduce((s, x) => s + x.cents, 0);

describe("splitting a receipt by item", () => {
  it("spreads tax and tip in proportion to what each person had", () => {
    const shares = splitReceipt({ lines: [{ cents: 3000, people: ["a"] }, { cents: 1000, people: ["b"] }], tax: 400, tip: 800 });
    expect(shares).toEqual([
      { personId: "a", cents: 3900 },
      { personId: "b", cents: 1300 },
    ]);
  });

  it("shares a dish equally and gives leftover cents out so nothing is lost", () => {
    expect(splitReceipt({ lines: [{ cents: 1000, people: ["a", "b", "c"] }] })).toEqual([
      { personId: "a", cents: 334 },
      { personId: "b", cents: 333 },
      { personId: "c", cents: 333 },
    ]);
  });

  it("always adds up to the total, for any receipt", () => {
    let seed = 7;
    const rand = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    for (let i = 0; i < 2000; i++) {
      const lines = Array.from({ length: 1 + rand(12) }, () => ({ cents: 1 + rand(99_999), people: ["a", "b", "c", "d", "e", "f", "g"].filter(() => rand(2)).concat("h") }));
      const r = { lines, tax: rand(5000), tip: rand(5000), discount: rand(2) };
      const shares = splitReceipt(r);
      expect(sum(shares)).toBe(receiptTotal(r));
      expect(shares.every((s) => Number.isInteger(s.cents) && s.cents >= 0)).toBe(true);
    }
  });

  it("says what is missing", () => {
    expect(() => splitReceipt({ lines: [] })).toThrow("Add at least one item");
    expect(() => splitReceipt({ lines: [{ cents: 5, people: [] }] })).toThrow("Choose who had each item");
    expect(() => splitReceipt({ lines: [{ cents: 5, people: ["a"] }], discount: 9 })).toThrow("more than the bill");
  });

  it("takes card and account numbers out of a statement line and leaves the shop", () => {
    expect(withoutCardNumbers("7-ELEVEN 2231 TOKYO")).toBe("7-ELEVEN 2231 TOKYO");
    expect(withoutCardNumbers("PAYMENT 4111 1111 1111 1111 THANK YOU")).toBe("PAYMENT THANK YOU");
    expect(withoutCardNumbers("Cafe Luna ****1234")).toBe("Cafe Luna");
    expect(withoutCardNumbers("Uber card ending in 9876")).toBe("Uber");
    expect(withoutCardNumbers("Transfer acct 00123")).toBe("Transfer");
    expect(withoutCardNumbers("Transfer to 123456")).toBe("Transfer");
    expect(withoutCardNumbers("Cafe Luna VISA 4242")).toBe("Cafe Luna");
    expect(withoutCardNumbers("Cafe Luna x4242")).toBe("Cafe Luna");
    for (const joined of ["4242.4242.4242.4242", "4242/4242/4242/4242", "4242\u20114242\u20114242\u20114242"]) expect(withoutCardNumbers(`Paid ${joined}`)).toBe("Paid");
  });
});

describe("payment details", () => {
  it("keeps a tag from a tag or a link, and builds the link itself", () => {
    expect(readPayDetail("paypal", "https://www.paypal.com/paypalme/maya.r").value).toBe("maya.r");
    expect(readPayDetail("paypal", "paypal.me/MayaR").value).toBe("MayaR");
    expect(readPayDetail("wise", "@mayar12").value).toBe("mayar12");
    expect(readPayDetail("revolut", "https://revolut.me/mayar").value).toBe("mayar");
    expect(readPayDetail("interac", " Maya@Example.com ").value).toBe("maya@example.com");
    expect(payLink({ kind: "wise", value: "mayar12" })).toBe("https://wise.com/pay/me/mayar12");
    expect(payLink({ kind: "interac", value: "maya@example.com" })).toBeNull();
  });

  it("refuses links to anywhere else", () => {
    for (const bad of ["https://paypal.me.evil.example/maya", "https://evil.example/paypal.me/maya", "http://paypal.me/maya", "https://paypal.me@evil.example/maya", "javascript:alert(1)", "https://www.paypal.com/signin", "https://paypal.me/maya/../../x/y"])
      expect(readPayDetail("paypal", bad).value, bad).toBeNull();
    expect(readPayDetail("wise", "https://wise.com/login").value).toBeNull();
  });

  it("refuses bank account, card and phone numbers", () => {
    for (const bad of ["4111111111111111", "4111-1111-1111-1111", "6135550199", "GB29NWBK60161331926819", "maya12345678"]) expect(readPayDetail("revolut", bad).problem, bad).toMatch(/Don't put bank/);
    expect(readPayDetail("interac", "4111111111111111").value).toBeNull();
  });
});

describe("money in the viewer's currency", () => {
  it("picks a currency from the locale and falls back to CAD", () => {
    expect(["en-CA", "en-GB", "de-DE", "zh-Hant-TW", "en", "", null, "en-ZZ"].map(currencyForLocale)).toEqual(["CAD", "GBP", "EUR", "TWD", "CAD", "CAD", "CAD", "CAD"]);
  });
  it("marks conversions approximate and leaves CAD alone", () => {
    expect(approxFromCad(2000, "GBP", { GBP: 1.75 })).toBe("≈ £1,140");
    expect(approxFromCad(2000, "CAD", { CAD: 1 })).toBeNull();
    expect(approxFromCad(2000, "GBP", null)).toBeNull();
    expect([45.4, 1234, 45678, -1234].map(roughly)).toEqual([45, 1230, 45700, -1230]);
  });
});

const base: PackingInput = { nights: 3, climates: [], countries: [], homePlugs: ["A", "B"], plans: [], hasFlights: false, abroad: false };
const labels = (over: Partial<PackingInput>) => suggestedPacking({ ...base, ...over }).map((s) => s.label);

describe("packing suggestions", () => {
  it("counts clothes by the nights, up to a week with washing", () => {
    expect(suggestedPacking(base).find((s) => s.label === "Tops")?.quantity).toBe(4);
    expect(suggestedPacking({ ...base, nights: 20 }).find((s) => s.label === "Tops")?.quantity).toBe(7);
    expect(labels({ nights: 20 })).toContain("Laundry soap");
  });
  it("suggests an adapter only where the sockets differ", () => {
    const japan = { name: "Japan", plugs: ["A", "B"] };
    const uk = { name: "United Kingdom", plugs: ["G"] };
    expect(labels({ countries: [japan] })).not.toContain("Plug adapter");
    expect(adapterCountries({ countries: [japan, uk, { name: "Hong Kong", plugs: [] }], homePlugs: ["A", "B"] })).toEqual([uk]);
    expect(adapterCountries({ countries: [{ name: "France", plugs: ["E"] }], homePlugs: ["C", "F"] })).toEqual([]);
    expect(labels({ countries: [uk], homePlugs: [] })).not.toContain("Plug adapter");
  });
  it("follows the weather and the plans", () => {
    expect(labels({ climates: [{ highC: 31, lowC: 24, wet: true }] })).toEqual(expect.arrayContaining(["Sunscreen", "Rain jacket or umbrella"]));
    expect(labels({ climates: [{ highC: 3, lowC: -4, wet: false }] })).toEqual(expect.arrayContaining(["Warm layer", "Winter coat, hat and gloves"]));
    expect(labels({ plans: ["Snorkelling at Hanauma Bay"] })).toContain("Swimsuit");
    expect(labels({ plans: ["Hike up Lion Rock"] })).toContain("Walking shoes");
    expect(labels({})).not.toContain("Swimsuit");
  });
});

describe("good to know", () => {
  const facts = JSON.parse(readFileSync(new URL("../../../seed/country-facts.json", import.meta.url), "utf8")) as CountryFactsFile;
  it("names a source and licence for everything it holds, and leaves gaps blank", () => {
    expect(facts.sources.every((s) => s.licence && s.url.startsWith("https://"))).toBe(true);
    expect(facts.countries.JP).toMatchObject({ currency: "JPY", drives: "left", plugs: ["A", "B"], volts: 100, emergency: ["110", "119"] });
    expect(facts.countries.CZ!.emergency).toEqual([]);
  });
  it("works out the time difference on the day, summer time included", () => {
    expect(hoursFromHome("America/Toronto", "Asia/Tokyo", "2027-05-10")).toBe(13 * 60);
    expect(hoursFromHome("America/Toronto", "Asia/Tokyo", "2027-01-10")).toBe(14 * 60);
    expect(hoursFromHome("America/Toronto", "Nowhere/Here", "2027-01-10")).toBeNull();
    expect([0, 60, -330].map(timeDifferenceText)).toEqual(["Same time as home", "1 hour ahead of home", "5 hours 30 minutes behind home"]);
  });
});
