import { expect, test } from "@playwright/test";
import { answerQuestions } from "./plan";

/**
 * Guests (spec feature 2): answer the questions on the welcome page, go on without an account to the trip that is
 * already being planned, then sign up (local sign-in here) and keep it.
 */
test.describe.configure({ mode: "serial" });

test("a guest plans a trip, gets a draft, and keeps it by signing up", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("welcome-start").click();
  await answerQuestions(page, { places: ["Tokyo"], start: "2027-04-01", homeBy: "2027-04-05" });
  await page.getByRole("button", { name: "Last: your account" }).click();
  await page.getByTestId("plan-a-trip").click();

  await expect(page).toHaveURL(/\/setup$/, { timeout: 20_000 });
  await expect(page.getByTestId("guest-banner")).toContainText("planning as a guest");
  await expect(page.getByTestId("setup-result")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId("setup-stops")).toContainText("Tokyo");

  // Signing up keeps the trip.
  await page.getByTestId("guest-sign-up").click();
  const sheet = page.getByTestId("sign-up-sheet");
  await expect(sheet).toBeVisible();
  await sheet.getByLabel("Your name (local sign-in)").fill("E2E Guest Claimer");
  await sheet.getByTestId("sign-up-local").click();
  await expect(page.getByTestId("guest-banner")).toHaveCount(0);

  await page.goto("/");
  await expect(page.getByTestId("next-departure").filter({ hasText: "Tokyo trip" })).toBeVisible();
  await expect(page.getByTestId("next-departure").filter({ hasText: "Tokyo trip" })).toContainText("owner");

  // It opens with the mouse resting on the card's bottom edge, which lifts away from the pointer.
  const card = page.getByTestId("next-departure").filter({ hasText: "Tokyo trip" });
  await card.scrollIntoViewIfNeeded();
  const box = (await card.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height - 1);
  await card.getByTestId("open-trip").click();
  await expect(page).toHaveURL(/\/trips\/[^/]+$/);
});

test("a guest is asked to sign up before inviting anyone", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("welcome-start").click();
  await answerQuestions(page, { places: ["Osaka"], start: "2027-05-01" });
  await page.getByRole("button", { name: "Last: your account" }).click();
  await page.getByTestId("plan-a-trip").click();
  await expect(page.getByTestId("setup-result")).toBeVisible({ timeout: 60_000 });
  await page.goto(page.url().replace(/\/setup$/, ""));

  await page.getByRole("button", { name: "Create link" }).click();
  const sheet = page.getByTestId("sign-up-sheet");
  await expect(sheet).toContainText("Sign up to keep this trip");
  await sheet.getByRole("button", { name: "Not now" }).click();
  await expect(sheet).toHaveCount(0);
});
