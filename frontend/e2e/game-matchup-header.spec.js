import { test, expect } from "@playwright/test";
import { SEASON, mockGameApi } from "./support/game-fixtures";
import { HEIGHT } from "./support/layout";

const crest = "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='10' height='10'/>";
const PAN = { name: "Panathinaikos AKTOR Athens", abbreviatedName: "Panathinaikos", clubCode: "A", tvCode: "PAO", crestUrl: crest };
const FBT = { name: "Fenerbahce Beko Istanbul", abbreviatedName: "Fenerbahce", clubCode: "B", tvCode: "FBT", crestUrl: crest };
const STANDINGS = { round: 38, standings: [{ clubCode: "A", clubTvCode: "PAO", basic: { position: 1 } }, { clubCode: "B", clubTvCode: "FBT", basic: { position: 2 } }] };

async function openGame(page, { game = {}, standings = STANDINGS, standingsStatus = 200 } = {}) {
  await mockGameApi(page);
  await page.route(`**/api/seasons/${SEASON}/phases/RS/standings**`, (route) =>
    route.fulfill({ status: standingsStatus, json: standingsStatus === 200 ? standings : { error: "Mocked failure" } }),
  );
  await page.route(`**/api/seasons/${SEASON}/games/1`, (route) =>
    route.fulfill({
      json: {
        game: {
          gameCode: 1,
          played: true,
          phaseCode: "RS",
          phaseName: "Regular season",
          roundNumber: 12,
          scheduledAt: "2025-01-01T18:00:00Z",
          localTeam: PAN,
          roadTeam: FBT,
          localScore: 112,
          roadScore: 101,
          ...game,
        },
      },
    }),
  );
  await page.setViewportSize({ width: 1280, height: HEIGHT });
  await page.goto(`/${SEASON}/games/1`);
  await expect(page.getByRole("heading", { level: 1 })).toBeAttached();
  return page.locator("main h1").locator("xpath=ancestor::section[1]");
}

test("a played regular-season game shows both short names and positions, the score and the round and date", async ({ page }) => {
  const header = await openGame(page);
  const codes = header.locator("p.font-bold");
  await expect(codes).toHaveCount(2);
  await expect(codes.nth(0)).toContainText("Panathinaikos");
  await expect(codes.nth(1)).toContainText("Fenerbahce");
  await expect(header.getByText("(1)")).toBeVisible();
  await expect(header.getByText("(2)")).toBeVisible();
  await expect(codes.nth(0).locator(".sr-only")).toHaveText(", league position 1");
  await expect(header.locator("p.stat-value")).toHaveText("112 - 101");
  await expect(header.getByText("Final", { exact: true })).toBeVisible();
  await expect(header.locator("p.muted").last()).toHaveText(/^Round 12 · .*2025$/);

  // The home club is on the left, the road club on the right, and the winner's name is in the primary colour.
  const [home, road] = await Promise.all([codes.nth(0).boundingBox(), codes.nth(1).boundingBox()]);
  expect(home.x).toBeLessThan(road.x);
  await expect(codes.nth(0)).toHaveClass(/text-primary/);
  await expect(codes.nth(1)).not.toHaveClass(/text-primary/);
  await expect(codes.nth(0)).toHaveAttribute("title", "Panathinaikos AKTOR Athens");
});

test("each club's crest and name open its team page, and a side to be set is not a link", async ({ page }) => {
  const header = await openGame(page);
  await expect(header.getByRole("link")).toHaveCount(3);
  await expect(header.getByRole("link", { name: "Compare these teams this season" })).toHaveAttribute("href", /\/compare\?/);
  const links = header.locator('a[href*="/teams/"]');
  await expect(links).toHaveCount(2);
  await expect(links.nth(0)).toHaveAttribute("href", `/${SEASON}/teams/panathinaikos-aktor-athens-a`);
  await expect(links.nth(0)).toContainText("Panathinaikos");
  await expect(links.nth(0).locator("img")).toHaveCount(1);
  await expect(links.nth(1)).toContainText("Fenerbahce");
  await links.nth(1).click();
  await expect(page).toHaveURL(new RegExp(`/${SEASON}/teams/`));

  await page.unroute(`**/api/seasons/${SEASON}/games/1`);
  await page.route(`**/api/seasons/${SEASON}/games/1`, (route) =>
    route.fulfill({ json: { game: { gameCode: 1, played: false, phaseCode: "RS", phaseName: "Regular season", roundNumber: 5, scheduledAt: null, localTeam: PAN, roadTeam: null, localScore: null, roadScore: null } } }),
  );
  await page.goto(`/${SEASON}/games/1`);
  const pending = page.locator("main h1").locator("xpath=ancestor::section[1]");
  await expect(pending.locator("p.font-bold").nth(1)).toHaveText("TBD");
  await expect(pending.getByRole("link")).toHaveCount(1);
});

test("a club without a TV code shows its abbreviated name then its club code, and a side to be set shows TBD", async ({ page }) => {
  let header = await openGame(page, {
    game: { localTeam: { ...PAN, tvCode: undefined, crestUrl: null }, roadTeam: { name: null, abbreviatedName: null, clubCode: "ZZZ", crestUrl: null } },
  });
  const codes = header.locator("p.font-bold");
  await expect(codes.nth(0)).toContainText("Panathinaikos");
  await page.setViewportSize({ width: 320, height: HEIGHT });
  await expect(codes.nth(0)).toBeVisible();
  expect(await codes.nth(0).evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await expect(codes.nth(1)).toContainText("ZZZ");

  await page.unroute(`**/api/seasons/${SEASON}/games/1`);
  await page.route(`**/api/seasons/${SEASON}/games/1`, (route) =>
    route.fulfill({ json: { game: { gameCode: 1, played: false, phaseCode: "RS", phaseName: "Regular season", roundNumber: 5, scheduledAt: null, localTeam: PAN, roadTeam: null, localScore: null, roadScore: null } } }),
  );
  await page.reload();
  header = page.locator("main h1").locator("xpath=ancestor::section[1]");
  await expect(header.locator("p.font-bold").nth(1)).toHaveText("TBD");
  await expect(header.locator("p.stat-value")).toHaveText("TBD");
  await expect(header.locator("p.muted").last()).toHaveText("Round 5 · TBD");
});

test("no brackets and no alert when the standings fail, list no such club, or the game is not a regular-season game", async ({ page }) => {
  let header = await openGame(page, { standingsStatus: 500 });
  await expect(header.locator("p.font-bold").first()).toContainText("Panathinaikos");
  await expect(header.getByText(/^\(\d+\)$/)).toHaveCount(0);
  await expect(page.getByRole("alert")).toHaveCount(0);

  await page.unroute(`**/api/seasons/${SEASON}/phases/RS/standings**`);
  await page.route(`**/api/seasons/${SEASON}/phases/RS/standings**`, (route) => route.fulfill({ json: { round: 38, standings: [{ clubCode: "Z", basic: { position: 3 } }] } }));
  await page.reload();
  header = page.locator("main h1").locator("xpath=ancestor::section[1]");
  await expect(header.locator("p.font-bold").first()).toContainText("Panathinaikos");
  await expect(header.getByText(/^\(\d+\)$/)).toHaveCount(0);

  await page.unroute(`**/api/seasons/${SEASON}/games/1`);
  await page.route(`**/api/seasons/${SEASON}/games/1`, (route) =>
    route.fulfill({ json: { game: { gameCode: 1, played: true, phaseCode: "PO", phaseName: "Playoffs", roundNumber: 2, scheduledAt: "2025-05-01T18:00:00Z", localTeam: PAN, roadTeam: FBT, localScore: 80, roadScore: 70 } } }),
  );
  await page.route(`**/api/seasons/${SEASON}/phases/RS/standings**`, (route) => route.fulfill({ json: STANDINGS }));
  await page.reload();
  header = page.locator("main h1").locator("xpath=ancestor::section[1]");
  await expect(header.locator("p.font-bold").first()).toContainText("Panathinaikos");
  await expect(header.getByText(/^\(\d+\)$/)).toHaveCount(0);
  await expect(page.getByRole("alert")).toHaveCount(0);
});
