import { test, expect } from "@playwright/test";
import { HEIGHT, seasonSlug } from "./support/layout";

// The back link at the top of the game, team and player pages, read with the live data.
const API = "http://localhost:3000/api/seasons";

async function liveSeason(page) {
  await page.setViewportSize({ width: 1280, height: HEIGHT });
  const slug = await seasonSlug(page);
  const { seasons } = await (await page.request.get(API)).json();
  const code = seasons.map((season) => season.seasonCode).find((seasonCode) => seasonCode.endsWith(slug));
  return { slug, code };
}

const back = (page, section) => page.getByRole("link", { name: `Back to ${section}`, exact: true });

test("a game's back link returns to the Games list on that game's round", async ({ page }) => {
  const { slug, code } = await liveSeason(page);
  const { games } = await (await page.request.get(`${API}/${code}/games?limit=100`)).json();
  const game = games.find((entry) => entry.played && entry.roundNumber && entry.phaseCode) ?? games[0];
  const listPath = `/${slug}/games?phase=${game.phaseCode}&round=${game.roundNumber}`;

  await page.goto(`/${slug}/games/${game.gameCode}`);
  const link = back(page, "Games");
  await expect(link).toBeVisible({ timeout: 30_000 });
  await expect(link).toHaveAttribute("href", listPath);
  await expect(link).toContainText("Games");

  await link.click();
  await expect(page).toHaveURL((url) => url.pathname + url.search === listPath);
  await expect(page.locator(`.fixture-card[href$="-${game.gameCode}"]`)).toBeVisible({ timeout: 30_000 });
});

test("the not-found states keep the back link", async ({ page }) => {
  const { slug } = await liveSeason(page);
  await page.route("**/api/seasons/*/games/999999", (route) => route.fulfill({ status: 404, json: { error: "Not found" } }));
  await page.route("**/api/seasons/*/teams/ZZZZ", (route) => route.fulfill({ status: 404, json: { error: "Not found" } }));
  await page.route("**/api/seasons/*/players/zzzz", (route) => route.fulfill({ status: 404, json: { error: "Not found" } }));

  for (const [path, message, section] of [
    ["games/999999", "Game not found.", "Games"],
    ["teams/ZZZZ", "Team not found.", "Teams"],
    ["players/zzzz", "Player not found.", "Players"],
  ]) {
    await page.goto(`/${slug}/${path}`);
    await expect(page.getByText(message)).toBeVisible({ timeout: 30_000 });
    await expect(back(page, section)).toBeVisible();
    await expect(back(page, section)).toHaveAttribute("href", `/${slug}/${section.toLowerCase()}`);
  }
});

test("a missing game offers the season schedule inline on phones", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/2025/games/999999");
  const link = page.getByRole("link", { name: "Browse all games for 2025-26" });
  await expect(link).toHaveAttribute("href", "/2025/games");
  await link.click();
  await expect(page).toHaveURL((url) => url.pathname === "/2025/games");
});
