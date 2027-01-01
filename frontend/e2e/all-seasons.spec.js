import { test, expect } from "@playwright/test";
import { mockLayoutImages } from "./support/layout";

const API = "http://localhost:3000/api";
const TIMEOUT = 30_000;

test.beforeAll(async ({ request }) => {
  expect((await (await request.get(`${API}/health`)).json()).target).toBe("local");
});

// A page that renders must not fall into the error boundary, show a load error, or log a script error.
function watchErrors(page) {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error" && !/Failed to load resource/.test(message.text())) errors.push(message.text().slice(0, 200));
  });
  return errors;
}

async function expectNoError(page, errors, where) {
  await expect(page.getByText("Something went wrong on this page.")).toHaveCount(0);
  await expect(page.getByText(/^Could not load/)).toHaveCount(0);
  expect(errors, where).toEqual([]);
}

test.beforeEach(async ({ page }) => {
  await mockLayoutImages(page);
});

test.describe("URL state and the season switcher", () => {
  test("an unknown phase, group or stage falls back without an error", async ({ page }) => {
    const errors = watchErrors(page);
    for (const path of ["/2012/standings?phase=XX", "/2012/standings?phase=TS&group=Z", "/2000/games?phase=PO&stage=nope", "/2005/games?phase=RS&round=999"]) {
      await page.goto(path);
      await expect(page.locator("main h1, main h2").first()).toBeVisible({ timeout: TIMEOUT });
      await page.waitForLoadState("networkidle");
      await expectNoError(page, errors, path);
    }
  });

  test("the season switcher keeps the page and lists exactly the loaded seasons", async ({ page, request }) => {
    const { seasons } = await (await request.get(`${API}/seasons`)).json();
    const years = seasons.map(({ seasonCode }) => seasonCode.slice(1)).sort();
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/2012/postseason");
    await expect(page.getByText(/are the champions/)).toBeVisible({ timeout: TIMEOUT });
    const options = await page.getByLabel("Selected season").first().locator("option").evaluateAll(nodes => nodes.map(node => node.value));
    expect(options.sort()).toEqual(years);
    await page.getByLabel("Selected season").first().selectOption("2005");
    await expect(page).toHaveURL(/\/2005\/postseason$/);
    await expect(page.getByText(/are the champions/)).toBeVisible({ timeout: TIMEOUT });
  });
});
