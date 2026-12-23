import { test, expect } from "@playwright/test";
import { seasonSlug } from "./support/layout";

const API = "http://localhost:3000/api";

test.use({ timezoneId: "Europe/Belgrade", viewport: { width: 1024, height: 800 } });

const sections = (page) => page.getByRole("navigation", { name: "Sections" });

test.beforeEach(async ({ request, page }) => {
  expect((await (await request.get(`${API}/health`)).json()).target).toBe("local");
  await page.route("**/api/live**", route => route.abort());
});

test("unmocked browser requests opt out of collection before game selection", async ({ page }) => {
  await page.unroute("**/api/live**");
  // An invalid selection is safe even if the browser marker is accidentally removed.
  await page.goto("/privacy");
  const denied = page.waitForResponse(r => r.url() === API + "/live/games/2026/0/events" && r.request().method() === "GET");
  const status = await page.evaluate(async api => {
    const stream = new EventSource(api + "/live/games/2026/0/events");
    stream.onerror = () => stream.close();
    return (await fetch(api + "/live/games?season=2026&games=0")).status;
  }, API);
  expect(status).toBe(403);
  expect((await denied).status()).toBe(403);
});

test("retired handoff paths return API misses while native status remains available", async ({ request }) => {
  for (const path of ["/live", "/live/status"]) {
    const response = await request.get(API + path, { maxRedirects: 0 });
    expect(response.status()).toBe(404);
    expect(await response.text()).not.toMatch(/"url"|"ready"|id="root"/);
  }
  const status = await request.get(API + "/live/collection");
  expect(status.ok()).toBe(true);
  expect(status.headers()["cache-control"]).toContain("no-store");
  expect(await status.json()).toEqual({ status: expect.any(String) });
});

test("the Live tab is second for the current season and absent for an older one", async ({ page }) => {
  const slug = await seasonSlug(page);
  await expect(sections(page).getByRole("link")).toHaveCount(11);
  await expect(sections(page).getByRole("link").nth(1)).toHaveText("Live");

  await page.goto(`/${Number(slug) - 1}/home`);
  await expect(sections(page).getByRole("link")).toHaveCount(10);
  await expect(sections(page).getByRole("link", { name: "Live", exact: true })).toHaveCount(0);
});

test("an older season's Live address goes to the current season's", async ({ page }) => {
  const slug = await seasonSlug(page);
  await page.goto(`/${Number(slug) - 1}/live`);
  await expect(page).toHaveURL(new RegExp(`/${slug}/live$`));
});
