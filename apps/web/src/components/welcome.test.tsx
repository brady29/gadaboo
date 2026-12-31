import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ComponentProps } from "react";
import { HomeContentProvider } from "./public/home-content";
import { completionOf, suggestedDates } from "./signup-steps";
import { EMPTY_DRAFT, loadDraft, saveDraft, type SignupDraft } from "@/lib/signup-draft";
import { flightPlan, placeStops, planRoute, rebase, stepProgress } from "./trip-questions";
import { Welcome } from "./welcome";

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  vi.restoreAllMocks();
});

const lisbon = { code: "LIS", name: "Lisbon", country: "Portugal", iso: "PT", slug: "lisbon", lat: 38.72, lon: -9.14 };
const toronto = { code: "YYZ", name: "Toronto", lat: 43.71, lon: -79.4 };

const stop = (code: string, lat: number, lon: number) => ({ code, name: code, lat, lon });
const kyoto = stop("KYO", 35.01, 135.77);
const hanoi = stop("HAN", 21.03, 105.85);

describe("the welcome globe's route", () => {
  it("has nowhere to fly until places are picked", () => {
    expect(planRoute(null, [])).toEqual([]);
    expect(planRoute(toronto, []).map((s) => s.code)).toEqual(["YYZ"]);
    expect(flightPlan(toronto, [])).toMatchObject({ legs: 0, outbound: 0 });
  });

  it("flies out to one stop and back, the return beside the way out", () => {
    const stops = planRoute(toronto, [kyoto]);
    expect(stops.map((s) => s.code)).toEqual(["YYZ", "KYO", "YYZ"]);
    // Home is drawn once: the stop it lands back on has no label of its own.
    expect(stops.at(-1)).toMatchObject({ label: false, mode: "flight" });
    expect(stops.at(-1)!.bow).toBeGreaterThan(0);
    expect(flightPlan(toronto, [kyoto])).toMatchObject({ legs: 2, outbound: 1, fromHome: true });
  });

  it("flies several places in the order picked, then home", () => {
    const stops = planRoute(toronto, [hanoi, kyoto]);
    expect(stops.map((s) => s.code)).toEqual(["YYZ", "HAN", "KYO", "YYZ"]);
    expect(stops.at(-1)!.bow).toBeUndefined();
  });

  it("draws no return when it doesn't know where home is, and no flight to home itself", () => {
    expect(planRoute(null, [kyoto, hanoi]).map((s) => s.code)).toEqual(["KYO", "HAN"]);
    expect(planRoute(toronto, [stop("YTO", 43.7, -79.4)]).map((s) => s.code)).toEqual(["YYZ"]);
  });

  it("puts a country at its biggest city that isn't on the route already", () => {
    const city = (code: string, name: string, lat: number, lon: number, countryIso: string) => ({ code, name, lat, lon, countryIso, countryName: countryIso, tz: null, rank: 0 });
    const tokyo = city("TYO", "Tokyo", 35.68, 139.69, "JP");
    const cities = [tokyo, city("YTO", "Toronto", 43.71, -79.4, "CA"), city("OSA", "Osaka", 34.69, 135.5, "JP"), city("YVR", "Vancouver", 49.28, -123.12, "CA")];
    const country = (iso: string) => ({ kind: "country" as const, country: { iso, name: iso, cities: 2 } });
    expect(placeStops([country("JP")], cities, toronto)).toMatchObject([{ code: "JP", lat: 35.68 }]);
    expect(placeStops([country("JP"), { kind: "city", city: tokyo }], cities, toronto)).toMatchObject([{ lat: 34.69 }, { code: "TYO" }]);
    expect(placeStops([country("CA")], cities, toronto)).toMatchObject([{ lat: 49.28 }]);
    expect(placeStops([country("JP")], null, toronto)).toEqual([]);
  });
});

describe("the welcome page's steps", () => {
  it("never flies backwards from one question to the next", () => {
    for (const plan of [flightPlan(null, []), flightPlan(toronto, []), flightPlan(toronto, [kyoto]), flightPlan(toronto, [kyoto, hanoi]), flightPlan(null, [kyoto, hanoi])]) {
      const at = [0, 1, 2, 3, 4, 5].map((step) => stepProgress(step, plan));
      expect(at[0]).toBe(0);
      expect(at[5]).toBe(1);
      for (let i = 1; i < at.length; i++) expect(at[i]!).toBeGreaterThanOrEqual(at[i - 1]!);
    }
  });

  it("flies on from the last place when one is added, and from home when the first is swapped", () => {
    const one = flightPlan(toronto, [kyoto]);
    const two = flightPlan(toronto, [kyoto, hanoi]);
    const p = stepProgress(1, one);
    const flown = rebase(p, one, two);
    // One of three legs flown, with the second still to come.
    expect(flown).toBeLessThan(stepProgress(1, two));
    expect(flown).toBeGreaterThan(stepProgress(1, flightPlan(toronto, [])));
    expect(rebase(p, one, flightPlan(toronto, [hanoi]))).toBe(stepProgress(1, flightPlan(toronto, [])));
    expect(rebase(1, one, two)).toBe(1);
  });
});

describe("the welcome page", () => {
  const page = (props: Partial<ComponentProps<typeof Welcome>> = {}) => {
    // jsdom has no 2D canvas, so the globe can't start; its getContext only complains on the console.
    vi.spyOn(console, "error").mockImplementation(() => {});
    return render(
      <HomeContentProvider product={<div role="img" aria-label="Gadaboo showing a sample trip" />} route={<p>A real route</p>} faq={<p>Questions</p>} demo={{ city: lisbon, picks: [] }}>
        <Welcome {...props}>
          <p>Account card</p>
        </Welcome>
      </HomeContentProvider>,
    );
  };
  const next = () => fireEvent.click(screen.getByRole("button", { name: /^(Next|Last): / }));

  const start = () => fireEvent.click(screen.getByTestId("welcome-start"));

  it("opens on what Gadaboo does and what it costs, with one button and the app itself", () => {
    page();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Plan a group trip together");
    expect(screen.getByTestId("welcome-price").textContent).toMatch(/Free for the whole group/);
    const hero = within(screen.getByRole("region", { name: "Gadaboo" }));
    expect(hero.getAllByRole("button")).toHaveLength(1);
    expect(hero.getAllByRole("img")).toHaveLength(1);
    expect(screen.getByText("A real route")).toBeTruthy();
    expect(screen.getByText("Questions")).toBeTruthy();
    expect(screen.queryByTestId("trip-questions")).toBeNull();
  });

  it("starts the questions from either button, and goes back to the pitch", () => {
    page();
    for (const button of screen.getAllByRole("button", { name: "Draft our route" })) {
      fireEvent.click(button);
      expect(screen.getByRole("combobox", { name: "Based out of" })).toBeTruthy();
      expect(document.body.textContent).not.toMatch(/Step \d/);
      fireEvent.click(screen.getByRole("button", { name: "Back" }));
      expect(screen.getByTestId("welcome-start")).toBeTruthy();
    }
  });

  it("asks one thing a stop, filling in a guess, and ends at the account card", () => {
    page();
    start();
    next();
    expect(screen.getByRole("combobox", { name: "Places the group wants to go" })).toBeTruthy();
    expect(screen.queryByRole("combobox", { name: "Based out of" })).toBeNull();
    // Somewhere to go is the one answer it can't do without.
    next();
    expect(screen.getByRole("combobox", { name: "Places the group wants to go" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Japan" }));
    next();
    // The dates fill themselves in with a guess.
    expect((screen.getByLabelText("Leaving on") as HTMLInputElement).value).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect((screen.getByLabelText("Home by") as HTMLInputElement).value).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(screen.getByTestId("when-note").textContent).toMatch(/guess/);
    // Leaving after the guessed return moves the guess along, so it never stands in the way.
    fireEvent.change(screen.getByLabelText("Leaving on"), { target: { value: "2099-05-01" } });
    expect((screen.getByLabelText("Home by") as HTMLInputElement).value).toBe("2099-05-15");
    // Home the same day is a day trip, not a mistake; home before leaving is one.
    fireEvent.change(screen.getByLabelText("Home by"), { target: { value: "2099-05-01" } });
    expect(screen.getByTestId("when-note").textContent).toMatch(/^A day trip/);
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.change(screen.getByLabelText("Home by"), { target: { value: "2099-04-30" } });
    expect(screen.getByRole("alert").textContent).toMatch(/can't be before/);
    fireEvent.change(screen.getByLabelText("Home by"), { target: { value: "2099-05-15" } });
    next();
    expect(screen.getByTestId("group-size").textContent).toBe("2");
    next();
    // Comfort opens in the middle, priced for the place picked.
    expect(screen.getByRole("heading", { name: "How comfortable?" })).toBeTruthy();
    expect(screen.getAllByRole("slider")).toHaveLength(4);
    const daily = screen.getByTestId("comfort-daily").textContent;
    expect(daily).toMatch(/a day each in Japan/);
    fireEvent.change(screen.getByLabelText("Where you sleep"), { target: { value: "5" } });
    expect(screen.getByTestId("comfort-daily").textContent).not.toBe(daily);
    next();
    expect(screen.getByTestId("welcome-sign-in").textContent).toBe("Account card");
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect((screen.getByLabelText("Where you sleep") as HTMLInputElement).value).toBe("5");
  });

  it("starts the trip when the last question is answered, and says so only when it did", async () => {
    const onAnswered = vi.fn(async (_: SignupDraft) => true);
    page({ onAnswered });
    start();
    next();
    fireEvent.click(screen.getByRole("button", { name: "Japan" }));
    for (let i = 0; i < 3; i++) next();
    expect(onAnswered).not.toHaveBeenCalled();
    // Looking at the last question doesn't ask for the trip; its button does.
    expect(loadDraft()).toMatchObject({ style: { stay: 3 }, finished: false });
    next();
    expect(loadDraft()?.finished).toBe(true);
    expect(onAnswered).toHaveBeenCalledOnce();
    expect(onAnswered.mock.calls[0]![0]).toMatchObject({ places: [{ kind: "country", country: { iso: "JP" } }], travellers: 2, style: { stay: 3, food: 3, activities: 3, flight: 1 } });
    expect(await screen.findByText(/drafting your route now/)).toBeTruthy();
    // It couldn't be started this time: the promise is for after the account.
    onAnswered.mockResolvedValueOnce(false);
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    next();
    expect(await screen.findByText(/Create a free account and Gadaboo starts drafting/)).toBeTruthy();
  });

  it("switches between one stop and multi-city", () => {
    page();
    start();
    next();
    const pressed = () => within(screen.getByTestId("signup-shape")).getByRole("button", { pressed: true }).textContent;
    const picked = () => screen.queryAllByRole("button", { name: /^Remove / }).map((b) => b.textContent);
    const pick = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
    expect(pressed()).toBe("Multi-city");
    pick("Japan");
    pick("Italy");
    expect(picked()).toEqual(["Japan", "Italy"]);
    // One stop keeps the first; going straight back brings the rest back.
    pick("One stop");
    expect(pressed()).toBe("One stop");
    expect(picked()).toEqual(["Japan"]);
    pick("Multi-city");
    expect(picked()).toEqual(["Japan", "Italy"]);
    // On one stop, another pick swaps it.
    pick("One stop");
    pick("Greece");
    expect(picked()).toEqual(["Greece"]);
    pick("Multi-city");
    expect(picked()).toEqual(["Greece"]);
  });

  it("takes a sign-in link straight to the account, more than once", () => {
    page();
    for (let i = 0; i < 2; i++) {
      window.history.replaceState(null, "", "/#sign-in");
      fireEvent(window, new HashChangeEvent("hashchange"));
      expect(screen.getByTestId("welcome-sign-in").textContent).toBe("Account card");
      expect(window.location.hash).toBe("");
      fireEvent.click(screen.getByRole("button", { name: "Back" }));
    }
  });
});

describe("the welcome page where guests are welcome", () => {
  const open = (props: Partial<ComponentProps<typeof Welcome>>) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    render(<Welcome {...props}><p>Account card</p></Welcome>);
  };

  it("promises no account, and ends in a trip with the account second", () => {
    open({ guests: true, finish: <button type="button">Start planning</button>, agreement: <p>By starting you agree</p> });
    expect(screen.getByTestId("welcome-price").textContent).toMatch(/no account needed/);
    fireEvent.click(screen.getByTestId("welcome-start"));
    const next = () => fireEvent.click(screen.getByRole("button", { name: /^(Next|Last): / }));
    next();
    fireEvent.click(screen.getByRole("button", { name: "Japan" }));
    for (let i = 0; i < 3; i++) {
      expect(screen.queryByText("By starting you agree")).toBeNull();
      next();
    }
    // The last answer makes the guest, so what that agrees to is beside its button.
    expect(screen.getByRole("button", { name: "Last: your trip" })).toBeTruthy();
    expect(screen.getByText("By starting you agree")).toBeTruthy();
    next();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Ready to go.");
    const start = screen.getByRole("button", { name: "Start planning" });
    expect(start.compareDocumentPosition(screen.getByText("Account card")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("asks for an account where they aren't", () => {
    open({ guests: false, finish: <button type="button">Start planning</button> });
    expect(screen.getByTestId("welcome-price").textContent).toMatch(/then an account/);
    window.history.replaceState(null, "", "/#sign-in");
    fireEvent(window, new HashChangeEvent("hashchange"));
    expect(screen.queryByRole("button", { name: "Start planning" })).toBeNull();
  });

  it("opens on the answers the demo on the page left", () => {
    open({});
    const draft = { ...EMPTY_DRAFT, places: [{ kind: "country" as const, country: { iso: "JP", name: "Japan", cities: 20 } }] };
    saveDraft(draft);
    fireEvent.click(screen.getByTestId("welcome-start"));
    fireEvent.click(screen.getByRole("button", { name: /^Next: / }));
    expect(screen.getByRole("button", { name: "Remove Japan" })).toBeTruthy();
  });

  it("opens the first question for a link to #start", () => {
    open({});
    window.history.replaceState(null, "", "/#start");
    fireEvent(window, new HashChangeEvent("hashchange"));
    expect(screen.getByRole("combobox", { name: "Based out of" })).toBeTruthy();
    expect(window.location.hash).toBe("");
  });

  it("hands a described trip to the reader when there is one", () => {
    const onRead = vi.fn();
    open({ guests: true, onRead });
    fireEvent.change(screen.getByLabelText("Describe your trip"), { target: { value: "A week in Porto" } });
    fireEvent.click(screen.getByRole("button", { name: "Plan this" }));
    expect(onRead).toHaveBeenCalledWith("A week in Porto");
  });
});

describe("autofill", () => {
  it("finishes what is typed with the first answer", () => {
    expect(completionOf("Tor", "Toronto Pearson")).toBe("onto Pearson");
    expect(completionOf("tor", "Toronto Pearson")).toBe("onto Pearson");
    expect(completionOf("Pearson", "Toronto Pearson")).toBe("");
    expect(completionOf("", "Toronto Pearson")).toBe("");
  });

  it("guesses dates that leave on a Saturday about two months out, for two weeks", () => {
    const { startDate, latestReturn } = suggestedDates("2026-12-18");
    expect(new Date(`${startDate}T12:00:00`).getDay()).toBe(6);
    expect(startDate >= "2027-02-16" && startDate <= "2027-02-22").toBe(true);
    expect(Math.round((Date.parse(latestReturn) - Date.parse(startDate)) / 864e5)).toBe(14);
    // From a link that says how long the trip is, it is that long.
    const linked = suggestedDates("2026-12-18", 4);
    expect(Math.round((Date.parse(linked.latestReturn) - Date.parse(linked.startDate)) / 864e5)).toBe(4);
  });
});
