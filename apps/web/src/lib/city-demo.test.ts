import { describe, expect, it } from "vitest";
import { dealIdeas, demoStart, draftFromDemo, draftWithCity, planDays, searchDemoCities, type DemoCity, type DemoPick } from "./city-demo";
import { draftIdeas, EMPTY_DRAFT, parseDraft } from "./signup-draft";

const pick = (id: string, extra: Partial<DemoPick> = {}): DemoPick => ({ id, title: id, summary: "", category: "museum", durationMin: 90, bestTime: "any", priceLevel: "free", lat: 0, lon: 0, ...extra });
const city = (code: string, name: string, country: string): DemoCity => ({ code, name, country, iso: code.slice(0, 2), slug: name.toLowerCase(), lat: 1, lon: 1 });
const ids = (ps: DemoPick[]) => ps.map((p) => p.id);

describe("dealing ideas", () => {
  const picks = [...["a", "b", "c", "d", "e", "f"].map((id) => pick(id)), pick("m", { category: "market" }), pick("t1", { category: "hike", dayTrip: true }), pick("t2", { category: "beach", dayTrip: true })];

  it("mixes kinds: two of each at most, and one day trip", () => {
    expect(ids(dealIdeas(picks))).toEqual(["a", "b", "m", "t1"]);
  });

  it("deals every idea at most once before starting over", () => {
    const many = Array.from({ length: 24 }, (_, i) => pick(`p${i}`, { category: `k${i % 8}` }));
    const [one, two] = [dealIdeas(many, 0), dealIdeas(many, 1)];
    expect(one).toHaveLength(10);
    expect(ids(two).some((id) => ids(one).includes(id))).toBe(false);
    expect(dealIdeas([], 3)).toEqual([]);
  });
});

describe("laying liked ideas out by day", () => {
  it("keeps near things together and orders a day by the time each is best", () => {
    const { days, left } = planDays([pick("east-night", { lon: 1, bestTime: "night" }), pick("west", { lon: 0 }), pick("east-morning", { lon: 1.01, bestTime: "morning" }), pick("west-late", { lon: 0.01, bestTime: "evening" })], 2);
    expect(days.map((d) => ids(d.picks))).toEqual([["east-morning", "east-night"], ["west", "west-late"]]);
    expect(left).toEqual([]);
  });

  it("gives a day trip its own day, and keeps a day for the city", () => {
    const { days, left } = planDays([pick("town"), pick("trip1", { dayTrip: true }), pick("trip2", { dayTrip: true })], 2);
    expect(days.map((d) => ids(d.picks))).toEqual([["town"], ["trip1"]]);
    expect(ids(left)).toEqual(["trip2"]);
  });

  it("hands back what doesn't fit, losing nothing", () => {
    const liked = Array.from({ length: 9 }, (_, i) => pick(`p${i}`, { durationMin: 200 }));
    const { days, left } = planDays(liked, 2);
    expect([...days.flatMap((d) => ids(d.picks)), ...ids(left)].sort()).toEqual(ids(liked).sort());
    for (const d of days) expect(d.picks.reduce((n, p) => n + p.durationMin, 0)).toBeLessThanOrEqual(540);
    expect(planDays([], 0).days).toHaveLength(1);
    expect(planDays([], 99).days).toHaveLength(7);
  });
});

describe("finding a city", () => {
  const cities = [city("ROM", "Rome", "Italy"), city("SAO", "São Paulo", "Brazil"), city("ORO", "Oromia", "Ethiopia"), city("FLC", "Florence", "Italy")];
  it("looks past accents, puts names first and takes a country too", () => {
    expect(searchDemoCities(cities, "sao").map((c) => c.code)).toEqual(["SAO"]);
    expect(searchDemoCities(cities, "paulo").map((c) => c.code)).toEqual(["SAO"]);
    expect(searchDemoCities(cities, "italy").map((c) => c.code)).toEqual(["FLC", "ROM"]);
    expect(searchDemoCities(cities, " ")).toEqual([]);
  });
});

describe("going on to plan it", () => {
  const lisbon = city("LIS", "Lisbon", "Portugal");
  it("starts on a Friday at least eight weeks out", () => {
    expect(demoStart("2026-12-25")).toBe("2027-02-19");
    expect(demoStart("2026-12-26")).toBe("2027-02-26");
  });

  it("takes the city, dates and liked ideas, and keeps who is coming", () => {
    const plan = planDays([pick("Tower"), pick("Fado")], 3);
    const draft = draftFromDemo({ ...EMPTY_DRAFT, travellers: 5 }, { city: lisbon, startDate: "2027-02-19", days: 3, plan });
    expect(draft).toMatchObject({ startDate: "2027-02-19", latestReturn: "2027-02-21", travellers: 5, places: [{ kind: "city", city: { code: "LIS" } }] });
    // It survives being kept on the device, and the ideas leave with their city.
    const kept = parseDraft(JSON.stringify({ ...draft, savedAt: 1000 }), 2000)!;
    expect(draftIdeas(kept).map((i) => i.title).sort()).toEqual(["Fado", "Tower"]);
    expect(draftIdeas({ ...kept, places: [] })).toEqual([]);
  });

  it("puts a city page's city first, once", () => {
    const one = draftWithCity(EMPTY_DRAFT, lisbon);
    expect(draftWithCity(draftWithCity(one, city("ROM", "Rome", "Italy")), lisbon).places.map((p) => (p.kind === "city" ? p.city.code : ""))).toEqual(["LIS", "ROM"]);
  });
});
