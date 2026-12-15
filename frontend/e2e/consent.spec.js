import { test, expect } from "@playwright/test";

// The default storage carries a "rejected" answer (playwright.config.js); these specs start from a first visit.
test.use({ storageState: { cookies: [], origins: [] } });

// Google is never contacted: the tag request is counted and answered with an empty script.
async function trackAnalytics(page) {
  const requests = [];
  await page.route(/googletagmanager\.com|google-analytics\.com/, (route) => {
    requests.push(route.request().url());
    return route.fulfill({ status: 200, contentType: "text/javascript", body: "" });
  });
  return requests;
}

const banner = (page) => page.getByRole("region", { name: "Cookie consent" });

test("loads no analytics before a choice, and none after Reject", async ({ page }) => {
  const analytics = await trackAnalytics(page);
  await page.goto("/2025/standings");
  await expect(banner(page)).toBeVisible();
  expect(analytics).toHaveLength(0);

  await banner(page).getByRole("button", { name: "Reject" }).click();
  await expect(banner(page)).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("contentinfo")).toBeVisible();
  await expect(banner(page)).toHaveCount(0);
  expect(analytics).toHaveLength(0);
});

test("loads the Google tag once after Accept and again on the next visit", async ({ page }) => {
  const analytics = await trackAnalytics(page);
  await page.goto("/2025/standings");
  await banner(page).getByRole("button", { name: "Accept" }).click();
  await expect(banner(page)).toHaveCount(0);
  await expect.poll(() => analytics.length).toBe(1);
  expect(analytics[0]).toContain("gtag/js?id=G-Q1XY6JTPWF");

  await page.reload();
  await expect(page.getByRole("contentinfo")).toBeVisible();
  await expect(banner(page)).toHaveCount(0);
  await expect.poll(() => analytics.length).toBe(2);
});

test("Cookie settings reopens the banner, and Reject after Accept deletes the GA cookies", async ({ page, context }) => {
  const analytics = await trackAnalytics(page);
  await page.goto("/2025/standings");
  // The Standings tab panel takes focus when its rows arrive; let that happen before the focus checks below.
  await expect(page.locator("tbody tr").first()).toBeVisible({ timeout: 15_000 });
  await banner(page).getByRole("button", { name: "Accept" }).click();
  await expect.poll(() => analytics.length).toBe(1);
  // The stubbed tag sets no cookies, so the ones GA would have set are added by hand.
  await context.addCookies([
    { name: "_ga", value: "GA1.1.1.1", domain: "localhost", path: "/" },
    { name: "_ga_Q1XY6JTPWF", value: "GS1.1.1", domain: "localhost", path: "/" },
  ]);

  await page.getByRole("contentinfo").getByRole("button", { name: "Cookie settings" }).click();
  await expect(banner(page)).toContainText("You currently allow analytics cookies.");
  await expect(banner(page)).toBeFocused();
  analytics.length = 0;
  const reloaded = page.waitForEvent("load");
  await banner(page).getByRole("button", { name: "Reject" }).click();
  await reloaded;

  await expect(page.getByRole("contentinfo")).toBeVisible();
  await expect(banner(page)).toHaveCount(0);
  expect((await context.cookies()).filter((cookie) => cookie.name.startsWith("_ga"))).toEqual([]);
  expect(analytics).toHaveLength(0);
});

test("Reject in one tab reloads another open tab without analytics", async ({ page, context }) => {
  const analyticsA = await trackAnalytics(page);
  await page.goto("/2025/standings");
  await banner(page).getByRole("button", { name: "Accept" }).click();
  await expect.poll(() => analyticsA.length).toBe(1);

  const other = await context.newPage();
  const analyticsB = await trackAnalytics(other);
  await other.goto("/2025/standings");
  await expect.poll(() => analyticsB.length).toBe(1);

  analyticsB.length = 0;
  const otherReloaded = other.waitForEvent("load");
  await page.getByRole("contentinfo").getByRole("button", { name: "Cookie settings" }).click();
  await banner(page).getByRole("button", { name: "Reject" }).click();
  await otherReloaded;
  await expect(other.getByRole("contentinfo")).toBeVisible();
  await expect(banner(other)).toHaveCount(0);
  expect(analyticsB).toHaveLength(0);
});

test("answering from the keyboard sends focus back: to Cookie settings, or to the page from the first-visit banner", async ({ page }) => {
  await trackAnalytics(page);
  // Not a season page: the Standings tab panel takes focus itself when its data arrives, which would race this check.
  await page.goto("/privacy");
  // The page is lazy-loaded; answer once its main content exists.
  await expect(page.getByRole("heading", { level: 1, name: "Privacy" })).toBeVisible();
  await banner(page).getByRole("button", { name: "Reject" }).focus();
  await page.keyboard.press("Enter");
  await expect(banner(page)).toHaveCount(0);
  await expect(page.locator("#main-content")).toBeFocused();

  const settings = page.getByRole("contentinfo").getByRole("button", { name: "Cookie settings" });
  await settings.focus();
  await page.keyboard.press("Enter");
  await expect(banner(page)).toBeFocused();
  await banner(page).getByRole("button", { name: "Reject" }).focus();
  await page.keyboard.press("Enter");
  await expect(banner(page)).toHaveCount(0);
  await expect(settings).toBeFocused();
});

// Opens two tabs on a first visit; both show the banner.
async function openTwoTabs(page, context) {
  await trackAnalytics(page);
  await page.goto("/2025/standings");
  const other = await context.newPage();
  const analytics = await trackAnalytics(other);
  await other.goto("/2025/standings");
  await expect(banner(other)).toBeVisible();
  return { other, analytics };
}

test("Accept in one tab closes the banner and loads analytics once in another open tab", async ({ page, context }) => {
  const { other, analytics } = await openTwoTabs(page, context);
  await banner(page).getByRole("button", { name: "Accept" }).click();
  await expect(banner(other)).toHaveCount(0);
  await expect.poll(() => analytics.length).toBe(1);
  expect(analytics[0]).toContain("gtag/js?id=G-Q1XY6JTPWF");
});

test("without analytics loaded, another tab's Reject closes the banner and a removed answer brings it back, without reloading", async ({ page, context }) => {
  const { other, analytics } = await openTwoTabs(page, context);
  // A reload would clear this marker, so its survival shows both updates happened in place.
  await other.evaluate(() => (window.__noReload = true));

  await banner(page).getByRole("button", { name: "Reject" }).click();
  await expect(banner(other)).toHaveCount(0);
  await page.evaluate(() => window.localStorage.removeItem("analytics-consent"));
  await expect(banner(other)).toBeVisible();
  expect(await other.evaluate(() => window.__noReload)).toBe(true);
  expect(analytics).toHaveLength(0);
});

test("asks again, without loading analytics, when the stored answer is over a year old", async ({ page }) => {
  const analytics = await trackAnalytics(page);
  await page.goto("/privacy");
  await page.evaluate(() => {
    const at = new Date(Date.now() - 400 * 24 * 60 * 60 * 1000).toISOString();
    window.localStorage.setItem("analytics-consent", JSON.stringify({ choice: "accepted", at }));
  });
  await page.reload();
  await expect(banner(page)).toBeVisible();
  await expect(banner(page)).not.toBeFocused();
  expect(analytics).toHaveLength(0);
});

test("clears GA cookies left from before consent was asked, and Reject clears them without GA loaded", async ({ page, context }) => {
  await trackAnalytics(page);
  const gaCookies = async () => (await context.cookies()).filter((cookie) => cookie.name.startsWith("_ga"));
  const seedGaCookies = () =>
    context.addCookies([
      { name: "_ga", value: "GA1.1.1.1", domain: "localhost", path: "/" },
      { name: "_ga_Q1XY6JTPWF", value: "GS1.1.1", domain: "localhost", path: "/" },
    ]);

  // Cookies the old always-on tag set, on a visitor who has not answered yet: gone once the page loads.
  await seedGaCookies();
  await page.goto("/2025/standings");
  await expect(banner(page)).toBeVisible();
  expect(await gaCookies()).toEqual([]);

  await seedGaCookies();
  await banner(page).getByRole("button", { name: "Reject" }).click();
  await expect(banner(page)).toHaveCount(0);
  expect(await gaCookies()).toEqual([]);
});

test("the privacy page keeps its address and shows the footer, as do season pages and the 404 page", async ({ page }) => {
  await trackAnalytics(page);
  await page.goto("/2025/standings");
  const footer = page.getByRole("contentinfo");
  await expect(footer).toContainText("not affiliated with or endorsed by Euroleague Basketball");
  await expect(footer.getByRole("link", { name: "Contact" })).toHaveAttribute("href", "mailto:contact@jmpeuroleague.com");

  await footer.getByRole("link", { name: "Privacy" }).click();
  await expect(page).toHaveURL(/\/privacy$/);
  await expect(page.getByRole("heading", { level: 1, name: "Privacy" })).toBeVisible();
  await expect(page).toHaveTitle("Privacy | JMP EuroLeague");
  await expect(page.getByRole("contentinfo")).toBeVisible();

  await page.goto("/2025/no-such-page/extra/parts");
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  await expect(page.getByRole("contentinfo")).toBeVisible();
});
