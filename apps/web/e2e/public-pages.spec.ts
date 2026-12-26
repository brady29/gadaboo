import { expect, test } from "@playwright/test";
import { E2E_API_URL as API } from "../playwright.config";

/**
 * The pages anyone can read, and the way from the homepage into a trip without an account: pick a city in the demo,
 * vote, and take the city, the dates and the liked ideas along. No model is called: the planner runs on its rules.
 */
const PAGES = [
  ["/", "Plan a group trip together"],
  ["/places", "Places for a group trip"],
  ["/places/lisbon", "Lisbon"],
  ["/guides", "Group trip planning guides"],
  ["/guides/visas-east-asia-multi-country", "Entry rules for a multi-country trip in East Asia"],
  ["/compare/agoroam", "Gadaboo and Agoroam compared"],
  ["/changelog", "What's new"],
  ["/about", "About"],
  ["/support", "Support"],
  ["/privacy", "Privacy policy"],
  ["/terms", "Terms"],
] as const;

test("every public page has a heading, a title, a canonical address, structured data and a Markdown copy", async ({ page, request }) => {
  test.setTimeout(180_000);
  const titles = new Set<string>();
  for (const [path, heading] of PAGES) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1, name: heading, exact: true })).toBeVisible();
    await expect(page.getByTestId("public-footer")).toBeAttached();
    const canonical = await page.locator('link[rel="canonical"]').getAttribute("href");
    expect(new URL(canonical!).pathname).toBe(path);
    // As the server sent it, before the browser's own title.
    const html = await (await request.get(path)).text();
    titles.add(/<title>([^<]*)<\/title>/.exec(html)![1]!);
    expect(html).toContain("application/ld+json");
    const copy = await request.get(path === "/" ? "/index.md" : `${path}.md`);
    expect(copy.status(), path).toBe(200);
    expect(copy.headers()["content-type"]).toContain("text/markdown");
    expect(await copy.text()).toMatch(/^# /);
  }
  expect(titles.size).toBe(PAGES.length);
});

test("robots, the sitemap and llms.txt point at the public pages only", async ({ request }) => {
  const robots = await (await request.get("/robots.txt")).text();
  for (const path of ["/trips/", "/invite/", "/me", "/admin", "/inbox"]) expect(robots).toContain(`Disallow: ${path}`);
  expect(robots).toContain("Allow: /trips/popular");
  const sitemap = await (await request.get("/sitemap.xml")).text();
  expect(sitemap).toContain("/places/lisbon</loc>");
  expect(sitemap).not.toContain("/invite");
  const llms = await (await request.get("/llms.txt")).text();
  expect(llms).toContain("/guides/group-trip-budget.md");
  expect((await request.get("/places/nowhere")).status()).toBe(404);
  expect((await request.get("/nowhere.md")).status()).toBe(404);
});

test("a visitor plans days in a city of their own, then starts the trip with no account, votes and all", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/");
  await expect(page.getByTestId("welcome-price")).toContainText("no account needed");
  const demo = page.getByTestId("city-demo");
  await demo.getByRole("combobox", { name: "City" }).fill("Kyo");
  await demo.getByRole("option", { name: /Kyoto/ }).click();
  const ideas = demo.getByTestId("demo-idea");
  await expect(ideas.first()).toBeVisible();
  const votes = ideas.getByRole("button", { name: /^Vote for / });
  const liked = (await votes.nth(0).getAttribute("aria-label"))!.replace("Vote for ", "");
  await votes.nth(0).click();
  await votes.nth(1).click();
  await expect(demo.getByTestId("demo-plan")).toContainText(liked);
  await demo.getByTestId("demo-plan-trip").click();

  await expect(page.getByTestId("signup-summary")).toContainText("Kyoto");
  await expect(page.getByTestId("signup-summary")).toContainText("2 liked ideas");
  await page.getByTestId("plan-a-trip").click();
  await expect(page).toHaveURL(/\/trips\/[^/]+\/setup$/, { timeout: 20_000 });
  await expect(page.getByTestId("setup-result")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId("setup-stops")).toContainText("Kyoto");

  // The liked ideas are on the trip, with this person's vote.
  const tripId = /\/trips\/([^/]+)\/setup$/.exec(page.url())![1]!;
  await expect
    .poll(
      () =>
        page.evaluate(
          async ([id, api, title]) => {
            const res = await fetch(`${api}/trips/${id}/activities`, { headers: { authorization: `Bearer ${localStorage.getItem("trippr.token")}` } });
            const all = (await res.json()) as { title: string; myVote?: number | null }[];
            return all.find((a) => a.title === title)?.myVote ?? null;
          },
          [tripId, API, liked] as const,
        ),
      { timeout: 30_000 },
    )
    .toBe(1);
});

test("a city's page starts a trip there @phone", async ({ page }) => {
  await page.goto("/places/porto");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await page.getByTestId("plan-city").click();
  await expect(page.getByTestId("signup-step-1")).toBeVisible();
  await page.getByRole("button", { name: "Next: where to" }).click();
  await expect(page.getByTestId("signup-step-2")).toContainText("Porto");
});

test("a described trip goes to be read, and comes back with why when nothing can read it", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Describe your trip").fill("Ten days in Portugal for 6 friends: Lisbon and Porto");
  await page.getByRole("button", { name: "Plan this", exact: true }).click();
  await expect(page).toHaveURL(/\/start$/);
  // Signed in as a guest by now, with the words still there, whether or not something could read them.
  await expect(page.getByText("You're planning as a guest.")).toBeVisible();
  await expect(page.getByTestId("seed-text")).toHaveValue(/Lisbon and Porto/);
  await expect(page.getByRole("form", { name: "Start from a link or a screenshot" })).toContainText(/couldn't|can't|No places|isn't|didn't/i);
});
