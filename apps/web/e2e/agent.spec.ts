import type { RouteView, TripDetail } from "@gadaboo/contracts";
import { expect, test, type Page } from "@playwright/test";
import { E2E_AGENT_API_URL, E2E_API_URL } from "../playwright.config";

/** The agent's full page, with a scripted model answering (apps/api/test/agent-server.ts). */
test.describe.configure({ mode: "serial" });

/** The least a one-page PDF can be: the API counts its pages before it takes it. */
const ONE_PAGE = "%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n3 0 obj << /Type /Page /Parent 2 0 R >> endobj\n%%EOF";
const PDF = { name: "hiroshima-hotel.pdf", mimeType: "application/pdf", buffer: Buffer.from(ONE_PAGE) };
let token = "";
let tripId = "";
let otherId = "";
let stops: RouteView["stops"] = [];

test.beforeAll(async ({ request }) => {
  token = (await (await request.post(`${E2E_API_URL}/auth/dev-login`, { data: { name: "Agent Owner E2E" } })).json()).token;
  const headers = { authorization: `Bearer ${token}` };
  const trip = async (name: string) => (await (await request.post(`${E2E_API_URL}/trips`, { headers, data: { name, startDate: "2027-10-05", travellers: 2 } })).json()).id as string;
  tripId = await trip("Agent test");
  otherId = await trip("Lisbon weekend");
  const detail: TripDetail = await (await request.get(`${E2E_API_URL}/trips/${tripId}`, { headers })).json();
  let routeId = detail.routes[0]?.id;
  if (!routeId) routeId = (await (await request.post(`${E2E_API_URL}/trips/${tripId}/routes`, { headers, data: { name: "Main route" } })).json()).id;
  const route = async (): Promise<RouteView> => (await request.get(`${E2E_API_URL}/routes/${routeId}`, { headers })).json();
  for (const cityCode of ["TYO", "OSA"]) {
    const added = await request.post(`${E2E_API_URL}/routes/${routeId}/stops`, { headers, data: { cityCode, nights: 3, version: (await route()).route.version } });
    expect(added.ok(), await added.text()).toBe(true);
  }
  stops = (await route()).stops;
});

test.beforeEach(async ({ page }) => {
  await page.addInitScript((t) => window.localStorage.setItem("trippr.token", t), token);
  await page.route(
    (url) => url.origin === E2E_API_URL && /\/assistant(\/|$)/.test(url.pathname),
    (route) => route.continue({ url: route.request().url().replace(E2E_API_URL, E2E_AGENT_API_URL) }),
  );
});

const ask = async (page: Page, words: string) => {
  await page.getByLabel("Message Gadaboo").fill(words);
  await page.getByRole("button", { name: "Send" }).click();
};
const rows = (page: Page) => page.getByTestId("chat-row");

test("a first question names the chat, and refresh keeps it", async ({ page }) => {
  await page.goto(`/trips/${tripId}/agent`);
  await expect(page).toHaveURL(new RegExp(`/trips/${tripId}/agent/main$`));
  await expect(page.getByRole("heading", { name: "What should we plan for Agent test?" })).toBeVisible();
  // One menu, not two.
  await expect(page.getByTestId("sidebar")).toHaveCount(0);

  await ask(page, "What's still unbooked?");
  const answer = page.getByTestId("assistant-answer");
  await expect(answer.locator("strong")).toHaveText("Two hotels");
  await expect(answer.getByRole("listitem")).toHaveCount(2);
  await expect(answer.getByRole("link", { name: "Fukuoka" })).toHaveAttribute("href", "https://example.com/fukuoka");
  await expect(page.getByTestId("chat-title")).toHaveText("What's still unbooked?");
  await expect(rows(page)).toHaveText(["What's still unbooked?"]);

  await page.reload();
  await expect(page.getByTestId("assistant-answer").locator("strong")).toHaveText("Two hotels");
  // Try again replaces the answer rather than adding one.
  await page.getByTestId("assistant-retry").click();
  await expect(page.getByTestId("assistant-pending")).toHaveCount(0);
  await expect(page.getByTestId("assistant-answer")).toHaveCount(1);
});

test("a new chat stands apart, an empty one isn't kept, and chats can be renamed and deleted", async ({ page }) => {
  await page.goto(`/trips/${tripId}/agent/main`);
  await expect(page.getByTestId("assistant-answer")).toBeVisible();
  await page.getByTestId("new-chat").click();
  await expect(page.getByTestId("assistant-answer")).toHaveCount(0);
  await expect(rows(page)).toHaveText(["New chat", "What's still unbooked?"]);
  // Left empty, it goes.
  await rows(page).filter({ hasText: "unbooked" }).getByRole("link").click();
  await expect(rows(page)).toHaveText(["What's still unbooked?"]);

  await page.getByTestId("new-chat").click();
  await expect(page.getByTestId("chat-title")).toHaveText("New chat");
  await ask(page, "Food in Osaka");
  await expect(page.getByTestId("assistant-answer")).toBeVisible();
  await expect(rows(page)).toHaveText(["Food in Osaka", "What's still unbooked?"]);

  await page.getByRole("button", { name: "Options for Food in Osaka" }).click();
  await page.getByRole("menuitem", { name: "Rename" }).click();
  await page.getByLabel("Chat name").fill("Where to eat");
  await page.getByLabel("Chat name").press("Enter");
  await expect(page.getByTestId("chat-title")).toHaveText("Where to eat");

  // Deleting the open chat opens the latest one left.
  await page.getByRole("button", { name: "Options for Where to eat" }).click();
  await page.getByRole("menuitem", { name: /Delete chat/ }).click();
  await expect(page).toHaveURL(new RegExp(`/trips/${tripId}/agent/main$`));
  await expect(rows(page)).toHaveText(["What's still unbooked?"]);
});

test("files go with a message by button and by drop, and stay in the chat", async ({ page }) => {
  await page.goto(`/trips/${tripId}/agent/main`);
  await expect(page.getByTestId("assistant-answer")).toBeVisible();
  await page.getByTestId("assistant-files").setInputFiles([{ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("hi") }]);
  await expect(page.getByTestId("assistant-note")).toHaveText("Only photos and PDFs can be added.");
  await page.getByTestId("assistant-files").setInputFiles([PDF]);
  await expect(page.getByTestId("assistant-file")).toContainText("hiroshima-hotel.pdf");

  const dropped = await page.evaluateHandle((pdf) => {
    const data = new DataTransfer();
    data.items.add(new File([pdf], "ferry.pdf", { type: "application/pdf" }));
    return data;
  }, ONE_PAGE);
  await page.dispatchEvent("body", "dragenter", { dataTransfer: dropped });
  await expect(page.getByTestId("assistant-drop")).toBeVisible();
  await page.dispatchEvent("body", "drop", { dataTransfer: dropped });
  await expect(page.getByTestId("assistant-drop")).toHaveCount(0);
  await expect(page.getByTestId("assistant-file")).toHaveCount(2);

  // No words needed.
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByTestId("assistant-answer").last()).toContainText("I can see your 2 files.");
  await page.reload();
  await expect(page.getByTestId("assistant-file")).toHaveCount(2);
  await expect(page.getByTestId("assistant-file").first()).toHaveAttribute("href", /^http/);
});

test("a change shows in the plan until it is undone, and an answer can be stopped", async ({ page }) => {
  await page.goto(`/trips/${tripId}/agent/main`);
  const plan = page.getByTestId("agent-plan");
  await expect(plan.getByTestId("agent-stop")).toHaveCount(2);
  await ask(page, `Move a night from ${stops[0]!.id} to ${stops[1]!.id}`);
  const card = page.getByTestId("assistant-change");
  await expect(card).toHaveAttribute("data-status", "applied");
  await expect(plan.getByTestId("agent-stop").first()).toContainText("2 nights");
  await expect(plan.locator("[data-changed]")).toHaveCount(2);
  // Asking again could do it twice.
  await expect(page.getByTestId("assistant-retry")).toHaveCount(0);

  await card.getByTestId("assistant-undo").click();
  await expect(card).toHaveAttribute("data-status", "undone");
  await expect(plan.locator("[data-changed]")).toHaveCount(0);
  await expect(plan.getByTestId("agent-stop").first()).toContainText("3 nights");

  await ask(page, "Take your time over this one");
  await page.getByRole("button", { name: "Stop", exact: true }).click();
  await expect(page.getByTestId("assistant-pending")).toHaveCount(0);
  await expect(page.getByText("Stopped.")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Take your time over this one")).toBeVisible();
});

test("another chat can be started while one is getting its first answer", async ({ page }) => {
  await page.goto(`/trips/${tripId}/agent/main`);
  await page.getByTestId("new-chat").click();
  await expect(page.getByTestId("chat-title")).toHaveText("New chat");
  await ask(page, "Take your time planning");
  await expect(page.getByTestId("chat-title")).toHaveText("Take your time planning");
  await page.getByTestId("new-chat").click();
  await expect(page.getByRole("heading", { name: "What should we plan for Agent test?" })).toBeVisible();
  await expect(rows(page)).toHaveText(["New chat", "Take your time planning", "What's still unbooked?"]);
  await rows(page).filter({ hasText: "Take your time" }).getByRole("link").click();
  await page.getByRole("button", { name: "Stop", exact: true }).click();
  await expect(page.getByText("Stopped.")).toBeVisible();
});

test("trips switch from the header, and the drawer opens the same chat on the page", async ({ page }) => {
  await page.goto(`/trips/${tripId}/agent/main`);
  await page.getByTestId("agent-trip").click();
  await page.locator(`[role=menuitem][href="/trips/${otherId}/agent"]`).click();
  await expect(page).toHaveURL(new RegExp(`/trips/${otherId}/agent/main$`));
  await expect(page.getByRole("heading", { name: "What should we plan for Lisbon weekend?" })).toBeVisible();

  await page.goto(`/trips/${tripId}/bookings`);
  await page.getByTestId("ask-button").click();
  const drawer = page.getByTestId("assistant-panel");
  // The latest chat, from the test before.
  await expect(drawer.getByText("Take your time planning")).toBeVisible();
  await drawer.getByLabel("Message Gadaboo").fill("Half a thought");
  await drawer.getByTestId("assistant-expand").click();
  await expect(page).toHaveURL(new RegExp(`/trips/${tripId}/agent/(?!main$)[a-z0-9]+$`));
  await expect(page.getByLabel("Message Gadaboo")).toHaveValue("Half a thought");
});

test("fits a phone, with the chats sliding in @phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/trips/${tripId}/agent/main`);
  await ask(page, "What's still unbooked?");
  await expect(page.getByTestId("assistant-answer").last()).toBeVisible();
  await expect(page.getByTestId("chat-menu")).toBeHidden();
  await expect(page.getByTestId("agent-plan")).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

  await page.getByRole("button", { name: "Show the plan" }).click();
  await expect(page.getByTestId("agent-plan")).toBeVisible();
  // The keyboard goes into the plan, and back to its button.
  await expect(page.getByRole("button", { name: "Close the plan" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Show the plan" })).toBeFocused();
  await page.getByRole("button", { name: "Show chats" }).click();
  await expect(page.getByTestId("chat-menu")).toBeVisible();
  await expect(page.getByRole("button", { name: "Hide chats" })).toBeFocused();
  await page.getByTestId("new-chat").click();
  await expect(page.getByTestId("chat-menu")).toBeHidden();
  await expect(page.getByTestId("chat-title")).toHaveText("New chat");
});
