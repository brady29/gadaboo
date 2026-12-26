import type * as ReactQuery from "@tanstack/react-query";
import type * as TestingLibrary from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { SignupDraft } from "@/lib/signup-draft";

/*
 * The welcome page's answers become one trip, whichever way it is made (the auto-plan or the questions at /new) and however many
 * tabs hold them. A tab here is its own copy of the app's modules; the tabs share the page's local storage.
 */

/** What the API and the router were asked for, by every tab. `answer` says how the next POST /trips goes. */
const world = vi.hoisted(() => ({
  answer: null as unknown as () => Promise<unknown>,
  post: null as unknown as ReturnType<typeof import("vitest").vi.fn>,
  push: null as unknown as ReturnType<typeof import("vitest").vi.fn>,
}));

vi.mock("@/lib/api", async (real) => ({
  ...(await real<typeof import("@/lib/api")>()),
  api: (path: string, options: { method?: string; body?: unknown } = {}) => {
    if (path !== "/trips" || options.method !== "POST") return Promise.resolve([]);
    world.post(options.body);
    return world.answer();
  },
}));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ me: { id: "u1", name: "Ada" } }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: world.push, replace: world.push }) }));
vi.mock("@/lib/taste-quiz", () => ({ answeredTaste: () => null, useMyTaste: () => ({ data: { asked: false } }) }));

const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
const answers = (): SignupDraft => ({
  home: null,
  places: [{ kind: "country", country: { iso: "JP", name: "Japan", cities: 20 } }],
  startDate: inDays(120),
  latestReturn: inDays(134),
  travellers: 2,
  shape: null,
  style: null,
  finished: false,
  savedAt: Date.now(),
});

const cleanups: (() => void)[] = [];

/** Another tab of the app: its own modules, on the same storage. */
async function openTab() {
  vi.resetModules();
  const rtl: typeof TestingLibrary = await import("@testing-library/react");
  const { QueryClient, QueryClientProvider }: typeof ReactQuery = await import("@tanstack/react-query");
  const { PlanTrip } = await import("./plan-trip");
  const { FirstTripAutoPlan } = await import("./first-trip");
  const client = new QueryClient();
  const show = (ui: ReactNode) => {
    const box = document.body.appendChild(document.createElement("div"));
    const view = rtl.render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>, { container: box });
    cleanups.push(() => {
      view.unmount();
      box.remove();
    });
    return rtl.within(box);
  };
  return {
    rtl,
    /** The questions at /new, which open with whatever answers wait on the device. */
    questions() {
      const ui = show(<PlanTrip />);
      const button = () => ui.getByRole<HTMLButtonElement>("button", { name: /^(Draft our route|Make another trip|Making your trip…)$/ });
      return {
        ui,
        button,
        /** From the first question to the last, whose button makes the trip. */
        toLast() {
          for (let n = 0; n < 4; n++) rtl.fireEvent.click(ui.getByRole("button", { name: /^Next: / }));
        },
        async press() {
          await rtl.act(async () => rtl.fireEvent.click(button()));
        },
      };
    },
    autoPlan(draft: SignupDraft) {
      const onFailed = vi.fn();
      const onTaken = vi.fn();
      const ui = show(<FirstTripAutoPlan draft={draft} onFailed={onFailed} onTaken={onTaken} />);
      return { ui, onFailed, onTaken };
    },
  };
}

/** What the browser does in every other tab when one of them writes to local storage. */
const otherTabsHear = () => window.dispatchEvent(new Event("storage"));

const KEY = "trippr.signup-draft";

// The first tab loads and compiles the whole form, which on a busy machine takes longer than a test may.
beforeAll(async () => void (await openTab()), 30_000);
beforeEach(() => {
  // jsdom has no 2D canvas, so the globe can't start; its getContext only complains on the console.
  vi.spyOn(console, "error").mockImplementation(() => {});
  let n = 0;
  world.answer = async () => ({ id: `trip${++n}`, routeId: "r1" });
  world.post = vi.fn();
  world.push = vi.fn();
  window.localStorage.clear();
});
afterEach(() => {
  while (cleanups.length) cleanups.pop()!();
});

/** The answers are on the device, as the welcome page leaves them. */
const keep = (draft: SignupDraft) => window.localStorage.setItem(KEY, JSON.stringify(draft));
const requestIds = () => world.post.mock.calls.map(([body]) => (body as { requestId: string }).requestId);

describe("the first trip, with the answers open in two tabs", () => {
  it("isn't made again from questions whose answers another tab has used", async () => {
    const draft = answers();
    keep(draft);
    const a = await openTab();
    const form = a.questions();
    form.toLast();
    const b = await openTab();
    b.autoPlan(draft);
    await b.rtl.waitFor(() => expect(world.push).toHaveBeenCalledWith("/trips/trip1/setup"));

    // Tab A hasn't heard yet: the press itself finds out.
    expect(form.button().textContent).toBe("Draft our route");
    await form.press();
    await a.rtl.waitFor(() => expect(form.button().disabled).toBe(false));
    expect(world.post).toHaveBeenCalledTimes(1);
    expect(form.ui.getByRole("link", { name: "Open that trip" }).getAttribute("href")).toBe("/trips/trip1");

    // Told, they can still make a second one from what is there.
    expect(form.button().textContent).toBe("Make another trip");
    await form.press();
    await a.rtl.waitFor(() => expect(world.post).toHaveBeenCalledTimes(2));
    const [first, second] = requestIds();
    expect(second).not.toBe(first);
  });

  it("is mentioned over the other tab's questions as soon as that tab hears", async () => {
    const draft = answers();
    keep(draft);
    const a = await openTab();
    const form = a.questions();
    form.toLast();
    const b = await openTab();
    b.autoPlan(draft);
    await b.rtl.waitFor(() => expect(world.push).toHaveBeenCalled());
    a.rtl.act(() => otherTabsHear());
    expect(form.ui.getByTestId("answers-used").textContent).toContain("another tab");
    expect(form.button().textContent).toBe("Make another trip");
  });

  it("is made from the questions when the auto-plan failed, and only once", async () => {
    const draft = { ...answers(), style: { flight: 1, stay: 3, food: 3, activities: 3 } } as SignupDraft;
    keep(draft);
    const ok = world.answer;
    world.answer = () => Promise.reject(new Error("The API had a bad moment"));
    const a = await openTab();
    const card = a.autoPlan(draft);
    await a.rtl.waitFor(() => expect(card.onFailed).toHaveBeenCalled());
    expect(window.localStorage.getItem(KEY)).not.toBeNull();
    world.answer = ok;
    const form = a.questions();
    form.toLast();
    await form.press();
    await a.rtl.waitFor(() => expect(world.push).toHaveBeenCalledWith("/trips/trip1/setup"));
    expect(world.post).toHaveBeenCalledTimes(2);
    // Exactly the same request, so if the first one reached the API after all, this finds the trip it made.
    expect(world.post.mock.calls[1]).toEqual(world.post.mock.calls[0]);
    expect(requestIds()[0]).toBe(`answers-${draft.savedAt}`);
    expect(window.localStorage.getItem(KEY)).toBeNull();
    // The tab that made it isn't told about its own trip.
    expect(form.ui.queryByTestId("answers-used")).toBeNull();
  });
});

describe("the button that makes the trip", () => {
  const filled = async (draft: SignupDraft | null) => {
    if (draft) keep(draft);
    const tab = await openTab();
    const form = tab.questions();
    if (!draft) {
      tab.rtl.fireEvent.click(form.ui.getByRole("button", { name: /^Next: / }));
      tab.rtl.fireEvent.click(form.ui.getByRole("button", { name: "Japan" }));
      tab.rtl.fireEvent.click(form.ui.getByRole("button", { name: "Back" }));
    }
    form.toLast();
    return { tab, form };
  };

  it.each([
    ["the welcome page's answers", true],
    ["a trip answered afresh", false],
  ])("stays unavailable from the press until the page changes: %s", async (_what, withAnswers) => {
    const { tab, form } = await filled(withAnswers ? answers() : null);
    await form.press();
    await tab.rtl.waitFor(() => expect(world.push).toHaveBeenCalled());
    await tab.rtl.act(async () => void (await new Promise((r) => setTimeout(r, 20))));
    expect(form.button().disabled).toBe(true);
    tab.rtl.fireEvent.submit(form.button().closest("form")!);
    await tab.rtl.act(async () => void (await new Promise((r) => setTimeout(r, 20))));
    expect(world.post).toHaveBeenCalledTimes(1);
  });

  it("sends one trip for two presses in the same instant", async () => {
    const { tab, form } = await filled(null);
    await tab.rtl.act(async () => {
      form.button().click();
      form.button().click();
    });
    await tab.rtl.waitFor(() => expect(world.push).toHaveBeenCalled());
    expect(world.post).toHaveBeenCalledTimes(1);
  });

  it("comes back when the trip isn't made, with the answers kept", async () => {
    const { tab, form } = await filled(answers());
    const ok = world.answer;
    world.answer = () => Promise.reject(new Error("The API had a bad moment"));
    await form.press();
    await tab.rtl.waitFor(() => expect(form.ui.getByRole("alert").textContent).toBe("The API had a bad moment"));
    expect(form.button().disabled).toBe(false);
    expect(window.localStorage.getItem(KEY)).not.toBeNull();
    world.answer = ok;
    await form.press();
    await tab.rtl.waitFor(() => expect(world.push).toHaveBeenCalledWith("/trips/trip1/setup"));
  });

  it("sends a trip answered afresh again as the same request when the answer never came", async () => {
    const { tab, form } = await filled(null);
    const ok = world.answer;
    world.answer = () => Promise.reject(new Error("I can't reach the server"));
    await form.press();
    await tab.rtl.waitFor(() => expect(form.ui.getByRole("alert")).toBeTruthy());
    world.answer = ok;
    await form.press();
    await tab.rtl.waitFor(() => expect(world.push).toHaveBeenCalled());
    expect(world.post).toHaveBeenCalledTimes(2);
    expect(world.post.mock.calls[1]).toEqual(world.post.mock.calls[0]);
    expect(requestIds()[0]).toMatch(/^form-/);
  });

  it("makes two alike trips when two are asked for, one after the other", async () => {
    for (const n of [1, 2]) {
      const { tab, form } = await filled(null);
      await form.press();
      await tab.rtl.waitFor(() => expect(world.push).toHaveBeenCalledTimes(n));
    }
    const [one, two] = world.post.mock.calls.map(([body]) => body as { requestId: string });
    expect({ ...one, requestId: null }).toEqual({ ...two, requestId: null });
    // Two requests, or the API would answer the second with the first one's trip.
    expect(one!.requestId).not.toBe(two!.requestId);
  });
});
