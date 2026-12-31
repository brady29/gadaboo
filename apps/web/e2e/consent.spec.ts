import { expect, test } from "@playwright/test";
import { E2E_API_URL } from "../playwright.config";

/** What the app asks before it keeps or loads something: the terms, and food notes. Clips are in swipe-media.spec.ts. */

const login = async (request: import("@playwright/test").APIRequestContext, name: string) =>
  ((await (await request.post(`${E2E_API_URL}/auth/dev-login`, { data: { name } })).json()) as { token: string }).token;

test("someone who hasn't agreed is asked before the app opens, and only once", async ({ page, request }, info) => {
  const token = await login(request, `Agree ${info.project.name}`);
  await page.addInitScript((t) => window.localStorage.setItem("trippr.token", t), token);
  // The local sign-in counts as agreed; a real account starts like this.
  let agreed = false;
  await page.route(`${E2E_API_URL}/me`, async (route) => {
    const res = await route.fetch();
    await route.fulfill({ response: res, json: { ...(await res.json()), ...(agreed ? {} : { agreedVersion: null }) } });
  });
  page.on("response", (r) => {
    if (r.url().endsWith("/me/agreement") && r.request().method() === "POST" && r.ok()) agreed = true;
  });
  await page.goto("/");
  await expect(page.getByTestId("agreement")).toBeVisible();
  await expect(page.getByTestId("agreement-continue")).toBeDisabled();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/agreement-${info.project.name}.png` });
  // The pages being agreed to can be read first.
  await page.goto("/privacy");
  await expect(page.getByRole("heading", { level: 1, name: "Privacy policy" })).toBeVisible();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/privacy-${info.project.name}.png`, fullPage: true });
  await page.goto("/me");
  await expect(page.getByTestId("agreement")).toBeVisible();
  await page.getByTestId("agreement-check").check();
  await page.getByTestId("agreement-continue").click();
  await expect(page.getByTestId("privacy-choices")).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("privacy-choices")).toBeVisible();
  await expect(page.getByTestId("agreement")).toHaveCount(0);
});

test("food notes can be deleted, and clips turned on and off, from the account page", async ({ page, request }, info) => {
  const token = await login(request, `Choices ${info.project.name}`);
  const headers = { authorization: `Bearer ${token}` };
  await request.put(`${E2E_API_URL}/me/taste`, { headers, data: { tags: ["food"], allergies: "peanuts", foodConsent: true } });
  await page.addInitScript((t) => window.localStorage.setItem("trippr.token", t), token);
  await page.goto("/me");
  const choices = page.getByTestId("privacy-choices");
  if (process.env.SHOTS) await choices.screenshot({ path: `${process.env.SHOTS}/choices-${info.project.name}.png` });
  await choices.getByTestId("choice-clips").click();
  await expect(choices.getByTestId("choice-clips")).toHaveText("Turn off");
  await choices.getByTestId("choice-food").click();
  await expect(choices.getByTestId("choice-food")).toHaveCount(0);
  const taste = (await (await request.get(`${E2E_API_URL}/me/taste`, { headers })).json()).taste;
  expect(taste).toMatchObject({ tags: ["food"], allergies: "", foodConsent: false });
});
