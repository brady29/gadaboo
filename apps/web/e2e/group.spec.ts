import type { ActivityPage, RouteView } from "@gadaboo/contracts";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { E2E_API_URL } from "../playwright.config";

/** Deciding as a group: votes, the days they make, polls, private limits, and voting from an invite. */
test.describe.configure({ mode: "serial" });

const tokens: Record<string, string> = {};
let tripId = "";
let routeId = "";
let stopId = "";
const ideas: ActivityPage["items"] = [];

const as = (who: string) => ({ authorization: `Bearer ${tokens[who]}` });
const signIn = async (request: APIRequestContext, who: string) => {
  tokens[who] = (await (await request.post(`${E2E_API_URL}/auth/dev-login`, { data: { name: who } })).json()).token;
};
const open = async (page: Page, who: string, path: string) => {
  await page.addInitScript((t) => window.localStorage.setItem("trippr.token", t), tokens[who]!);
  await page.goto(path);
};
const invite = async (request: APIRequestContext, role: string) => (await (await request.post(`${E2E_API_URL}/trips/${tripId}/invites`, { headers: as("Group Owner"), data: { role } })).json()).token as string;
const vote = (request: APIRequestContext, who: string, id: string, data: object) => request.put(`${E2E_API_URL}/activities/${id}/vote`, { headers: as(who), data });

test.beforeAll(async ({ request }) => {
  await signIn(request, "Group Owner");
  await signIn(request, "Group Friend");
  await signIn(request, "Group Cousin");
  const trip = await (await request.post(`${E2E_API_URL}/trips`, { headers: as("Group Owner"), data: { name: "Group test", startDate: "2027-05-10", latestReturn: "2027-05-14", travellers: 3 } })).json();
  tripId = trip.id;
  const detail = await (await request.get(`${E2E_API_URL}/trips/${tripId}`, { headers: as("Group Owner") })).json();
  routeId = detail.routes[0].id;
  const view = (await (await request.post(`${E2E_API_URL}/routes/${routeId}/stops`, { headers: as("Group Owner"), data: { cityCode: "TYO", nights: 4, version: 0 } })).json()) as RouteView;
  stopId = view.stops[0]!.id;
  await request.post(`${E2E_API_URL}/invites/${await invite(request, "viewer")}/accept`, { headers: as("Group Friend") });
  await request.post(`${E2E_API_URL}/invites/${await invite(request, "viewer")}/accept`, { headers: as("Group Cousin") });
  // Ideas the group added, with pins, around the middle of Tokyo.
  const places: [string, string[], number, number][] = [
    ["Senso-ji", ["temples"], 35.7148, 139.7967],
    ["Tokyo National Museum", ["museums"], 35.7189, 139.7765],
    ["Ueno Park", ["nature"], 35.7156, 139.7745],
    ["Meiji Shrine", ["temples"], 35.6764, 139.6993],
    ["Shibuya Crossing", ["city"], 35.6595, 139.7005],
    ["Tsukiji Outer Market", ["food"], 35.6655, 139.7707],
    ["Nezu Museum", ["museums"], 35.6623, 139.7172],
    ["Tokyo Tower", ["views"], 35.6586, 139.7454],
  ];
  for (const [title, tags, lat, lon] of places) {
    const res = await request.post(`${E2E_API_URL}/activities`, { headers: as("Group Owner"), data: { tripId, cityCode: "TYO", title, tags } });
    expect(res.ok()).toBe(true);
    const idea = await res.json();
    ideas.push(idea);
    await request.patch(`${E2E_API_URL}/activities/${idea.id}/place`, { headers: as("Group Owner"), data: { lat, lon } });
  }
});

test("Trip home shows who has voted, and a poll finds dates @phone", async ({ page, request }) => {
  await vote(request, "Group Friend", ideas[0]!.id, { value: 1, strong: true });
  await open(page, "Group Owner", `/trips/${tripId}`);
  const group = page.getByTestId("decide-together");
  await expect(group.getByTestId("voter").filter({ hasText: "Group Friend" })).toContainText("Voting");
  await expect(group.getByRole("button", { name: "Remind Group Friend to vote" })).toBeVisible();
  const finish = group.getByRole("button", { name: "I've finished voting" });
  await finish.click();
  await expect(group.getByTestId("votes-done")).toHaveText("1 of 3 finished");
  await group.getByRole("button", { name: "I want to vote more" }).click();
  await expect(group.getByTestId("votes-done")).toHaveText("0 of 3 finished");

  await group.getByText("When is everyone free?").click();
  const dates = page.getByTestId("poll-dates");
  await dates.getByLabel("First day").fill("2027-05-20");
  await dates.getByLabel("Home by").fill("2027-05-24");
  await dates.getByRole("button", { name: "Add these dates" }).click();
  const option = dates.getByTestId("poll-option");
  await expect(option).toContainText(/Waiting for .*Group Friend/);
  await expect(option.getByTestId("poll-counts")).toContainText("1 yes");
  if (process.env.SHOTS) await group.screenshot({ path: `${process.env.SHOTS}/decide.png` });
  await option.getByRole("button", { name: /^Remove/ }).click();
  await expect(option).toHaveCount(0);
});

test("a private limit stays private until enough have answered", async ({ page }) => {
  await open(page, "Group Owner", `/trips/${tripId}`);
  await page.getByText("What can each person spend?").click();
  const box = page.getByTestId("budget-limit");
  await box.getByLabel("My limit (CAD)").fill("2600");
  await box.getByRole("button", { name: "Save" }).click();
  await expect(box.getByTestId("group-limit")).toContainText("1 of 3 have answered");
});

test("a must do and the one veto are used from the feed", async ({ page, request }) => {
  await open(page, "Group Owner", `/trips/${tripId}/swipe`);
  const active = page.locator('[data-testid="taste-card"][data-active]');
  await expect(active).toBeVisible();
  const first = await active.locator("h2").innerText();
  await active.getByTestId("vote-veto").click();
  await expect(page.getByTestId("swipe-status")).toContainText(`Vetoed ${first}`);
  await expect.poll(() => active.locator("h2").innerText()).not.toBe(first);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/feed.png` });
  // The second veto is refused, and the button goes back.
  const second = await active.locator("h2").innerText();
  await page.waitForTimeout(700);
  await active.getByTestId("vote-veto").click();
  await expect(page.getByText("You have used your one veto on this trip")).toBeVisible();
  const votes = await (await request.get(`${E2E_API_URL}/trips/${tripId}/votes`, { headers: as("Group Owner") })).json();
  expect(votes.mine.veto.title).toBe(first);
  expect(votes.mine.veto.title).not.toBe(second);
});

test("the votes turn into days, with reasons for what is left out, and come off again @phone", async ({ page, request }) => {
  for (const [i, a] of ideas.slice(1, 6).entries()) await vote(request, i % 2 ? "Group Owner" : "Group Friend", a.id, { value: 1 });
  await vote(request, "Group Friend", ideas[6]!.id, { value: -1 });
  // The phone run skips the feed test, so the veto is made here too. Refused, and harmless, when it is already used.
  await vote(request, "Group Owner", ideas[0]!.id, { value: -1, strong: true });
  await open(page, "Group Owner", `/trips/${tripId}/itinerary`);
  await page.getByRole("button", { name: "Plan our days" }).click();
  const panel = page.getByTestId("day-draft");
  await expect(panel.getByTestId("draft-item").first()).toBeVisible();
  const planned = await panel.getByTestId("draft-item").count();
  expect(planned).toBeGreaterThan(3);
  await panel.getByText(/voted on (isn't|aren't) in it/).click();
  await expect(panel.getByTestId("left-out").first()).toBeVisible();
  if (process.env.SHOTS) await panel.screenshot({ path: `${process.env.SHOTS}/draft.png` });
  // Nothing is written until it is used.
  const read = async () => ((await (await request.get(`${E2E_API_URL}/routes/${routeId}`, { headers: as("Group Owner") })).json()) as RouteView).stops[0]!.planned;
  expect(await read()).toEqual([]);
  await panel.getByRole("button", { name: "Use these days" }).click();
  await expect(panel).toHaveCount(0);
  await expect.poll(async () => (await read()).length).toBe(planned);
  await expect(page.getByTestId("itinerary-item").first()).toBeVisible();
  await expect(page.getByTestId("hop").first()).toContainText(/About \d+ min/);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/itinerary.png`, fullPage: true });

  // One a person changes stays when the rest comes off.
  const [kept] = await read();
  await request.put(`${E2E_API_URL}/stops/${stopId}/plans/${kept!.id}`, { headers: as("Group Owner"), data: { startTime: "15:15" } });
  await page.getByRole("button", { name: "Plan our days" }).click();
  await panel.getByRole("button", { name: "Take them off" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Take them off" }).click();
  await expect.poll(async () => (await read()).map((p) => p.id)).toEqual([kept!.id]);
  await request.delete(`${E2E_API_URL}/stops/${stopId}/plans/${kept!.id}`, { headers: as("Group Owner") });
});

test("someone with the invite votes first and joins after @phone", async ({ page, request }) => {
  const token = await invite(request, "viewer");
  await page.goto(`/invite/${token}`);
  const cards = page.getByTestId("invite-idea");
  await expect(cards.first()).toBeVisible();
  await cards.nth(0).getByRole("button", { name: "Yes" }).click();
  await cards.nth(1).getByRole("button", { name: "No" }).click();
  await expect(page.getByTestId("invite-ideas")).toContainText("2 votes so far");
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/invite.png`, fullPage: true });
  const name = `Joiner ${Date.now()}`;
  await signIn(request, name);
  await page.evaluate((t) => window.localStorage.setItem("trippr.token", t), tokens[name]!);
  await page.reload();
  await expect(page.getByTestId("invite-ideas")).toContainText("2 votes so far");
  await page.getByRole("button", { name: "Join as viewer" }).click();
  await expect(page.getByTestId("welcome-card")).toBeVisible();
  const votes = await (await request.get(`${E2E_API_URL}/trips/${tripId}/votes`, { headers: as(name) })).json();
  expect(votes.mine.votes).toBe(2);
});
