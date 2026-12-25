import { expect, type Page } from "@playwright/test";

/**
 * Answers the questions a new trip is made from (components/trip-questions), from the first one up to the button on
 * the last, which is left for the test to press: "Last: your account" signed out, "Draft our route" signed in.
 */
export async function answerQuestions(
  page: Page,
  { home, places, start, homeBy, people, comfort = {} }: { home?: string; places: string[]; start?: string; homeBy?: string; people?: number; comfort?: Record<string, string> },
) {
  if (home) {
    const based = page.getByRole("combobox", { name: "Based out of" });
    await based.fill(home);
    await page.getByRole("option", { name: new RegExp(home) }).first().click();
  }
  await page.getByRole("button", { name: "Next: where to" }).click();
  const where = page.getByRole("combobox", { name: "Places the group wants to go" });
  for (const place of places) {
    await where.fill(place);
    await page.getByRole("option", { name: new RegExp(place) }).first().click();
  }
  await expect(page.getByRole("list", { name: "Places picked" }).getByRole("listitem")).toHaveCount(places.length);
  await page.getByRole("button", { name: "Next: dates" }).click();
  if (start) await page.getByLabel("Leaving on").fill(start);
  if (homeBy) await page.getByLabel("Home by").fill(homeBy);
  await page.getByRole("button", { name: "Next: who's coming" }).click();
  for (let n = 2; n < (people ?? 2); n++) await page.getByRole("button", { name: "One more" }).click();
  await page.getByRole("button", { name: "Next: comfort" }).click();
  for (const [label, level] of Object.entries(comfort)) await page.getByLabel(label).fill(level);
}
