import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { completionOf, suggestedDates } from "./signup-steps";
import { flightPlan, planRoute, SAMPLE, stepProgress, Welcome } from "./welcome";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const toronto = { code: "YYZ", name: "Toronto", lat: 43.71, lon: -79.4 };

describe("the welcome globe's route", () => {
  it("is the sample trip until someone says where they are based", () => {
    expect(planRoute(null)).toBe(SAMPLE);
    expect(flightPlan(null)).toMatchObject({ legs: SAMPLE.length - 1, fromHome: false });
  });

  it("starts and ends at home, going west round the world", () => {
    const stops = planRoute(toronto);
    expect(stops.map((s) => s.code)).toEqual(["YYZ", "MEX", "TYO", "BJS", "SIN", "DXB", "ROM", "LON", "NYC", "YYZ"]);
    // Home is drawn once: the stop it lands back on has no dot or label of its own.
    expect(stops[0]!.label).toBeUndefined();
    expect(stops.at(-1)!.label).toBe(false);
    expect(stops.slice(1).every((s) => s.mode === "flight")).toBe(true);
    const plan = flightPlan(toronto);
    expect(plan).toMatchObject({ legs: 9, fromHome: true });
    expect(plan.totalKm).toBeGreaterThan(35_000);
  });

  it("doesn't fly to a sample city that is home", () => {
    const stops = planRoute({ code: "LHR", name: "London", lat: 51.51, lon: -0.13 });
    expect(stops.map((s) => s.code)).toEqual(["LHR", "NYC", "MEX", "TYO", "BJS", "SIN", "DXB", "ROM", "LHR"]);
  });
});

describe("the welcome page's stops", () => {
  it("asks each question at its own stop, flying forward round the world", () => {
    for (const home of [null, toronto]) {
      const plan = flightPlan(home);
      const at = [0, 1, 2, 3, 4].map((step) => stepProgress(step, plan.legs));
      expect(at[0]).toBe(0);
      expect(at[4]).toBe(1);
      for (let i = 1; i < at.length; i++) expect(at[i]!).toBeGreaterThan(at[i - 1]!);
    }
  });
});

describe("the welcome page", () => {
  const page = () => {
    // jsdom has no 2D canvas, so the globe can't start; its getContext only complains on the console.
    vi.spyOn(console, "error").mockImplementation(() => {});
    return render(
      <Welcome>
        <p>Account card</p>
      </Welcome>,
    );
  };
  const next = () => fireEvent.click(screen.getByRole("button", { name: /^(Next|Last): / }));

  const start = () => fireEvent.click(screen.getByTestId("welcome-start"));

  it("opens on what Gadaboo does and what it costs, with one button and one photo", () => {
    page();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Plan a group trip together.");
    expect(screen.getByTestId("welcome-price").textContent).toMatch(/Free for the whole group/);
    const hero = within(screen.getByRole("region", { name: "Gadaboo" }));
    expect(hero.getAllByRole("button")).toHaveLength(1);
    expect(hero.getAllByRole("img")).toHaveLength(1);
    // The photo's licence asks for its author by name.
    expect(hero.getByRole("link", { name: "Andrey Belenko" })).toBeTruthy();
    expect(screen.queryByTestId("welcome-sign-up")).toBeNull();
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
    next();
    // The dates fill themselves in with a guess.
    expect((screen.getByLabelText("Leaving on") as HTMLInputElement).value).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect((screen.getByLabelText("Home by") as HTMLInputElement).value).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(screen.getByTestId("when-note").textContent).toMatch(/guess/);
    next();
    expect(screen.getByTestId("group-size").textContent).toBe("2");
    next();
    expect(screen.getByTestId("welcome-sign-in").textContent).toBe("Account card");
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByTestId("group-size")).toBeTruthy();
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
  });
});
