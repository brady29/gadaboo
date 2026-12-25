/**
 * The features on the Model, with a scripted adapter: what the trip setup planner says while it works and how it
 * words a failure, and what the inbox reader tells a member when reading fails. No network, no database.
 */
import { describe, expect, it } from "vitest";
import { createModel, ModelError, type RoundRequest } from "../src/ai";
import { createScriptedAdapter, type ScriptStep } from "../src/ai/scripted";
import { createModelReader, type ReaderContext } from "../src/services/inbox/reader";
import { WRITING_PROGRESS, createModelPlanner } from "../src/services/setup/model-planner";
import { createRulesPlanner } from "../src/services/setup/rules-planner";
import type { PlannerInput, PlannerTools } from "../src/services/setup/types";

const plannerInput: PlannerInput = {
  tripName: "Peru 2027",
  shape: "tour",
  startDate: "2027-04-27",
  latestReturn: "2027-05-08",
  totalNights: 11,
  travellers: 4,
  homeName: "Toronto",
  home: null,
  answers: { cityCodes: [], countries: ["PE"], notes: "", interests: ["food", "culture"], pace: "balanced", budget: { mode: "flexible", per: "person" }, plan: true },
  mustDos: [],
  style: { stay: 2, food: 2, activities: 2, flight: 1 } as PlannerInput["style"],
  budgetPerPerson: null,
};
const plan = { summary: "Peru.", cities: [{ cityCode: "LIM", nights: 4, why: "Food." }], stays: [], ideas: [], tips: [] };

const planWith = async (steps: ScriptStep[], tools: Partial<PlannerTools> = {}) => {
  const scripted = createScriptedAdapter();
  scripted.script("planner", steps);
  const progress: string[] = [];
  const planner = createModelPlanner(createModel(scripted), { name: "gemini-test" });
  const out = await planner.plan(plannerInput, tools as PlannerTools, (detail) => progress.push(detail), { deadline: Date.now() + 60_000 });
  return { out, progress, requests: scripted.requests("planner") };
};

const lastResults = (req: RoundRequest) => {
  const last = req.transcript.at(-1);
  return last?.role === "tool" ? last.results : [];
};

describe("trip setup planner", () => {
  it("names each lookup, then says it is putting the plan together while it waits on the model", async () => {
    const { out, progress } = await planWith([{ call: { name: "search_places", args: { query: "Lima" } } }, { answer: plan }], {
      searchPlaces: async () => [{ code: "LIM", name: "Lima" }] as never,
    });
    expect(progress).toEqual(["Looking up Lima", WRITING_PROGRESS]);
    expect(out).toMatchObject({ summary: "Peru.", cities: [{ cityCode: "LIM", nights: 4 }] });
  });

  it("links ideas to the Maps places grounding showed, and says so", async () => {
    const { out, progress } = await planWith([
      {
        answer: { ...plan, ideas: [{ cityCode: "LIM", title: "Mercado de Surquillo", tags: [], why: null }, { cityCode: "LIM", title: "Ceviche lunch", tags: [] }] },
        places: [{ title: "Mercado de Surquillo", url: "https://maps.google.com/?cid=1" }],
      },
    ]);
    expect(progress).toEqual(["Linking ideas to Google Maps"]);
    expect(out.ideas.map((i) => i.mapsUrl)).toEqual(["https://maps.google.com/?cid=1", null]);
  });

  it("tells the model when a place isn't one Gadaboo knows", async () => {
    const { requests } = await planWith([{ call: { name: "travel_between", args: { from: "HOME", to: "XXX" } } }, { answer: plan }], { travel: async () => null });
    expect(lastResults(requests[1]!)[0]).toMatchObject({ error: "One of those codes isn't a place Gadaboo knows. Search for it first." });
  });

  it("words each failure as the planner always has, keeping the reason", async () => {
    const failure = (steps: ScriptStep[]) => planWith(steps).catch((e: ModelError) => e);
    expect(await failure([{ finish: "refused" }])).toMatchObject({ reason: "refused", message: "The model declined to plan this trip" });
    expect(await failure([{ text: "{", finish: "cut_off" }])).toMatchObject({ reason: "cut_off", message: "The plan was cut off" });
    expect(await failure([{ text: "Sorry, no." }])).toMatchObject({ reason: "unreadable", message: "The plan wasn't valid JSON" });
    expect(await failure([{ answer: { summary: 3 } }])).toMatchObject({ reason: "unreadable", message: expect.stringMatching(/^The plan didn't match the expected shape: summary/) });
    expect(await failure([{ fail: "unavailable", message: "Vertex AI is unavailable" }])).toMatchObject({ reason: "unavailable", message: "Vertex AI is unavailable" });
  });

  it("is told when the trip is one stop, and only then", async () => {
    const briefFor = async (shape: PlannerInput["shape"]) => {
      const scripted = createScriptedAdapter();
      scripted.script("planner", [{ answer: plan }]);
      const tools = { citiesInCountry: async () => [] } as unknown as PlannerTools;
      await createModelPlanner(createModel(scripted), { name: "gemini-test" }).plan({ ...plannerInput, shape }, tools, () => undefined, { deadline: Date.now() + 60_000 });
      return JSON.stringify(scripted.requests("planner")[0]!.transcript);
    };
    expect(await briefFor("stay")).toContain("one stop: a single city for the whole trip");
    expect(await briefFor("tour")).not.toContain("kindOfTrip");
  });

  it("without a model, chooses one city in a country for one stop and several for a tour", async () => {
    const city = (code: string, name: string, lat: number, lon: number) => ({ code, name, lat, lon, countryIso: "PE", countryName: "Peru" });
    const tools = {
      cityDetails: async () => [],
      citiesInCountry: async () => [city("LIM", "Lima", -12.05, -77.04), city("CUZ", "Cusco", -13.53, -71.97), city("AQP", "Arequipa", -16.41, -71.54)],
    } as unknown as PlannerTools;
    const cities = async (over: Partial<PlannerInput>) =>
      (await createRulesPlanner(() => []).plan({ ...plannerInput, ...over }, tools, () => undefined, { deadline: Date.now() + 60_000 })).cities.map((c) => c.cityCode);
    expect(await cities({ shape: "stay" })).toEqual(["LIM"]);
    expect((await cities({ shape: "tour" })).length).toBeGreaterThan(1);
    // A must-do already says where the one stop is.
    const mustDos = [{ cityCode: "CUZ", cityName: "Cusco", title: "Inti Raymi", from: "2027-05-01", to: "2027-05-01" }];
    expect(await cities({ shape: "stay", mustDos })).toEqual([]);
  });

  it("stops at its deadline", async () => {
    const scripted = createScriptedAdapter();
    scripted.script("planner", [{ delayMs: 1_000, answer: plan }]);
    const error = await createModelPlanner(createModel(scripted), { name: "m" })
      .plan(plannerInput, {} as PlannerTools, () => undefined, { deadline: Date.now() + 30 })
      .catch((e: ModelError) => e);
    expect(error).toMatchObject({ reason: "timeout", message: "The planner took too long" });
  });
});

describe("inbox reader", () => {
  const ctx: ReaderContext = { cities: [], stops: [], travellers: 2, today: "2026-12-05" };
  const message = { from: null, subject: null, text: "Hotel booked", links: [], pdfs: [] };
  const read = (step: ScriptStep) => {
    const scripted = createScriptedAdapter();
    scripted.script("inbox", [step]);
    return createModelReader(createModel(scripted)).read(message, ctx);
  };

  it("checks the answer against the shape it asked for", async () => {
    expect(await read({ answer: { items: [] } })).toEqual({ items: [] });
  });

  it("says so when the model declines, cuts off, answers something else or can't be reached", async () => {
    await expect(read({ finish: "refused" })).rejects.toThrow("Gemini declined to read this message.");
    await expect(read({ text: "{", finish: "cut_off" })).rejects.toThrow("The message was too long to read in one go.");
    await expect(read({ answer: { things: 1 } })).rejects.toThrow("Gemini's answer couldn't be read.");
    await expect(read({ text: "" })).rejects.toThrow("Gemini's answer couldn't be read.");
    await expect(read({ fail: "busy" })).rejects.toThrow("Gemini couldn't be reached. Try again in a while.");
  });
});
