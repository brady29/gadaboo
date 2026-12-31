import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { E2E_API_URL } from "../playwright.config";

/** What the group takes along: packing lists, documents, what to keep at hand, facts about the countries, and the menu while away. */
test.describe.configure({ mode: "serial" });

const tokens = { owner: "", friend: "" };
let tripId = "";

async function api<T>(request: APIRequestContext, method: "get" | "post", path: string, as: string, data?: unknown): Promise<T> {
  const res = await request[method](`${E2E_API_URL}${path}`, { headers: { authorization: `Bearer ${as}` }, data });
  expect(res.ok(), `${method.toUpperCase()} ${path}: ${res.status()} ${await res.text()}`).toBeTruthy();
  return (await res.json()) as T;
}
const login = async (request: APIRequestContext, name: string) => ((await (await request.post(`${E2E_API_URL}/auth/dev-login`, { data: { name } })).json()) as { token: string }).token;
const signIn = (page: Page, token: string) => page.addInitScript((t) => window.localStorage.setItem("trippr.token", t), token);

/** A one-pixel PNG. */
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

test.beforeAll(async ({ request }) => {
  tokens.owner = await login(request, "Kit Owner");
  tokens.friend = await login(request, "Kit Friend");
  const trip = await api<{ id: string }>(request, "post", "/trips", tokens.owner, {
    name: "Kit test",
    startDate: "2027-10-01",
    travellers: 2,
    homeCityCode: "YTO",
    mustDos: [{ cityCode: "BJS", title: "Great Wall hike", from: "2027-10-03", to: "2027-10-03" }],
  });
  tripId = trip.id;
  const { token: invite } = await api<{ token: string }>(request, "post", `/trips/${tripId}/invites`, tokens.owner, { role: "viewer" });
  await api(request, "post", `/invites/${invite}/accept`, tokens.friend);
});

test("the shared packing list is everyone's, and your own list is only yours @phone", async ({ page, browser }, info) => {
  const extra = info.project.name;
  await signIn(page, tokens.owner);
  await page.goto(`/trips/${tripId}/packing`);
  const shared = page.getByTestId("packing-shared");
  await shared.getByLabel("Something the group needs").fill(`First aid kit ${extra}`);
  await shared.getByLabel("How many").fill("2");
  await shared.getByRole("button", { name: "Add", exact: true }).click();
  const kit = shared.getByTestId("packing-item").filter({ hasText: `First aid kit ${extra}` });
  await expect(kit).toContainText("× 2");
  await kit.getByRole("combobox").selectOption({ label: "Kit Friend" });

  const mine = page.getByTestId("packing-mine");
  await mine.getByLabel("Something of yours").fill(`Surprise present ${extra}`);
  await mine.getByRole("button", { name: "Add", exact: true }).click();
  await expect(mine.getByTestId("packing-item").filter({ hasText: `Surprise present ${extra}` })).toBeVisible();

  const suggestions = page.getByTestId("packing-suggestions");
  const first = suggestions.getByRole("button", { name: /^Add / }).first();
  const label = (await first.getAttribute("aria-label"))!.slice(4);
  await first.click();
  await expect(page.getByTestId("packing-item").filter({ hasText: label })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  // The friend is a viewer: sees the shared list, ticks what they bring, and never sees the owner's own list.
  const other = await browser.newPage();
  await signIn(other, tokens.friend);
  await other.goto(new URL(`/trips/${tripId}/packing`, page.url()).toString());
  const theirs = other.getByTestId("packing-shared").getByTestId("packing-item").filter({ hasText: `First aid kit ${extra}` });
  await theirs.getByRole("checkbox").check();
  await expect(theirs).toHaveAttribute("data-packed", "true");
  await expect(other.getByText("Surprise present")).toHaveCount(0);
  await other.close();
});

test("a visa starts private, can be shown to one person, opens and is deleted", async ({ page, browser }) => {
  await signIn(page, tokens.owner);
  await page.goto(`/trips/${tripId}/documents`);
  const add = page.getByTestId("add-document");
  await add.getByLabel(/^File/).setInputFiles({ name: "china-visa.png", mimeType: "image/png", buffer: PNG });
  await expect(add.getByLabel("Name")).toHaveValue("china-visa");
  await expect(add.getByLabel("Everyone on the trip")).toBeChecked();
  await add.getByLabel("What it is").selectOption("visa");
  await expect(add.getByLabel("Only me and the people I tick")).toBeChecked();
  await add.getByRole("button", { name: "Add document" }).click();
  const visa = page.getByTestId("document").filter({ hasText: "china-visa" });
  await expect(visa.getByTestId("document-seen-by")).toHaveText("Only you");

  const other = await browser.newPage();
  await signIn(other, tokens.friend);
  const url = new URL(`/trips/${tripId}/documents`, page.url()).toString();
  await other.goto(url);
  await expect(other.getByText("No documents yet.")).toBeVisible();

  await visa.getByRole("button", { name: "More for china-visa" }).click();
  await visa.getByRole("menuitem", { name: "Change" }).click();
  await visa.getByLabel("Kit Friend").check();
  await visa.getByRole("button", { name: "Save" }).click();
  await expect(visa.getByTestId("document-seen-by")).toHaveText("You and Kit Friend");
  await other.goto(url);
  await expect(other.getByTestId("document")).toContainText("Shared with you by Kit Owner");
  const popup = other.waitForEvent("popup");
  await other.getByRole("button", { name: "Open china-visa" }).click();
  await (await popup).waitForURL(/\/files\/|sig=/);
  await other.close();

  await visa.getByRole("button", { name: "More for china-visa" }).click();
  await visa.getByRole("menuitem", { name: "Delete" }).click();
  await page.getByTestId("confirm").getByRole("button", { name: "Delete" }).click();
  await expect(page.getByText("No documents yet.")).toBeVisible();
});

test("keep at hand holds the wifi and the host's number, and good to know the country's facts", async ({ page }) => {
  await signIn(page, tokens.owner);
  await page.goto(`/trips/${tripId}`);
  const card = page.getByTestId("keep-at-hand");
  await card.getByRole("button", { name: "Add something to keep at hand" }).click();
  await card.getByLabel("What it is").selectOption("phone");
  await card.getByLabel("What to call it (optional)").fill("Our host");
  await card.getByLabel("Number").fill("+86 10 5555 0100");
  await card.getByRole("button", { name: "Save" }).click();
  await expect(card.getByRole("link", { name: "Call Our host" })).toHaveAttribute("href", "tel:+861055550100");

  const china = page.getByTestId("good-to-know").locator('[data-country="CN"]');
  await expect(china).toContainText("Chinese yuan (CNY)");
  await expect(china).toContainText("On the right");
  await expect(china.getByRole("link", { name: "110" })).toHaveAttribute("href", "tel:110");
});

test("Today is in the menu while the trip is on, and not before", async ({ page, isMobile }) => {
  test.skip(isMobile, "On a phone the menu starts folded");
  await signIn(page, tokens.owner);
  await page.clock.setFixedTime(new Date("2027-09-20T12:00:00Z"));
  await page.goto(`/trips/${tripId}`);
  const menu = page.getByTestId("sidebar");
  await expect(menu.getByRole("link", { name: "Home", exact: true })).toBeVisible();
  await expect(menu.getByRole("link", { name: "Today", exact: true })).toHaveCount(0);
  await page.clock.setFixedTime(new Date("2027-10-02T12:00:00Z"));
  await page.reload();
  await menu.getByRole("link", { name: "Today", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/trips/${tripId}/today`));
});
