import { expect, test, type Page } from "@playwright/test";
import { E2E_API_URL, E2E_OWNER_INVITE } from "../playwright.config";

/**
 * A browser that can't draw maps (WebGL switched off, or blocked by the device): the Route page used to become "This
 * page couldn't load". Each check runs with WebGL too, so a change that lost the map everywhere would not pass.
 */
test.describe.configure({ mode: "serial" });

let token = "";

test.beforeAll(async ({ request }) => {
  const login = await request.post(`${E2E_API_URL}/auth/dev-login`, { data: { name: "E2E Owner" } });
  token = (await login.json()).token;
  const accept = await request.post(`${E2E_API_URL}/invites/${E2E_OWNER_INVITE}/accept`, { headers: { authorization: `Bearer ${token}` } });
  expect([200, 404]).toContain(accept.status());
});

test.beforeEach(async ({ page }) => {
  await page.addInitScript((t) => {
    window.localStorage.setItem("trippr.token", t);
    window.localStorage.setItem("trippr.stopView", "list");
  }, token);
});

/** The browser says it has no WebGL; every other kind of canvas still works. */
const withoutWebgl = (page: Page) =>
  page.addInitScript(() => {
    const real = HTMLCanvasElement.prototype.getContext as (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) => unknown;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
      return /webgl/.test(kind) ? null : real.call(this, kind, ...rest);
    } as typeof HTMLCanvasElement.prototype.getContext;
  });

const errorsOn = (page: Page) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  return errors;
};

/** Opens the pin editor on an Idea and gives it a place by hand, so there is a pin to show. */
async function pinAnIdea(page: Page) {
  await page.goto("/trips/asia-2027/library");
  await page.getByRole("combobox", { name: "Filter by city" }).selectOption("SEL");
  const item = page.getByTestId("activity-item").first();
  await item.getByRole("button", { name: /^More for / }).click();
  await item.getByRole("menuitem", { name: /on the map$/ }).click();
  const editor = item.getByTestId("place-editor");
  await editor.getByRole("textbox", { name: /Pin location/ }).fill("37.5512, 126.9882");
  await editor.getByRole("button", { name: "Set pin" }).click();
  await expect(editor.getByTestId("place-status")).toHaveText("Pinned by hand");
  return editor;
}

test("with WebGL, the Route page and the pin editor draw their maps", async ({ page }) => {
  const errors = errorsOn(page);
  await page.goto("/trips/asia-2027/routes/route-main");
  const picture = page.getByRole("region", { name: "Route picture" });
  await expect(picture.locator("canvas.maplibregl-canvas")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId("map-unavailable")).toHaveCount(0);

  const editor = await pinAnIdea(page);
  await expect(editor.locator("canvas.maplibregl-canvas")).toBeVisible({ timeout: 20_000 });
  await expect(editor.getByTestId("place-map-unavailable")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("without WebGL, the Route page still works and shows the route as a line", async ({ page }) => {
  const errors = errorsOn(page);
  await withoutWebgl(page);
  await page.goto("/trips/asia-2027/routes/route-main");
  await expect(page.getByTestId("map-unavailable")).toHaveText("This browser can't draw the map, so here's the route as a line.", { timeout: 20_000 });
  await expect(page.getByTestId("line-map").getByTestId("line-station").first()).toBeVisible();
  await expect(page.getByTestId("stop-card").first()).toBeVisible();
  // Standing in for the map is not a choice: a browser that can draw it still opens on it.
  expect(await page.evaluate(() => window.localStorage.getItem("trippr.mapView"))).toBeNull();
  await expect(page.getByTestId("view-map")).toHaveAttribute("aria-selected", "true");
  expect(errors).toEqual([]);
});

test("without WebGL, an Idea's pin can still be moved with a link or coordinates", async ({ page }) => {
  const errors = errorsOn(page);
  await withoutWebgl(page);
  const editor = await pinAnIdea(page);
  await expect(editor.getByTestId("place-map-unavailable")).toBeVisible({ timeout: 20_000 });
  const box = editor.getByRole("textbox", { name: /Pin location/ });
  await box.fill("37.5663, 126.9779");
  await editor.getByRole("button", { name: "Set pin" }).click();
  // The box empties once the pin is saved.
  await expect(box).toHaveValue("");
  expect(errors).toEqual([]);
});
