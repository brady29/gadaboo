import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { E2E_API_URL, E2E_OWNER_INVITE } from "../playwright.config";

/** Receipts split by item, expenses from a statement, paying people back, whose passport the checks are for, and deleting an account. */
test.describe.configure({ mode: "serial" });

const tokens = { owner: "", friend: "" };
let tripId = "";

async function api<T>(request: APIRequestContext, method: "get" | "post" | "put", path: string, as: string, data?: unknown): Promise<T> {
  const res = await request[method](`${E2E_API_URL}${path}`, { headers: { authorization: `Bearer ${as}` }, data });
  expect(res.ok(), `${method.toUpperCase()} ${path}: ${res.status()} ${await res.text()}`).toBeTruthy();
  return (await res.json()) as T;
}
const login = async (request: APIRequestContext, name: string) => ((await (await request.post(`${E2E_API_URL}/auth/dev-login`, { data: { name } })).json()) as { token: string }).token;
const signIn = (page: Page, token: string) => page.addInitScript((t) => window.localStorage.setItem("trippr.token", t), token);
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

test.beforeAll(async ({ request }) => {
  tokens.owner = await login(request, "Money Owner");
  tokens.friend = await login(request, "Money Friend");
  tripId = (await api<{ id: string }>(request, "post", "/trips", tokens.owner, { name: "Money test", startDate: "2027-09-01", travellers: 2 })).id;
  const { token: invite } = await api<{ token: string }>(request, "post", `/trips/${tripId}/invites`, tokens.owner, { role: "editor" });
  await api(request, "post", `/invites/${invite}/accept`, tokens.friend);
});

test("a receipt is split by who had what, tax and tip included, to the cent", async ({ page }) => {
  await signIn(page, tokens.owner);
  await page.goto(`/trips/${tripId}/expenses`);
  await page.getByRole("button", { name: "From a picture" }).click();
  await page.getByRole("menuitem", { name: "Split a receipt by item" }).click();
  const form = page.getByTestId("receipt-split");
  await form.getByLabel("Where was it from?").fill("Noodle bar");
  await form.getByLabel("Item 1", { exact: true }).fill("Set menu");
  await form.getByLabel("Price of item 1").fill("20");
  await form.getByTestId("receipt-line").first().getByRole("button", { name: "Money Friend" }).click();
  await form.getByRole("button", { name: "Add an item" }).click();
  await form.getByLabel("Item 2", { exact: true }).fill("Dumplings");
  await form.getByLabel("Price of item 2").fill("10");
  await expect(form.getByTestId("receipt-problem")).toHaveText("Choose who had each item");
  await form.getByRole("button", { name: "Share the rest between everyone" }).click();
  await form.getByLabel("Tax", { exact: true }).fill("1.50");
  await form.getByLabel("Tip or service").fill("1.51");
  // 33.01 in all: the friend had 25 of 30, the owner 5 of 30.
  await expect(form.getByTestId("receipt-shares")).toContainText("27.51 CAD");
  await expect(form.getByTestId("receipt-shares")).toContainText("5.50 CAD");
  await form.getByTestId("save-receipt").click();
  await expect(form).toBeHidden();
  await expect(page.getByTestId("expense").filter({ hasText: "Noodle bar" })).toContainText("33.01 CAD");
  await expect(page.getByTestId("transfer")).toContainText("27.51 CAD");
});

test("a statement's rows are checked before any is added", async ({ page }) => {
  await signIn(page, tokens.owner);
  // No model runs in these tests: the reading is made up, and everything after it is real.
  await page.route("**/expenses/read-statement", (route) =>
    route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      json: {
        rows: [
          { title: "Metro card", amount: 2000, currency: "CAD", date: "2027-09-02", category: "transport", already: false },
          { title: "Noodle bar", amount: 3301, currency: "CAD", date: "2027-09-02", category: "food", already: true },
          { title: "Museum", amount: 3000, currency: "CAD", date: null, category: "activities", already: false },
        ],
        skipped: 1,
      },
    }),
  );
  await page.goto(`/trips/${tripId}/expenses`);
  await expect(page.getByTestId("expense")).toHaveCount(1);
  await page.getByRole("button", { name: "From a picture" }).click();
  await page.getByRole("menuitem", { name: "Read a statement" }).click();
  const drawer = page.getByTestId("statement-import");
  await drawer.getByLabel("Screenshot").setInputFiles({ name: "bank.png", mimeType: "image/png", buffer: PNG });
  await expect(drawer.getByTestId("statement-row")).toHaveCount(3);
  await expect(drawer.getByLabel("Add Noodle bar")).not.toBeChecked();
  await expect(drawer).toContainText("I left out 1 line");
  // The museum has no date yet, so nothing can be added until it does.
  await expect(drawer.getByTestId("add-rows")).toBeDisabled();
  await expect(page.getByTestId("expense")).toHaveCount(1);
  await drawer.getByLabel("Date for Museum").fill("2027-09-03");
  await drawer.getByTestId("add-rows").click();
  await expect(drawer).toBeHidden();
  await expect(page.getByTestId("expense")).toHaveCount(3);
});

test("with no AI set up, reading a picture says so and typing still works", async ({ page }) => {
  await signIn(page, tokens.owner);
  await page.goto(`/trips/${tripId}/expenses`);
  await page.getByRole("button", { name: "From a picture" }).click();
  await page.getByRole("menuitem", { name: "Split a receipt by item" }).click();
  const form = page.getByTestId("receipt-split");
  await form.getByLabel(/^Photo of the receipt/).setInputFiles({ name: "receipt.png", mimeType: "image/png", buffer: PNG });
  await expect(form.getByRole("alert")).toContainText("You can still type it in");
});

test("how to pay someone back shows only to the person who owes them", async ({ page, browser }) => {
  await signIn(page, tokens.owner);
  await page.goto("/me");
  const pay = page.getByTestId("my-pay");
  await pay.getByLabel("PayPal.me").fill("https://evil.example/moneyowner");
  await expect(pay).toContainText("That isn't a PayPal.me link.");
  await pay.getByLabel("PayPal.me").fill("https://paypal.me/moneyowner");
  await pay.getByRole("button", { name: "Save" }).click();
  await expect(pay.getByLabel("PayPal.me")).toHaveValue("moneyowner");
  await page.goto(`/trips/${tripId}/expenses`);
  await expect(page.getByTestId("transfer")).toBeVisible();
  await expect(page.getByTestId("pay-them")).toHaveCount(0);

  const other = await browser.newPage();
  await signIn(other, tokens.friend);
  await other.goto(new URL(`/trips/${tripId}/expenses`, page.url()).toString());
  await expect(other.getByTestId("pay-them")).toContainText("moneyowner");
  await expect(other.getByRole("link", { name: "Open PayPal.me" })).toHaveAttribute("href", "https://paypal.me/moneyowner");
  await other.close();
});

test("the entry checks run for the passport you set, and say so", async ({ page, request }) => {
  const token = await login(request, "Passport Holder");
  await request.post(`${E2E_API_URL}/invites/${E2E_OWNER_INVITE}/accept`, { headers: { authorization: `Bearer ${token}` } });
  await signIn(page, token);
  await page.goto("/me");
  await page.getByTestId("passport-settings").getByLabel("Country").selectOption({ label: "India" });
  await expect(page.getByLabel("A second passport (optional)")).toBeVisible();
  // A trip of their own, so nobody else's is needed.
  const trip = await api<{ id: string; routeId: string }>(request, "post", "/trips", token, {
    name: "Passport test",
    startDate: "2027-10-01",
    mustDos: [{ cityCode: "BJS", title: "Great Wall", from: "2027-10-03", to: "2027-10-03" }],
  });
  const { routes } = await api<{ routes: { id: string }[] }>(request, "get", `/trips/${trip.id}`, token);
  await page.goto(`/trips/${trip.id}/routes/${routes[0]!.id}`);
  const rules = page.getByTestId("entry-rules").first();
  await expect(rules).toContainText("your passport, India");
  await expect(rules).not.toContainText("Canadian");
  await expect(rules.getByTestId("entry-rules-less-certain")).toBeVisible();
});

test("an account can be deleted from its settings, once the words are typed", async ({ page, request }) => {
  const token = await login(request, "Leaving Soon");
  const { id } = await api<{ id: string }>(request, "post", "/trips", token, { name: "Mine alone", startDate: "2027-09-01" });
  await page.goto("/");
  await page.evaluate((t) => window.localStorage.setItem("trippr.token", t), token);
  await page.goto("/me");
  const section = page.getByTestId("delete-account");
  await section.getByRole("button", { name: "Delete your account" }).click();
  await expect(section.getByRole("button", { name: "Delete my account" })).toBeDisabled();
  await section.getByLabel(/^Type/).fill("delete my account");
  await section.getByRole("button", { name: "Delete my account" }).click();
  await expect(page).toHaveURL(/\/$/);
  expect(await page.evaluate(() => window.localStorage.getItem("trippr.token"))).toBeNull();
  const after = await request.get(`${E2E_API_URL}/trips/${id}`, { headers: { authorization: `Bearer ${tokens.owner}` } });
  expect(after.status()).toBe(404);
});

test("the funnel page is for admins only", async ({ page }) => {
  await signIn(page, tokens.owner);
  await page.goto("/admin/funnel");
  await expect(page.getByText("Only Gadaboo's admins can see this page.")).toBeVisible();
});

test("Google's rating is asked for when a place is opened, and shown with Google's name", async ({ page, request }) => {
  const { routes } = await api<{ routes: { id: string }[] }>(request, "get", `/trips/${tripId}`, tokens.owner);
  expect(routes.length).toBeGreaterThan(0);
  await api(request, "post", "/activities", tokens.owner, { tripId, cityCode: "TYO", title: "Rated tower", tags: ["sight"] });
  await signIn(page, tokens.owner);
  await page.route("**/auth/config", async (route) => {
    const res = await route.fetch();
    await route.fulfill({ response: res, json: { ...(await res.json()), ratings: true } });
  });
  let asked = 0;
  await page.route("**/activities/*/rating", (route) => {
    asked++;
    return route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      json: { status: "ok", place: { name: "Rated Tower Tokyo", rating: 4.4, ratingCount: 1234, mapsUrl: "https://maps.google.com/?cid=1", summary: null } },
    });
  });
  await page.goto(`/trips/${tripId}/library`);
  const item = page.getByTestId("activity-item").filter({ hasText: "Rated tower" });
  await expect(item).toBeVisible();
  expect(asked).toBe(0);
  await item.getByRole("button", { name: "Google rating" }).click();
  await expect(item.getByTestId("place-rating")).toContainText("4.4 out of 5 from 1,234 ratings");
  await expect(item.getByTestId("place-rating").getByRole("link", { name: "Google Maps" })).toHaveAttribute("href", "https://maps.google.com/?cid=1");
});
