import { expect, test, type Browser, type Page } from "@playwright/test";
import { E2E_API_URL } from "../playwright.config";

/*
 * The welcome page's answers become one trip (lib/first-trip-once), however many tabs hold them and however often
 * Create is pressed. Each test starts where the automatic first trip failed in tab A, whose form is open and filled in.
 */

const DRAFT_KEY = "trippr.signup-draft";
const TRIPS = `${E2E_API_URL}/trips`;
const japan = { kind: "country", country: { iso: "JP", name: "Japan", cities: 20 } };
const isoInDays = (days: number) => new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

const formOf = (page: Page) => page.locator('form[aria-label="Plan a new trip"]');

async function tripCount(page: Page, token: string): Promise<number> {
  const res = await page.request.get(TRIPS, { headers: { authorization: `Bearer ${token}` } });
  expect(res.ok()).toBeTruthy();
  return ((await res.json()) as unknown[]).length;
}

async function toReview(page: Page) {
  await formOf(page).getByRole("button", { name: "Next: Where" }).click();
  await formOf(page).getByRole("button", { name: "Skip to review" }).click();
}

/** A new account whose first trip couldn't be made: tab A shows the form with the answers. The API is well again after. */
async function failedFirstTrip(browser: Browser, name: string) {
  const context = await browser.newContext();
  const a = await context.newPage();
  const res = await a.request.post(`${E2E_API_URL}/auth/dev-login`, { data: { name: `${name} ${Date.now()}` } });
  expect(res.ok()).toBeTruthy();
  const { token } = (await res.json()) as { token: string };
  await context.addInitScript(([t]) => window.localStorage.setItem("trippr.token", t), [token] as const);
  await a.goto("/guide");
  await a.evaluate(
    ([key, value]) => window.localStorage.setItem(key, value),
    [DRAFT_KEY, JSON.stringify({ home: null, places: [japan], startDate: isoInDays(120), latestReturn: isoInDays(134), travellers: 2, savedAt: Date.now() })] as const,
  );
  const api = { down: true };
  await a.route(TRIPS, (route) =>
    route.request().method() === "POST" && api.down
      ? route.fulfill({
          status: 500,
          contentType: "application/json",
          headers: { "access-control-allow-origin": "*" },
          body: JSON.stringify({ error: { code: "internal", message: "Something went wrong" } }),
        })
      : route.continue(),
  );
  await a.goto("/");
  await expect(a.getByTestId("first-trip-autoplan-failed")).toBeVisible({ timeout: 20_000 });
  api.down = false;
  return { context, a, token, api };
}

test("a form whose answers another tab used says so and links to the trip, and only makes another when asked", async ({ browser }) => {
  const { context, a, token } = await failedFirstTrip(browser, "Used Elsewhere");
  const b = await context.newPage();
  await b.goto("/");
  await expect(b).toHaveURL(/\/trips\/[^/]+\/setup$/, { timeout: 25_000 });
  const tripId = /\/trips\/([^/]+)\/setup$/.exec(b.url())![1];

  await a.bringToFront();
  const used = a.getByTestId("answers-used");
  await expect(used).toBeVisible();
  await expect(used.getByRole("link", { name: "Open that trip" })).toHaveAttribute("href", `/trips/${tripId}`);
  await expect(a.getByTestId("first-trip-autoplan-failed")).toHaveCount(0);
  expect(await tripCount(a, token)).toBe(1);

  // What was filled in is still there, and a second trip is theirs to make.
  await expect(a.getByLabel("Trip name")).toHaveValue("Japan trip");
  await toReview(a);
  await formOf(a).getByRole("button", { name: "Create another trip" }).click();
  await expect(a).toHaveURL(/\/setup$/, { timeout: 20_000 });
  expect(await tripCount(a, token)).toBe(2);
  await context.close();
});

test("Create can't be pressed again between making the trip and its setup page opening", async ({ browser }) => {
  const { context, a, token } = await failedFirstTrip(browser, "Pressed Twice");
  await toReview(a);
  const create = formOf(a).locator('button[type="submit"]');
  // Watched from inside the page, so no moment is missed.
  await create.evaluate((button: HTMLButtonElement) => {
    const w = window as unknown as { pressable: boolean };
    w.pressable = false;
    button.addEventListener(
      "click",
      () => {
        const look = () => {
          if (!button.isConnected) return;
          if (!button.disabled) w.pressable = true;
          requestAnimationFrame(look);
        };
        setTimeout(look, 100);
      },
      { once: true },
    );
  });
  await create.dblclick();
  await expect(a).toHaveURL(/\/setup$/, { timeout: 20_000 });
  expect(await a.evaluate(() => (window as unknown as { pressable: boolean }).pressable)).toBe(false);
  expect(await tripCount(a, token)).toBe(1);
  await context.close();
});

test("Create comes back when the trip couldn't be made, and works the next time", async ({ browser }) => {
  const { context, a, token, api } = await failedFirstTrip(browser, "Second Go");
  await toReview(a);
  const create = formOf(a).getByRole("button", { name: "Create trip and set it up" });
  api.down = true;
  await create.click();
  await expect(formOf(a).getByRole("alert")).toBeVisible();
  await expect(create).toBeEnabled();
  expect(await a.evaluate((key) => window.localStorage.getItem(key), DRAFT_KEY)).not.toBeNull();
  api.down = false;
  await create.click();
  await expect(a).toHaveURL(/\/setup$/, { timeout: 20_000 });
  expect(await tripCount(a, token)).toBe(1);
  await context.close();
});
