import { expect, test, type Page } from "@playwright/test";
import { E2E_API_URL } from "../playwright.config";
import { answerQuestions } from "./plan";

const japan = { kind: "country", country: { iso: "JP", name: "Japan", cities: 20 } };

/*
 * The first trip is started by the last answer on the welcome page, before there is an account (lib/early-trip), and
 * claimed after sign-up. When that couldn't happen, the answers wait on the device (lib/signup-draft): with somewhere
 * to go and a start date ahead (or none, which is pencilled in), My trips makes the trip from them then.
 */

const DRAFT_KEY = "trippr.signup-draft";

/** A start date a few months out, so the draft is never in the past. */
function isoInDays(days: number): string {
  const d = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

async function login(page: Page, name: string): Promise<string> {
  const res = await page.request.post(`${E2E_API_URL}/auth/dev-login`, { data: { name } });
  expect(res.ok()).toBeTruthy();
  return (await res.json()).token as string;
}

async function newAccount(page: Page, name: string, draft: Record<string, unknown>) {
  const token = await login(page, name);
  // Once per tab: later page loads must see what the app did with the draft, not a fresh copy of it.
  await page.addInitScript(
    ([t, key, value]) => {
      window.localStorage.setItem("trippr.token", t);
      if (window.sessionStorage.getItem("e2e.draft-set")) return;
      window.sessionStorage.setItem("e2e.draft-set", "1");
      window.localStorage.setItem(key, value);
    },
    [token, DRAFT_KEY, JSON.stringify({ ...draft, savedAt: Date.now() })] as const,
  );
}

test("the trip is being planned before the account exists, and opens once it does", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("welcome-start").click();
  await answerQuestions(page, { places: ["Tokyo", "Osaka"], start: isoInDays(120), homeBy: isoInDays(134), people: 3, comfort: { Flights: "2" } });
  const setup = page.waitForRequest((r) => r.method() === "POST" && /\/trips\/[^/]+\/setup$/.test(r.url()));
  await page.getByRole("button", { name: "Last: your account" }).click();
  // Still signed out, on the account step.
  const early = /\/trips\/([^/]+)\/setup$/.exec((await setup).url())![1]!;
  await expect(page.getByText("Gadaboo is drafting your route now.")).toBeVisible();
  expect(await page.evaluate(() => window.localStorage.getItem("trippr.token"))).toBeNull();

  const card = page.getByTestId("welcome-sign-in");
  await card.getByLabel("What should your group call you?").fill(`Early Trip ${Date.now()}`);
  await card.getByRole("button", { name: "Get started" }).click();
  await expect(page).toHaveURL(new RegExp(`/trips/${early}/setup$`), { timeout: 20_000 });
  await expect(page.getByTestId("setup-result")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("guest-banner")).toHaveCount(0);
  // One trip, theirs, with the comfort they picked, and nothing left on the device to make another from.
  const token = await page.evaluate(() => window.localStorage.getItem("trippr.token"));
  const headers = { authorization: `Bearer ${token}` };
  expect((await (await page.request.get(`${E2E_API_URL}/trips`, { headers })).json()) as unknown[]).toHaveLength(1);
  const trip = (await (await page.request.get(`${E2E_API_URL}/trips/${early}`, { headers })).json()) as { role: string; trip: { styleFlight: number; travellers: number } };
  expect(trip).toMatchObject({ role: "owner", trip: { styleFlight: 2, travellers: 3 } });
  expect(await page.evaluate((key) => [window.localStorage.getItem(key), window.localStorage.getItem("gadaboo.early-trip")], DRAFT_KEY)).toEqual([null, null]);
});

test("a new account with enough answers goes straight to Gadaboo planning its first trip", async ({ page }) => {
  await newAccount(page, `First Trip ${Date.now()}`, {
    home: null,
    places: [japan],
    startDate: isoInDays(120),
    latestReturn: isoInDays(134),
    travellers: 3,
  });
  await page.goto("/");
  await expect(page).toHaveURL(/\/trips\/[^/]+\/setup$/, { timeout: 20_000 });
  // The planner starts on its own and lands a plan (the built-in rules in this run).
  await expect(page.getByTestId("setup-result")).toBeVisible({ timeout: 30_000 });
  // The answers have done their job: going back to My trips doesn't make a second trip.
  expect(await page.evaluate((key) => window.localStorage.getItem(key), DRAFT_KEY)).toBeNull();
  await page.goto("/");
  await expect(page.getByTestId("first-trip-autoplan")).toHaveCount(0);
});

test("a new account that left the dates empty still gets its first trip planned, with a start pencilled in", async ({ page }) => {
  await newAccount(page, `No Dates ${Date.now()}`, { home: null, places: [japan], startDate: "", latestReturn: "", travellers: 2 });
  await page.goto("/");
  await expect(page).toHaveURL(/\/trips\/[^/]+\/setup$/, { timeout: 20_000 });
  await expect(page.getByTestId("setup-result")).toBeVisible({ timeout: 30_000 });
  const tripId = /\/trips\/([^/]+)\/setup$/.exec(page.url())![1];
  const token = await page.evaluate(() => window.localStorage.getItem("trippr.token"));
  const trip = await page.request.get(`${E2E_API_URL}/trips/${tripId}`, { headers: { authorization: `Bearer ${token}` } });
  // About eight weeks out (a day either side for time zones).
  const start = ((await trip.json()) as { trip: { startDate: string } }).trip.startDate;
  expect([isoInDays(55), isoInDays(56), isoInDays(57)]).toContain(start);
});

test("a guest who answered the welcome page gets the first trip planned too, and is offered an account to keep it", async ({ page }) => {
  await page.addInitScript(
    ([key, value]) => {
      if (window.sessionStorage.getItem("e2e.draft-set")) return;
      window.sessionStorage.setItem("e2e.draft-set", "1");
      window.localStorage.setItem(key, value);
    },
    [DRAFT_KEY, JSON.stringify({ home: null, places: [japan], startDate: isoInDays(90), latestReturn: "", travellers: 2, savedAt: Date.now() })] as const,
  );
  // Planning without an account is offered on the account step, which a sign-in link opens straight away.
  await page.goto("/#sign-in");
  await page.getByTestId("plan-a-trip").click();
  await expect(page).toHaveURL(/\/trips\/[^/]+\/setup$/, { timeout: 20_000 });
  await expect(page.getByTestId("setup-result")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("guest-banner")).toContainText("Sign up to keep your trips");
  expect(await page.evaluate((key) => window.localStorage.getItem(key), DRAFT_KEY)).toBeNull();
});

test("a new account without somewhere to go is offered the questions, with its answers filled in", async ({ page }) => {
  await newAccount(page, `Form First ${Date.now()}`, { home: null, places: [], startDate: isoInDays(120), latestReturn: "", travellers: 2 });
  await page.goto("/");
  await page.getByTestId("first-trip-welcome").getByRole("link", { name: "Plan a trip" }).click();
  await expect(page).toHaveURL(/\/new$/);
  await answerQuestions(page, { places: ["Tokyo"] });
  await page.getByRole("button", { name: "Draft our route" }).click();
  await expect(page).toHaveURL(/\/trips\/[^/]+\/setup$/, { timeout: 20_000 });
  const id = /\/trips\/([^/]+)\/setup$/.exec(page.url())![1];
  const token = await page.evaluate(() => window.localStorage.getItem("trippr.token"));
  const trip = await page.request.get(`${E2E_API_URL}/trips/${id}`, { headers: { authorization: `Bearer ${token}` } });
  expect(((await trip.json()) as { trip: { startDate: string } }).trip.startDate).toBe(isoInDays(120));
});

test("two tabs open on My trips after sign-up make one first trip between them", async ({ browser }) => {
  const context = await browser.newContext();
  const first = await context.newPage();
  const token = await login(first, `Two Tabs ${Date.now()}`);
  const draft = JSON.stringify({ home: null, places: [japan], startDate: isoInDays(120), latestReturn: "", travellers: 2, savedAt: Date.now() });
  // Both tabs load with the answers already on the device, as after coming back from making the account.
  await context.addInitScript(([t]) => window.localStorage.setItem("trippr.token", t), [token] as const);
  await first.goto("/guide");
  await first.evaluate(([key, value]) => window.localStorage.setItem(key, value), [DRAFT_KEY, draft] as const);
  const second = await context.newPage();
  // Hold both tabs' trip list until both have asked for it: by then each has read the answers off the device, so
  // without a claim both would go on to make a trip.
  let waiting = 0;
  let release: () => void = () => undefined;
  const bothAsked = new Promise<void>((r) => (release = r));
  await context.route(`${E2E_API_URL}/trips`, async (route) => {
    if (route.request().method() !== "GET") return route.continue();
    if (++waiting === 2) release();
    await bothAsked;
    await route.continue();
  });
  await Promise.all([first.goto("/"), second.goto("/")]);
  // One tab goes on to set the trip up; give both time to finish what they started.
  await expect.poll(() => [first.url(), second.url()].filter((u) => /\/setup$/.test(u)).length, { timeout: 20_000 }).toBe(1);
  await first.waitForTimeout(1_000);
  const trips = await first.request.get(`${E2E_API_URL}/trips`, { headers: { authorization: `Bearer ${token}` } });
  expect((await trips.json()) as unknown[]).toHaveLength(1);
  await context.close();
});

test("a pasted list opens the questions with its cities picked, and makes the trip from them", async ({ page }) => {
  await page.goto("/start");
  await page.getByTestId("seed-text").fill("Five days of food in Tokyo and Osaka");
  await page.getByTestId("seed-text").press("Tab");
  await page.getByRole("form", { name: "Start from a link or a screenshot" }).locator('button[type="submit"]').click();
  await expect(page).toHaveURL(/\/new\?seed=1$/, { timeout: 20_000 });
  await expect(page.getByTestId("seed-banner")).toBeVisible();
  await page.getByRole("button", { name: "Next: where to" }).click();
  const picked = page.getByRole("list", { name: "Places picked" });
  await expect(picked).toContainText("Tokyo");
  await expect(picked).toContainText("Osaka");
  for (const next of ["Next: dates", "Next: who's coming", "Next: comfort", "Draft our route"]) await page.getByRole("button", { name: next }).click();
  await expect(page).toHaveURL(/\/trips\/[^/]+\/setup$/, { timeout: 20_000 });
  await expect(page.getByTestId("setup-stops")).toContainText("Osaka", { timeout: 60_000 });
});
