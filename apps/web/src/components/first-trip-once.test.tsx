import type * as ReactQuery from "@tanstack/react-query";
import type * as TestingLibrary from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { SignupDraft } from "@/lib/signup-draft";

/*
 * The welcome page's answers become one trip, whichever way it is made (the auto-plan or the form) and however many
 * tabs hold them. A tab here is its own copy of the app's modules; the tabs share the page's local storage.
 */

/** What the API and the router were asked for, by every tab. `answer` says how the next POST /trips goes. */
const world = vi.hoisted(() => ({
  answer: null as unknown as () => Promise<unknown>,
  post: null as unknown as ReturnType<typeof import("vitest").vi.fn>,
  push: null as unknown as ReturnType<typeof import("vitest").vi.fn>,
  guest: false,
}));

vi.mock("@/lib/api", async (real) => ({
  ...(await real<typeof import("@/lib/api")>()),
  api: (path: string, options: { method?: string; body?: unknown } = {}) => {
    if (path !== "/trips" || options.method !== "POST") return Promise.resolve([]);
    world.post(options.body);
    return world.answer();
  },
}));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ me: { id: "u1", name: "Ada", guest: world.guest }, isGuest: world.guest }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: world.push, replace: world.push }) }));
vi.mock("@/lib/taste-quiz", () => ({ answeredTaste: () => null, useMyTaste: () => ({ data: { asked: false } }) }));
vi.mock("./taste-quiz", () => ({ TasteQuizDialog: () => <p>The taste quiz</p> }));

const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
const answers = (): SignupDraft => ({
  home: null,
  places: [{ kind: "country", country: { iso: "JP", name: "Japan", cities: 20 } }],
  startDate: inDays(120),
  latestReturn: inDays(134),
  travellers: 2,
  shape: null,
  savedAt: Date.now(),
});

const cleanups: (() => void)[] = [];

/** Another tab of the app: its own modules, on the same storage. */
async function openTab() {
  vi.resetModules();
  const rtl: typeof TestingLibrary = await import("@testing-library/react");
  const { QueryClient, QueryClientProvider }: typeof ReactQuery = await import("@tanstack/react-query");
  const { NewTripWizard } = await import("./new-trip");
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
    form(draft: SignupDraft | null) {
      const ui = show(<NewTripWizard startOpen draft={draft} launcher={false} />);
      const createButton = () => ui.getByRole<HTMLButtonElement>("button", { name: /^(Create|Creating)/ });
      return {
        ui,
        createButton,
        async toReview() {
          rtl.fireEvent.click(ui.getByRole("button", { name: "Next: Where" }));
          rtl.fireEvent.click(ui.getByRole("button", { name: "Skip to review" }));
        },
        async press() {
          await rtl.act(async () => rtl.fireEvent.click(createButton()));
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
  let n = 0;
  world.answer = async () => ({ id: `trip${++n}`, routeId: "r1" });
  world.post = vi.fn();
  world.push = vi.fn();
  world.guest = false;
  window.localStorage.clear();
});
afterEach(() => {
  while (cleanups.length) cleanups.pop()!();
});

describe("the first trip, with the answers open in two tabs", () => {
  it("isn't made again from a filled-in form whose answers another tab has used", async () => {
    const draft = answers();
    window.localStorage.setItem(KEY, JSON.stringify(draft));
    const a = await openTab();
    const form = a.form(draft);
    await form.toReview();
    const b = await openTab();
    b.autoPlan(draft);
    await b.rtl.waitFor(() => expect(world.push).toHaveBeenCalledWith("/trips/trip1/setup"));

    // Tab A hasn't heard yet: the press itself finds out.
    expect(form.createButton().textContent).toBe("Create trip and set it up");
    await form.press();
    await a.rtl.waitFor(() => expect(form.createButton().disabled).toBe(false));
    expect(world.post).toHaveBeenCalledTimes(1);
    expect(form.ui.getByRole("link", { name: "Open that trip" }).getAttribute("href")).toBe("/trips/trip1");

    // Told, they can still make a second one, and what they filled in is still there.
    expect(form.ui.getByTestId("quiz-review").textContent).toContain("Japan trip");
    await form.press();
    await a.rtl.waitFor(() => expect(world.post).toHaveBeenCalledTimes(2));
    const [first, second] = world.post.mock.calls.map(([body]) => (body as { requestId: string }).requestId);
    expect(second).not.toBe(first);
  });

  it("is mentioned in the other tab's form as soon as that tab hears, keeping what was typed there", async () => {
    const draft = answers();
    window.localStorage.setItem(KEY, JSON.stringify(draft));
    const a = await openTab();
    const form = a.form(draft);
    a.rtl.fireEvent.change(form.ui.getByLabelText("Trip name"), { target: { value: "Ski week" } });
    const b = await openTab();
    b.autoPlan(draft);
    await b.rtl.waitFor(() => expect(world.push).toHaveBeenCalled());
    a.rtl.act(() => otherTabsHear());
    expect(form.ui.getByTestId("answers-used").textContent).toContain("another tab");
    expect(form.ui.getByLabelText<HTMLInputElement>("Trip name").value).toBe("Ski week");
    await form.toReview();
    expect(form.createButton().textContent).toBe("Create another trip");
  });

  it("is made by the form when the auto-plan failed, and only once", async () => {
    const draft = answers();
    window.localStorage.setItem(KEY, JSON.stringify(draft));
    const ok = world.answer;
    world.answer = () => Promise.reject(new Error("The API had a bad moment"));
    const a = await openTab();
    const card = a.autoPlan(draft);
    await a.rtl.waitFor(() => expect(card.onFailed).toHaveBeenCalled());
    expect(window.localStorage.getItem(KEY)).not.toBeNull();
    world.answer = ok;
    const form = a.form(card.onFailed.mock.calls[0]![0] as SignupDraft);
    await form.toReview();
    await form.press();
    await a.rtl.waitFor(() => expect(world.push).toHaveBeenCalledWith("/trips/trip1/setup"));
    expect(world.post).toHaveBeenCalledTimes(2);
    // Exactly the same request, so if the first one reached the API after all, this finds the trip it made.
    expect(world.post.mock.calls[1]).toEqual(world.post.mock.calls[0]);
    expect(world.post.mock.calls[0]![0]).toMatchObject({ requestId: `answers-${draft.savedAt}` });
    expect(window.localStorage.getItem(KEY)).toBeNull();
    // The tab that made it isn't told about its own trip.
    expect(form.ui.queryByTestId("answers-used")).toBeNull();
  });
});

describe("the Create button", () => {
  const filled = async (draft: SignupDraft | null) => {
    const tab = await openTab();
    const form = tab.form(draft);
    if (!draft) {
      tab.rtl.fireEvent.change(form.ui.getByLabelText("Trip name"), { target: { value: "Ski week" } });
      tab.rtl.fireEvent.change(form.ui.getByLabelText("Starts"), { target: { value: inDays(30) } });
    }
    await form.toReview();
    return { tab, form };
  };

  it.each([
    ["the welcome page's answers", true],
    ["an ordinary new trip", false],
  ])("stays unavailable from the press until the page changes: %s", async (_what, withAnswers) => {
    const { tab, form } = await filled(withAnswers ? answers() : null);
    await form.press();
    await tab.rtl.waitFor(() => expect(world.push).toHaveBeenCalled());
    await tab.rtl.act(async () => void (await new Promise((r) => setTimeout(r, 20))));
    expect(form.createButton().disabled).toBe(true);
    tab.rtl.fireEvent.submit(form.ui.getByRole("form"));
    await tab.rtl.act(async () => void (await new Promise((r) => setTimeout(r, 20))));
    expect(world.post).toHaveBeenCalledTimes(1);
  });

  it("sends one trip for two presses in the same instant", async () => {
    const { tab, form } = await filled(null);
    await tab.rtl.act(async () => {
      form.createButton().click();
      form.createButton().click();
    });
    await tab.rtl.waitFor(() => expect(world.push).toHaveBeenCalled());
    expect(world.post).toHaveBeenCalledTimes(1);
  });

  it("comes back when the trip isn't made, with the answers kept", async () => {
    const draft = answers();
    window.localStorage.setItem(KEY, JSON.stringify(draft));
    const { tab, form } = await filled(draft);
    const ok = world.answer;
    world.answer = () => Promise.reject(new Error("The API had a bad moment"));
    await form.press();
    await tab.rtl.waitFor(() => expect(form.ui.getByRole("alert").textContent).toBe("The API had a bad moment"));
    expect(form.createButton().disabled).toBe(false);
    expect(window.localStorage.getItem(KEY)).not.toBeNull();
    world.answer = ok;
    await form.press();
    await tab.rtl.waitFor(() => expect(world.push).toHaveBeenCalledWith("/trips/trip1/setup"));
  });

  it("sends an ordinary trip again as the same request when the answer never came", async () => {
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
    expect(world.post.mock.calls[0]![0]).toMatchObject({ requestId: expect.stringMatching(/^form-/) });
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

describe("a guest", () => {
  it("still gets the taste quiz after making the trip from the form", async () => {
    world.guest = true;
    const draft = answers();
    const tab = await openTab();
    const form = tab.form(draft);
    await form.toReview();
    await form.press();
    await tab.rtl.waitFor(() => expect(form.ui.getByText("The taste quiz")).toBeTruthy());
    expect(world.push).not.toHaveBeenCalled();
  });
});
