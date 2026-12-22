import { test, expect } from "@playwright/test";
import { HEIGHT, seasonSlug } from "./support/layout";

// The player page's hero and Overview tab. The player's fields are patched into the live responses and the rest is the live data.
const PLAYER = /\/api\/seasons\/[^/]+\/players\/[^/]+$/;
const REGISTRATIONS = /\/api\/seasons\/[^/]+\/players\/[^/]+\/registrations$/;
const LEADERBOARD = /\/api\/seasons\/[^/]+\/season-stats/;

// Answers a request with the live response after `patch` has changed its JSON.
async function patched(page, pattern, patch) {
  await page.route(pattern, async (route) => {
    const response = await route.fetch();
    const json = await response.json();
    patch(json);
    await route.fulfill({ response, json });
  });
}

// The first player of the Players list, and the way to that player's page.
async function firstPlayer(page) {
  await page.setViewportSize({ width: 1280, height: HEIGHT });
  const slug = await seasonSlug(page);
  await page.goto(`/${slug}/players`);
  const link = page.locator('main a[href*="/players/"]').first();
  await expect(link).toBeVisible({ timeout: 30_000 });
  return { slug, href: await link.getAttribute("href") };
}

// The hero fills in as two more requests land: the player's registrations replace the club the page first shows from the player's
// own record (a different chip), and the season totals add the facts. Wait for both.
async function openPlayer(page, href) {
  const registrations = page.waitForResponse((response) => REGISTRATIONS.test(response.url()), { timeout: 30_000 });
  await page.goto(href);
  await expect(page.getByRole("tab", { name: "Overview" })).toBeVisible({ timeout: 30_000 });
  await registrations;
  await expect(page.locator("section.panel", { has: page.locator("h1") }).first().getByText("Games", { exact: true })).toBeVisible({ timeout: 30_000 });
}

const hero = (page) => page.locator("main section.panel").first();

test("the hero shows the weight and the birth date under the age", async ({ page }) => {
  const { href } = await firstPlayer(page);
  await patched(page, PLAYER, (json) => {
    Object.assign(json.player, { weightKg: 95, birthDate: "1995-12-15" });
  });
  await openPlayer(page, href);
  const weight = hero(page).locator("div", { has: page.getByText("Weight", { exact: true }) }).last();
  await expect(weight).toContainText("95 kg");
  // The date as written, never the day before (a bare date read as UTC midnight would be the 14th west of UTC).
  const age = hero(page).locator("div", { has: page.getByText("Age", { exact: true }) }).last();
  await expect(age).toContainText(/born .*15.*1995|born .*1995.*15/);
});

test("the profile shows the six percentiles as bars with their values", async ({ page }) => {
  const { href } = await firstPlayer(page);
  await openPlayer(page, href);
  const bars = page.getByRole("list", { name: "Percentiles" }).locator("li");
  await expect(bars).toHaveCount(6, { timeout: 30_000 });
  await expect(bars.first()).toContainText(/^Scoring\s*[\d.]+ pts/);
  await expect(bars.last()).toContainText(/Shooting\s*[\d.]+% TS/);
  // A ranked player has a percentile on every bar.
  for (const text of await bars.allTextContents()) expect(text).toMatch(/\d+(st|nd|rd|th)$/);
});

test("a player who can't be ranked yet has no empty profile panel: recent form takes the row", async ({ page }) => {
  const { href } = await firstPlayer(page);
  // Nobody meets the games minimum, so nobody has a percentile.
  await patched(page, LEADERBOARD, (json) => {
    for (const player of json.players ?? []) player.qualified = false;
  });
  await openPlayer(page, href);
  await expect(page.getByText("Recent form")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Not ranked yet:")).toBeVisible();
  await expect(page.getByText("PERCENTILE 0-100")).toHaveCount(0);
  await expect(page.locator("#player-detail-panel canvas")).toHaveCount(0);
});

test("a player the API does not know shows the not-found page", async ({ page }) => {
  const { href } = await firstPlayer(page);
  await page.route(PLAYER, (route) => route.fulfill({ status: 404, json: { error: "Not found" } }));
  await page.goto(href);
  await expect(page.getByText("Player not found.")).toBeVisible({ timeout: 30_000 });
});

test("a box score opens the player's phase and Overview switches the sample and form together", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: HEIGHT });
  await page.goto("/2025/games/406");
  await page.getByRole("tab", { name: "Box score", exact: true }).click();
  await page.getByRole("link", { name: /Vezenkov/i }).first().click();
  const phase = page.getByLabel("Player phase");
  const points = page.getByRole("region", { name: "Season line" }).getByTitle("Points per game");
  const form = page.getByRole("region", { name: "Profile and form" }).locator("ol li");
  await expect(page).toHaveURL(/phase=FF/);
  await expect(phase).toHaveValue("FF");
  await expect(page.getByText("Per game · 2 games")).toBeVisible();
  await expect(points).toContainText("14.0");
  await expect(form).toHaveCount(2);
  await page.reload();
  await expect(phase).toHaveValue("FF");
  await phase.selectOption("RS");
  await expect(page).toHaveURL(/phase=RS/);
  await expect(page.getByText("Per game · 34 games")).toBeVisible();
  await expect(points).toContainText("19.4");
  await expect(form).toHaveCount(10);
});

for (const photo of ["missing", "failed", "loaded"]) {
  test(`profile portrait layout when the photo is ${photo}`, async ({ page }) => {
    const { href } = await firstPlayer(page);
    const imageUrl = photo === "missing" ? null : "/test-portrait.svg";
    await patched(page, PLAYER, ({ player }) => Object.assign(player, { name: "Jones, Carlik", imageUrl }));
    await patched(page, LEADERBOARD, ({ players }) => {
      for (const row of players) row.playerImageUrl = null;
    });
    await page.route("**/test-portrait.svg", route => photo === "failed" ? route.abort() : route.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="144" height="180"><rect width="144" height="180" /></svg>',
    }));
    await openPlayer(page, href);
    const initials = hero(page).getByText("CJ", { exact: true });
    const image = hero(page).locator('img[src="/test-portrait.svg"]');
    for (const width of [320, 1280]) {
      await page.setViewportSize({ width, height: HEIGHT });
      if (photo === "loaded") {
        await expect(image).toHaveCSS("width", width === 320 ? "144px" : "176px");
        await expect(initials).toHaveCount(0);
      } else {
        await expect(initials).toHaveCSS("height", width === 320 ? "56px" : "80px");
        await expect(image).toHaveCount(0);
      }
      await expect(hero(page).getByRole("heading", { level: 1 })).toContainText("Jones");
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
  });
}
