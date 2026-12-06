import { test, expect } from "@playwright/test";
import { veteranPlayer } from "./support/player";

// The player page's Advanced tab. The advanced response is the live one with its on/off, RAPM and early-season fields set to known shapes.
const ADVANCED = /\/api\/seasons\/[^/]+\/players\/[^/]+\/advanced(\?|$)/;

// Answers the advanced request with the live response after `patch` has changed its JSON.
async function patchAdvanced(page, patch) {
  await page.route(ADVANCED, async (route) => {
    const response = await route.fetch();
    const json = await response.json();
    patch(json);
    await route.fulfill({ response, json });
  });
}

const club = (clubCode, clubName) => ({
  clubCode,
  clubName,
  crestUrl: null,
  onSeconds: 600 * 60,
  offSeconds: 1400 * 60,
  onOrtg: 112.4,
  offOrtg: 108.1,
  onDrtg: 103.2,
  offDrtg: 106.9,
  onNetRating: 9.2,
  offNetRating: 1.2,
  ortgDiff: 4.3,
  drtgDiff: -3.7,
  netRatingDiff: 8.0,
});

// A traded player with a long club name, enough minutes for on/off and RAPM, and the early-season note.
const full = (json) => {
  json.onOff = [club("AAA", "Panathinaikos AKTOR Athens"), club("BBB", "Kosner Baskonia Vitoria-Gasteiz")];
  json.rapm = { ...(json.rapm ?? {}), rapm: 0.6, offense: 1.0, defense: -0.4, seconds: 900 * 60, possessionsOffense: 1200, possessionsDefense: 1190 };
  json.earlySeason = true;
  json.roundsPlayed = 4;
};

async function openAdvanced(page, href) {
  await page.goto(href);
  await page.getByRole("tab", { name: "Advanced" }).click();
}

// The early-season note appears once, under the scope strip and above the scorecard, and not inside the on/off or RAPM sections.
async function expectOneNoteAboveScorecard(page) {
  await expect(page.getByText(/Small sample of data/)).toHaveCount(1);
  const note = page.getByText(/Small sample of data/);
  await expect(note).toBeVisible();
  const above = await page.evaluate(() => {
    const note = [...document.querySelectorAll("p")].find((p) => p.textContent.includes("Small sample of data"));
    const heading = [...document.querySelectorAll("#player-advanced-panel section")].find((section) => section.textContent.includes("SCORECARD"));
    const strip = document.querySelector("[aria-label='Advanced stats scope']");
    return {
      belowStrip: note.getBoundingClientRect().top >= strip.getBoundingClientRect().bottom - 1,
      aboveScorecard: note.getBoundingClientRect().bottom <= heading.getBoundingClientRect().top + 1,
      outsideSections: !note.closest("#player-advanced-panel section"),
    };
  });
  expect(above).toEqual({ belowStrip: true, aboveScorecard: true, outsideSections: true });
}

test("the chart, the on/off table and the RAPM section show the patched numbers", async ({ page }) => {
  const { href } = await veteranPlayer(page);
  await patchAdvanced(page, full);
  await openAdvanced(page, href);
  const trend = page.locator("#player-advanced-panel section", { hasText: "ROUND BY ROUND" }).first();
  const onOff = page.locator('#player-advanced-panel section[aria-label="On / off"]');
  const rapm = page.locator('#player-advanced-panel section[aria-label="RAPM"]');
  await expect(rapm).toBeVisible({ timeout: 60_000 });
  const ratings = page.getByRole("tablist", { name: "Rating to chart" });
  await expect(onOff.locator(".panel")).toHaveCount(2, { timeout: 60_000 });
  const chart = trend.locator("[role=img]");
  await expect(chart).toBeVisible();
  await expectOneNoteAboveScorecard(page);
  await expect(page.getByText(/Based on only/)).toHaveCount(0);
  await trend.locator("details summary").click();

  // The trend is set against the league median: named in the chart's label, drawn as a labelled line, and in the facts.
  await expect(chart).toHaveAttribute("aria-label", /^PER round by round, from .* against a league median of /);
  await expect(chart.getByText(/^League median /)).toBeVisible();
  await expect(trend.getByText("Against the median").first()).toBeVisible();
  // Each rating redraws the chart with its own median.
  await ratings.getByRole("tab", { name: "USG%" }).click();
  await expect(chart).toHaveAttribute("aria-label", /^USG% round by round, .*%/);

  // The on/off table: on, off and the difference for each rating, green when it helps the team (a lower defensive rating does).
  const table = onOff.locator("table").first();
  await expect(table.locator("tbody tr")).toHaveCount(3);
  const rows = await table.locator("tbody tr").evaluateAll((trs) =>
    trs.map((tr) => [...tr.querySelectorAll("td")].map((td) => td.textContent.trim())),
  );
  expect(rows).toEqual([
    ["112.4", "108.1", "+4.3"],
    ["103.2", "106.9", "-3.7"],
    ["9.2", "1.2", "+8.0"],
  ]);
  await expect(onOff.locator("p", { hasText: "On court" }).first()).toContainText(/On court 600 min.*Off court 1,400 min/);


});

test("the empty, small-sample, unranked and failing states say so", async ({ page }) => {
  test.setTimeout(120_000);
  const { href } = await veteranPlayer(page);

  // No on/off, a too-small RAPM sample, an unranked player, and only one round (no trend).
  await patchAdvanced(page, (json) => {
    json.onOff = [];
    json.rapm = { ...(json.rapm ?? {}), rapm: 0.1, offense: 0.1, defense: 0, seconds: 5 * 60, possessionsOffense: 5, possessionsDefense: 5 };
    json.rounds = json.rounds.slice(0, 1);
    json.ranks = { ...json.ranks, per: { rank: null, of: 0, percentile: null, spread: null, minMinutes: 100 } };
    json.earlySeason = true;
    json.roundsPlayed = 1;
  });
  await openAdvanced(page, href);
  await expect(page.getByText("No on/off data for this scope.").first()).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("Not enough rounds yet to chart a trend.")).toBeVisible();
  await expect(page.getByText(/Sample too small to show: 5 minutes tracked/)).toBeVisible();
  await expect(page.getByText("Not ranked: under 100 minutes played.")).toBeVisible();
  await expectOneNoteAboveScorecard(page);
  await page.unroute(ADVANCED);

  // A too-small on/off sample and no RAPM.
  await patchAdvanced(page, (json) => {
    json.onOff = [{ ...club("AAA", "Panathinaikos AKTOR Athens"), onSeconds: 55 * 60 }];
    json.rapm = null;
  });
  await page.reload();
  await page.getByRole("tab", { name: "Advanced" }).click();
  // A small on-court sample is shown, with a line saying how small: on the scorecard card and on the on/off card.
  await expect(page.getByText("Based on only 55 of 300 minutes on court.")).toHaveCount(2, { timeout: 60_000 });
  await expect(page.getByText(/Sample too small to show: 55 minutes on court/)).toHaveCount(0);
  await expect(page.locator("#player-advanced-panel section", { hasText: "SCORECARD" }).locator("div.grid > div").nth(5)).toContainText("+8.0");
  await expect(page.getByText("No RAPM estimate for this player.")).toBeVisible();
  await page.unroute(ADVANCED);

  // No rounds: only the message (and the RAPM section when there is one).
  await patchAdvanced(page, (json) => {
    json.rounds = [];
    json.earlySeason = true;
    json.roundsPlayed = 4;
  });
  await page.reload();
  await page.getByRole("tab", { name: "Advanced" }).click();
  await expect(page.getByText("Advanced stats are not available yet for this player.")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText(/Small sample of data/)).toHaveCount(1);
  await page.unroute(ADVANCED);

  // A failing request.
  await page.route(ADVANCED, (route) => route.fulfill({ status: 500, json: { error: "Mocked failure" } }));
  await page.reload();
  await page.getByRole("tab", { name: "Advanced" }).click();
  await expect(page.getByText("Could not load advanced player stats.")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole("button", { name: /retry/i })).toBeVisible();
});
