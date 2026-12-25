import type { LibraryActivity, RouteView } from "@gadaboo/contracts";
import { expect, test, type APIRequestContext, type Browser } from "@playwright/test";
import { E2E_API_URL } from "../playwright.config";

/** Estimates in the reader's own currency on every page that shows them, and plans on the day the trip ends. */
test.describe.configure({ mode: "serial" });

let token = "";
let tripId = "";
let view: RouteView;

async function api<T>(request: APIRequestContext, method: "get" | "post" | "patch", path: string, data?: unknown): Promise<T> {
  const res = await request[method](`${E2E_API_URL}${path}`, { headers: { authorization: `Bearer ${token}` }, data });
  expect(res.ok(), `${method.toUpperCase()} ${path}: ${res.status()} ${await res.text()}`).toBeTruthy();
  return (await res.json()) as T;
}

test.beforeAll(async ({ request }) => {
  token = ((await (await request.post(`${E2E_API_URL}/auth/dev-login`, { data: { name: "Currency Owner" } })).json()) as { token: string }).token;
  const trip = await api<{ id: string; routeId: string }>(request, "post", "/trips", { name: "Currency test", startDate: "2027-09-01", travellers: 2, mustDos: [{ cityCode: "TYO", title: "Tokyo Game Show", from: "2027-09-03", to: "2027-09-03" }] });
  tripId = trip.id;
  view = await api<RouteView>(request, "get", `/routes/${trip.routeId}`);
  view = await api<RouteView>(request, "patch", `/stops/${view.stops[0]!.id}`, { stayCadPerNight: 200, version: view.route.version });
  await api<LibraryActivity>(request, "post", `/trips/${tripId}/activities`, { cityCode: "TYO", title: "Last breakfast", costCad: 90 });
});

async function open(browser: Browser, locale: string, timezoneId: string) {
  const context = await browser.newContext({ locale, timezoneId });
  await context.addInitScript((t) => window.localStorage.setItem("trippr.token", t), token);
  return context.newPage();
}

test("a British browser sees estimates in pounds, and what was typed in Canadian dollars", async ({ browser }) => {
  const page = await open(browser, "en-GB", "Europe/London");
  await page.goto(`/trips/${tripId}`);
  await expect(page.getByTestId("trip-per-person")).toContainText("≈£");
  await expect(page.getByTestId("route-per-person").first()).toContainText("£");
  await page.goto(`/trips/${tripId}/routes/${view.route.id}`);
  await expect(page.getByTestId("header-cost")).toContainText("≈£");
  await expect(page.getByTestId("checks-per-person")).toContainText("£");
  await expect(page.getByTestId("money-note").first()).toContainText("Pound sterling");
  await page.goto(`/trips/${tripId}/library`);
  await expect(page.getByTestId("activity-item").filter({ hasText: "Last breakfast" })).toContainText("≈£");
  await page.goto(`/trips/${tripId}/bookings`);
  await expect(page.getByText("CA$0").first()).toBeVisible();
  await page.context().close();
});

test("American English on a Canadian clock stays in Canadian dollars, and a choice on the account page wins", async ({ browser }) => {
  const page = await open(browser, "en-US", "America/Toronto");
  await page.goto(`/trips/${tripId}`);
  await expect(page.getByTestId("trip-per-person")).toHaveText(/^≈\$/);
  await page.goto("/me");
  const settings = page.getByTestId("currency-settings");
  await expect(settings.getByRole("combobox")).toHaveValue("");
  await expect(settings.getByRole("combobox")).toContainText("Match my device (CAD)");
  await settings.getByRole("combobox").selectOption("EUR");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await page.goto(`/trips/${tripId}`);
  await expect(page.getByTestId("trip-per-person")).toContainText("≈€");
  await page.context().close();
});

test("the day the trip ends can hold a plan", async ({ page, request }) => {
  await page.addInitScript((t) => window.localStorage.setItem("trippr.token", t), token);
  const stop = view.stops.at(-1)!;
  const idea = (await api<LibraryActivity[]>(request, "get", `/trips/${tripId}/activities`)).find((a) => a.title === "Last breakfast")!;
  const res = await request.put(`${E2E_API_URL}/stops/${stop.id}/plans/${idea.id}`, { headers: { authorization: `Bearer ${token}` }, data: {} });
  expect(res.ok()).toBeTruthy();
  await page.goto(`/trips/${tripId}/itinerary`);
  const last = page.locator(`[data-testid="itinerary-day"][data-date="${view.checks.returnDate}"]`);
  await expect(last.getByTestId("last-day")).toContainText(`This day can hold plans in ${stop.city.name}`);
  const picker = page.getByLabel("Day for Last breakfast");
  await expect(picker.locator("option")).toHaveCount(stop.nights + 2);
  await picker.selectOption(String(stop.nights + 1));
  await expect(last).toContainText("Last breakfast");
  await page.reload();
  await expect(last).toContainText("Last breakfast");
  await page.goto(`/trips/${tripId}/today?date=${view.checks.returnDate}`);
  await expect(page.getByTestId("today-plans")).toContainText("Last breakfast");
});
