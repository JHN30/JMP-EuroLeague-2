import { test, expect } from "@playwright/test";
import { HEIGHT, seasonSlug, mockLayoutImages } from "./support/layout";

test.beforeEach(async ({ page }) => { await mockLayoutImages(page); });

// The Players directory: pagination, filters and the players endpoint.
const API = "http://localhost:3000/api/seasons";
const PAGE_SIZE = 60;

const cards = (page) => page.locator("main ul > li > a");

const PATTERN = /\/api\/seasons\/[^/]+\/players(\?|$)/;
const pagination = (total) => ({ limit: PAGE_SIZE, offset: 0, total, hasMore: total > PAGE_SIZE });
const player = (personKey, overrides = {}) => ({
  personKey,
  name: `PLAYER, ${personKey}`,
  jerseyName: null,
  imageUrl: null,
  clubCode: "AAA",
  clubName: "Club AAA",
  clubTvCode: "AAA",
  crestUrl: null,
  dorsal: "7",
  positionName: "Guard",
  countryCode: "GRE",
  heightCm: 190,
  weightKg: 90,
  birthDate: "1995-12-15",
  ...overrides,
});

test("a missing club, number or height is left out of the card, and the body line shows height, weight and age", async ({ page }) => {
  const slug = await seasonSlug(page);
  const players = [
    player("P1", { name: "LARENTZAKIS-PAPADOPOULOS, KONSTANTINOS", clubName: "Panathinaikos AKTOR Athens", clubTvCode: "PAO", positionName: "Point Guard / Shooting Guard" }),
    player("P2", { clubCode: null, clubName: null, clubTvCode: null, dorsal: null, heightCm: null, weightKg: null, birthDate: null }),
    player("P3", { imageUrl: "http://localhost:9/missing.png", dorsal: "0" }),
    player("P4", { name: "SANLI, SERTAC", clubTvCode: null }),
  ];
  await page.route(PATTERN, (route) => route.fulfill({ json: { players, pagination: pagination(players.length) } }));
  await page.goto(`/${slug}/players`);
  await expect(cards(page)).toHaveCount(4);

  // A player without a club, a number or a height shows none of them, and a number of 0 is shown.
  await expect(cards(page).nth(1)).not.toContainText("#");
  await expect(cards(page).nth(1)).not.toContainText("cm");
  await expect(cards(page).nth(1)).not.toContainText("kg");
  await expect(cards(page).nth(1)).not.toContainText(" y");
  // The body line: height, weight and the age when the season started (1 October of its first year).
  const startYear = Number(slug.replace(/\D/g, ""));
  await expect(cards(page).nth(2)).toContainText(`190 cm · 90 kg · ${startYear - 1996} y`);
  await expect(cards(page).nth(2)).toContainText("0");
});

// ---- Club and position filters ----

test("the club and position filters ask for what they say, combine with the search and go back to the first page", async ({ page }) => {
  const slug = await seasonSlug(page);
  const calls = [];
  await page.route(PATTERN, (route) => {
    const params = new URL(route.request().url()).searchParams;
    const call = Object.fromEntries(params.entries());
    calls.push(call);
    const offset = Number(call.offset ?? 0);
    const players = Array.from({ length: PAGE_SIZE }, (_, index) => player(`P${offset + index}`));
    return route.fulfill({ json: { players, pagination: { limit: PAGE_SIZE, offset, total: 200, hasMore: offset + PAGE_SIZE < 200 } } });
  });
  await page.setViewportSize({ width: 1280, height: HEIGHT });
  await page.goto(`/${slug}/players`);
  await expect(cards(page)).toHaveCount(PAGE_SIZE, { timeout: 30_000 });

  // The club list is the season's clubs, by name.
  const club = page.getByRole("combobox", { name: "Club" });
  const options = await club.locator("option").allTextContents();
  expect(options[0]).toBe("All clubs");
  expect(options.length).toBeGreaterThan(10);
  expect(options.slice(1)).toEqual([...options.slice(1)].sort((a, b) => a.localeCompare(b)));
  await expect(page.getByRole("combobox", { name: "Position" }).locator("option")).toHaveText(["All positions", "Guard", "Forward", "Center"]);

  // On the second page, a filter starts again from the first.
  await page.getByRole("button", { name: "Next page" }).click();
  await expect(page.getByText(new RegExp(`^Showing ${PAGE_SIZE + 1}-`))).toBeVisible();
  await club.selectOption({ index: 1 });
  const clubCode = await club.inputValue();
  await expect(page.getByText(/^Showing 1-/)).toBeVisible();
  await expect.poll(() => calls.at(-1)).toMatchObject({ club: clubCode, offset: "0" });
  await page.getByRole("combobox", { name: "Position" }).selectOption("Center");
  await expect.poll(() => calls.at(-1)).toMatchObject({ club: clubCode, position: "Center" });
  await page.getByRole("searchbox", { name: "Search players" }).fill("smith");
  await expect.poll(() => calls.at(-1)).toMatchObject({ club: clubCode, position: "Center", search: "smith" });

  // Without a filter none is sent, and going back to everyone shows the whole list again.
  expect(calls[0]).toEqual({ limit: String(PAGE_SIZE), offset: "0" });
  await club.selectOption("");
  await page.getByRole("combobox", { name: "Position" }).selectOption("");
  await page.getByRole("searchbox", { name: "Search players" }).fill("");
  await expect(page.getByText(/^Showing 1-60 of 200 players/)).toBeVisible();
});

test("the players endpoint filters by club and position and refuses a bad filter", async ({ page }) => {
  const { seasons } = await (await page.request.get(API)).json();
  const slug = await seasonSlug(page);
  const code = seasons.map((season) => season.seasonCode).find((seasonCode) => seasonCode.endsWith(slug));
  const { players } = await (await page.request.get(`${API}/${code}/players?limit=100`)).json();
  const clubCode = players.find((entry) => entry.clubCode)?.clubCode;

  const body = await (await page.request.get(`${API}/${code}/players?club=${clubCode}&position=Guard&limit=100`)).json();
  expect(body.players.length).toBeGreaterThan(0);
  for (const entry of body.players) {
    expect(entry).toHaveProperty("weightKg");
    expect(entry).toHaveProperty("birthDate");
    if (entry.birthDate !== null) expect(entry.birthDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  }

  const badPosition = await page.request.get(`${API}/${code}/players?position=Pivot`);
  expect(badPosition.status()).toBe(400);
  expect((await badPosition.json()).error.code).toBe("INVALID_POSITION_FILTER");
  const badClub = await page.request.get(`${API}/${code}/players?club=PA-R`);
  expect(badClub.status()).toBe(400);
  expect((await badClub.json()).error.code).toBe("INVALID_CLUB_FILTER");
});
