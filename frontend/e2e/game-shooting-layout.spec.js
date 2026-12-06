import { test, expect } from "@playwright/test";
import { SEASON, mockGameApi, shot } from "./support/game-fixtures";
import { HEIGHT } from "./support/layout";

const crest = "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='10' height='10'/>";
const PAN = { name: "Panathinaikos AKTOR Athens", abbreviatedName: "Panathinaikos", clubCode: "A", tvCode: "PAO", crestUrl: crest };
const CZV = { name: "Crvena Zvezda Meridianbet Belgrade", abbreviatedName: "Crvena Zvezda", clubCode: "B", tvCode: "CZV", crestUrl: crest };

async function openShooting(page, { shots }) {
  await mockGameApi(page, { shots });
  await page.route(`**/api/seasons/${SEASON}/games/1`, (route) =>
    route.fulfill({
      json: {
        game: {
          gameCode: 1,
          played: true,
          phaseName: "Regular season",
          roundNumber: 12,
          scheduledAt: "2025-01-01T18:00:00Z",
          localTeam: PAN,
          roadTeam: CZV,
          localScore: 112,
          roadScore: 101,
        },
      },
    }),
  );
  await page.setViewportSize({ width: 1024, height: HEIGHT });
  await page.goto(`/${SEASON}/games/1`);
  await page.getByRole("tab", { name: "Shooting", exact: true }).click();
  await expect(page.getByRole("tab", { name: "Shooting", exact: true })).toHaveAttribute("aria-selected", "true");
}

test("in each zone the team with the higher FG% is shaded in its own colour, from three attempts a side, and a tie or a one-sided zone is not", async ({ page }) => {
  const shots = [
    shot(1, "A", "2FGM", 0, 50), shot(2, "A", "2FGM", 0, 60), shot(10, "A", "2FGM", 0, 55), // Restricted area: A 3/3
    shot(3, "B", "2FGM", 0, 40), shot(4, "B", "2FGA", 10, 60), shot(11, "B", "2FGM", 5, 45), // B 2/3
    shot(5, "A", "2FGA", 200, 300), shot(12, "A", "2FGA", 210, 300), shot(13, "A", "2FGM", 190, 300), // In the paint: A 1/3
    shot(6, "B", "2FGM", 200, 300), shot(14, "B", "2FGM", 210, 300), shot(15, "B", "2FGM", 190, 300), // B 3/3
    shot(7, "A", "3FGM", 500, 480), // Left wing 3: only A
    shot(8, "A", "3FGA", -500, 480), shot(9, "B", "3FGA", -500, 480), // Right wing 3: both 0/1, too few to shade
  ];
  await openShooting(page, { shots });
  const zones = page.locator(".panel").filter({ has: page.getByRole("heading", { name: "Zone comparison" }) });
  const row = (zone) => zones.locator("tbody tr").filter({ has: page.getByRole("cell", { name: zone, exact: true }) });
  const shaded = (zone) => row(zone).locator("span.font-bold");

  await expect(shaded("Restricted area")).toHaveCount(1);
  await expect(shaded("Restricted area")).toHaveClass(/text-primary/);
  await expect(shaded("Restricted area")).toContainText("(higher)");
  await expect(row("Restricted area").locator("td").nth(2)).toContainText("100.0%");
  await expect(shaded("In the paint")).toHaveClass(/text-secondary/);
  await expect(shaded("Left wing 3")).toHaveCount(0);
  await expect(shaded("Right wing 3")).toHaveCount(0);
  // The paint total (A 4/6, B 5/6) is shaded too; the threes total (A 1/2, B 0/1) is too small.
  await expect(row("Paint total").locator("span.font-bold")).toHaveClass(/text-secondary/);
  await expect(row("Threes total").locator("span.font-bold")).toHaveCount(0);
  await expect(zones.locator("span.font-bold")).toHaveCount(3);
});
