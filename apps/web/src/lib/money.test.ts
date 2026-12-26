import { currencyForDevice } from "@gadaboo/rules";
import { describe, expect, it } from "vitest";
import { moneyIn, moneyNote } from "./money";

describe("amounts in the reader's currency", () => {
  it("converts estimates and keeps real prices in Canadian dollars, marked as such", () => {
    const gbp = moneyIn("GBP", { GBP: 1.8 });
    expect(gbp.converted).toBe(true);
    expect(gbp.cad(180)).toBe("£100");
    expect(gbp.roughCad(3900)).toBe("£2,170");
    expect(gbp.real(1234)).toBe("CA$1,234");
    expect(gbp.typed(12.5)).toBe("CA$12.50");
    expect(gbp.real(null)).toBe("price not set");
    expect(moneyIn("USD", { USD: 1.4 }).cad(140)).toBe("US$100");
    expect(moneyNote(gbp)).toContain("Pound sterling (GBP)");
  });

  it("stays in Canadian dollars for CAD, or until there is a rate", () => {
    for (const m of [moneyIn("CAD", { GBP: 1.8 }), moneyIn("GBP", null), moneyIn("GBP", {})]) {
      expect(m).toMatchObject({ currency: "CAD", converted: false });
      expect(m.cad(180)).toBe("$180");
      expect(m.roughCad(3912)).toBe("$3,900");
      expect(m.real(1234)).toBe("$1,234");
      expect(moneyNote(m)).toBeNull();
    }
  });

  it("starts from the browser's language, except American English on a Canadian clock", () => {
    expect(currencyForDevice("en-GB", "Europe/London")).toBe("GBP");
    expect(currencyForDevice("fr-FR", "America/Toronto")).toBe("EUR");
    expect(currencyForDevice("en-US", "America/New_York")).toBe("USD");
    expect(currencyForDevice("en-US", "America/Toronto")).toBe("CAD");
    expect(currencyForDevice("en-US", null)).toBe("USD");
    expect(currencyForDevice("en", "Europe/London")).toBe("CAD");
    expect(currencyForDevice(undefined, undefined)).toBe("CAD");
  });
});
