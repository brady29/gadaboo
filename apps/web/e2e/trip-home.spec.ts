import type { RouteView } from "@gadaboo/contracts";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { E2E_API_URL } from "../playwright.config";

/** Home leads with what matters now: planning, booking, the last week, on the road, and afterwards. */
test.describe.configure({ mode: "serial" });

let token = "";
let tripId = "";
let viewer = "";

async function api<T>(request: APIRequestContext, method: "get" | "post" | "put", path: string, data?: unknown, as = token): Promise<T> {
  const res = await request[method](`${E2E_API_URL}${path}`, { headers: { authorization: `Bearer ${as}` }, data });
  expect(res.ok(), `${method.toUpperCase()} ${path}: ${res.status()} ${await res.text()}`).toBeTruthy();
  return (await res.json()) as T;
}
const login = async (request: APIRequestContext, name: string) =>
  ((await (await request.post(`${E2E_API_URL}/auth/dev-login`, { data: { name } })).json()) as { token: string }).token;

/** Open Home as if it were `date`, and wait until it has decided what to say. */
async function home(page: Page, date: string, as = token) {
  await page.addInitScript((t) => window.localStorage.setItem("trippr.token", t), as);
  await page.clock.setFixedTime(new Date(`${date}T12:00:00Z`));
  await page.goto(`/trips/${tripId}`);
  await expect(page.getByTestId("next-up")).toHaveAttribute("aria-busy", "false", { timeout: 20_000 });
}

test.beforeAll(async ({ request }) => {
  token = await login(request, "Home Owner");
  const trip = await api<{ id: string; routeId: string }>(request, "post", "/trips", {
    name: "Home test",
    startDate: "2027-09-01",
    travellers: 2,
    mustDos: [{ cityCode: "TYO", title: "Tokyo Game Show", from: "2027-09-02", to: "2027-09-02" }],
  });
  tripId = trip.id;
  const { token: invite } = await api<{ token: string }>(request, "post", `/trips/${tripId}/invites`, { role: "viewer" });
  viewer = await login(request, "Home Viewer");
  await api(request, "post", `/invites/${invite}/accept`, undefined, viewer);
});

let booked = false;
/** The flight in and the first hotel, once per run. */
async function book(request: APIRequestContext) {
  if (booked) return;
  const trip = await api<{ routes: { id: string }[] }>(request, "get", `/trips/${tripId}`);
  const view = await api<RouteView>(request, "get", `/routes/${trip.routes[0]!.id}`);
  const stop = view.stops[0]!;
  const area = await api<{ id: string }>(request, "post", "/areas", { tripId, cityCode: stop.city.code, name: "Asakusa" });
  const hotel = await api<{ id: string }>(request, "post", "/hotels", { tripId, areaId: area.id, name: "Kaminari Inn", priceCadPerNight: 120 });
  const next = await api<RouteView>(request, "put", `/stops/${stop.id}/stays/${hotel.id}`, { status: "booked", version: view.route.version });
  await api(request, "post", `/stops/${stop.id}/legs`, {
    mode: "flight",
    from: { kind: "airport", id: "ICN" },
    to: { kind: "airport", id: "HND" },
    number: "KE701",
    departAt: "2027-09-01T09:00+09:00",
    arriveAt: "2027-09-01T11:20+09:00",
    status: "booked",
    bookingRef: "HOME42",
    version: next.route.version,
  });
  booked = true;
}

test("while planning it says what to do next, and the routes are open to compare", async ({ page }) => {
  await home(page, "2027-03-01");
  await expect(page.locator("main[data-stage]")).toHaveAttribute("data-stage", "planning");
  await expect(page.getByTestId("next-up-item").first()).toBeVisible();
  expect(await page.getByTestId("next-up-item").count()).toBeLessThanOrEqual(3);
  await expect(page.getByTestId("all-routes-toggle")).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByTestId("trip-per-person")).toContainText("$");
});

test("a viewer is never asked to book, fix or invite", async ({ page }) => {
  await home(page, "2027-03-01", viewer);
  for (const kind of ["book", "fix", "invite", "inbox", "start"]) await expect(page.locator(`[data-testid="next-up-item"][data-kind="${kind}"]`)).toHaveCount(0);
  await expect(page.getByTestId("trip-settings")).toHaveCount(0);
});

test("in the last week the first ticket is at the top, and saving for offline is out in front", async ({ page, request }) => {
  await book(request);
  await home(page, "2027-08-27");
  await expect(page.getByTestId("first-ticket")).toContainText("HOME42");
  await expect(page.getByTestId("save-offline-button")).toBeVisible();
  await expect(page.getByTestId("all-routes-toggle")).toHaveAttribute("aria-expanded", "false");
});

test("on the road it opens on today: the ticket and tonight's hotel, on the first screen @phone", async ({ page, request }) => {
  // The phone runs this test alone, on a trip of its own.
  await book(request);
  await home(page, "2027-09-01");
  await expect(page.getByTestId("today-card")).toContainText("HOME42");
  await expect(page.getByTestId("now-tonight")).toContainText("Kaminari Inn");
  await expect(page.getByTestId("now-tonight")).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});

test("on the last day the ticket home is on the page, and the trip isn't over until it lands", async ({ page, request }) => {
  const trip = await api<{ routes: { id: string; returnDate: string }[] }>(request, "get", `/trips/${tripId}`);
  const { id, returnDate: last } = trip.routes[0]!;
  const landed = new Date(Date.parse(`${last}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  const { route } = await api<RouteView>(request, "get", `/routes/${id}`);
  await api(request, "post", `/routes/${id}/home-legs`, {
    mode: "flight",
    from: { kind: "airport", id: "HND" },
    to: { kind: "airport", id: "YYZ" },
    departAt: `${last}T23:00+09:00`,
    arriveAt: `${landed}T21:30-04:00`,
    status: "booked",
    bookingRef: "BACK77",
    version: route.version,
  });
  await home(page, last);
  await expect(page.getByTestId("today-card")).toContainText("BACK77");
  await home(page, landed);
  await expect(page.getByTestId("today-card")).toContainText("Heading home");
  await expect(page.getByTestId("today-card")).toContainText("BACK77");
});

test("one answer that can't be had doesn't take the page down", async ({ page }) => {
  await page.route(`**/trips/${tripId}/todos`, (r) => r.fulfill({ status: 500, contentType: "application/json", body: '{"error":{"code":"internal","message":"no"}}' }));
  await home(page, "2027-09-01");
  await expect(page.getByTestId("today-card")).toBeVisible();
  await expect(page.getByTestId("next-up")).toContainText("couldn't check everything");
});
