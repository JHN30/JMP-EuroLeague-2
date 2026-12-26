import { test, expect } from "@playwright/test";
import { findPageOverflow, HEIGHT, mockLayoutImages } from "./support/layout";

const API = "http://localhost:3000/api";
const TIMEOUT = 30_000;
const STAGE_YEARS = [2000, 2012, 2025, 2026];

test.beforeAll(async ({ request }) => {
  expect((await (await request.get(`${API}/health`)).json()).target).toBe("local");
});

async function load(request, year) {
  const get = async (path) => {
    const response = await request.get(`${API}/seasons/${year}${path}`);
    expect(response.ok(), path).toBe(true);
    return response.json();
  };
  const [{ format }, { phases }] = await Promise.all([get("/format"), get("/phases")]);
  return { format, phases };
}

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

test.describe("representative season formats", () => {
  for (const year of STAGE_YEARS) {
    test(`${year}: Standings and Games follow each stage of the format`, async ({ page, request }) => {
      test.setTimeout(180_000);
      const { format, phases } = await load(request, year);
      const errors = watchErrors(page);
      const excluded = format.exceptions.filter((entry) => entry.kind === "excludedClubs").flatMap((entry) => entry.clubs).length;
      for (const phase of phases) {
        const stage = format.stages.find((entry) => entry.code === phase.code);
        await page.goto(`/${year}/standings?phase=${phase.code}`);
        if (stage.type === "table") {
          const clubs = stage.plannedGroups * stage.plannedClubsPerGroup - (stage.plannedGroups === 1 ? excluded : 0);
          if (stage.observed.gamesPlayed === 0) continue;
          await expect(page.locator("table tbody a[href*='/teams/']").first()).toBeVisible({ timeout: TIMEOUT });
          // A phase that is under way lists the clubs it has; a loaded one lists the planned field.
          if (stage.dataState === "loaded") await expect(page.locator("table tbody a[href*='/teams/']")).toHaveCount(clubs);
          if (stage.plannedGroups > 1) await expect(page.getByRole("region", { name: /^Group [A-H]$/ })).toHaveCount(stage.plannedGroups);
        } else {
          await expect(page.getByText(/This phase is a knockout/)).toBeVisible({ timeout: TIMEOUT });
        }
        await page.goto(`/${year}/games?phase=${phase.code}`);
        await expect(page.locator("a.fixture-card").first()).toBeVisible({ timeout: TIMEOUT });
        await expectNoError(page, errors, `${year}/${phase.code}`);
      }
      // Wording of a stage the season did not have never appears.
      for (const [code, word] of [["PI", /Play-In/], ["TS", /(?<!no )Top 16/]]) {
        if (format.stages.some((stage) => stage.code === code)) continue;
        for (const path of ["standings", "postseason", "overview"]) {
          await page.goto(`/${year}/${path}`);
          await expect(page.locator("main h1, main h2").first()).toBeVisible({ timeout: TIMEOUT });
          await page.waitForLoadState("networkidle");
          await expect(page.locator("main"), `${year}/${path}`).not.toContainText(word);
        }
      }
    });
  }
});

test.describe("URL state and the season switcher", () => {
  test("a group, a round and a stage survive a reload", async ({ page }) => {
    await page.goto("/2012/standings?phase=TS&group=F");
    await expect(page.getByLabel("Group", { exact: true })).toHaveValue("F", { timeout: TIMEOUT });
    await page.reload();
    await expect(page.getByLabel("Group", { exact: true })).toHaveValue("F", { timeout: TIMEOUT });
    await page.goto("/2008/games?phase=RS&round=3");
    await expect(page.getByRole("combobox", { name: "Round", exact: true }).locator("option:checked")).toHaveText(/Round 3$/, { timeout: TIMEOUT });
    await page.reload();
    await expect(page.getByRole("combobox", { name: "Round", exact: true }).locator("option:checked")).toHaveText(/Round 3$/, { timeout: TIMEOUT });
    await page.goto("/2000/games?phase=PO&stage=sf");
    await expect(page.getByRole("tab", { name: "Semifinals (6)", selected: true })).toBeVisible({ timeout: TIMEOUT });
    await page.reload();
    await expect(page).toHaveURL(/stage=sf/);
    await expect(page.getByRole("tab", { name: "Semifinals (6)", selected: true })).toBeVisible({ timeout: TIMEOUT });
  });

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


// One season per format family, in the light theme at the narrowest width: the page-wide overflow guard.
const TRANSITIONS = [2000, 2012, 2025];
test("transition seasons fit a 320px screen", async ({ page }) => {
  test.setTimeout(120_000);
  await page.addInitScript((value) => localStorage.setItem("euroleague-theme", value), "light-euroleague");
  await page.setViewportSize({ width: 320, height: HEIGHT });
  for (const year of TRANSITIONS) {
    for (const path of ["postseason", "standings"]) {
      await page.goto(`/${year}/${path}`);
      await expect(page.locator("main h1, main h2").first()).toBeVisible({ timeout: TIMEOUT });
      await page.waitForLoadState("networkidle");
      expect(await findPageOverflow(page), `${year}/${path}`).toMatchObject({ offenders: [] });
    }
  }
});
