import { Buffer } from "node:buffer";
import http from "node:http";
import { gunzipSync } from "node:zlib";
import { test, expect } from "@playwright/test";

// The response cache only takes canonical addresses (backend/src/response-cache.ts, finding F-01): an address that differs
// in spelling but not in meaning must neither skip the cache nor add another copy of a large answer to it.
const API = "http://localhost:3000/api";

// A search no one has made before is an address new to the cache.
const freshSearch = () => `probe${Date.now()}${Math.random().toString(36).slice(2)}`;

test("query parameters no route reads, given twice, or a % in the path are refused with a 400", async ({ page }) => {
  for (const path of [
    "/seasons/E2025/shots?phase=RS&x=1",
    "/seasons/E2025/teams?headersProbe=1",
    "/seasons/E2025/shots?phase=RS&phase=RS",
    "/seasons/%452025/teams",
    "/seasons/E2025/teams/%4FLY",
  ]) {
    const response = await page.request.get(`${API}${path}`);
    expect(response.status(), path).toBe(400);
    expect((await response.json()).error.code, path).toBe("INVALID_QUERY");
  }
});

test("a parameter another route reads, but this one does not, is refused with a 400", async ({ page }) => {
  // `search`, `limit` and `teamA` are real parameters of other routes. On /shots they would be ignored, so each new value
  // would be a fresh 1.5 MB database read that skips the cache.
  for (const query of [`phase=RS&search=${freshSearch()}`, "phase=RS&limit=5", "phase=RS&teamA=OLY", "search=x"]) {
    const response = await page.request.get(`${API}/seasons/E2025/shots?${query}`);
    expect(response.status(), query).toBe(400);
    expect((await response.json()).error.code, query).toBe("INVALID_QUERY");
  }
  // The same names are still fine where they are read.
  expect((await page.request.get(`${API}/seasons/E2025/players?search=${freshSearch()}&limit=5`)).status()).toBe(200);
});

test("the leaders' games filter takes only its own values, not inherited property names", async ({ page }) => {
  for (const games of ["constructor", "toString", "__proto__"]) {
    expect((await page.request.get(`${API}/seasons/E2025/advanced/leaders?games=${games}`)).status(), games).toBe(400);
  }
  expect((await page.request.get(`${API}/seasons/E2025/advanced/leaders?games=50`)).status()).toBe(200);
});

test("player search matches % and _ literally, not as wildcards", async ({ page }) => {
  const count = async (search) => {
    const response = await page.request.get(`${API}/seasons/E2025/players?search=${encodeURIComponent(search)}&limit=5`);
    expect(response.status(), search).toBe(200);
    return (await response.json()).players.length;
  };
  expect(await count("_")).toBe(0);
  expect(await count("%")).toBe(0);
  expect(await count("a")).toBeGreaterThan(0);
});

test("player search refuses control characters with a 400, not a database error", async ({ page }) => {
  const search = (text) => page.request.get(`${API}/seasons/E2025/players?search=${encodeURIComponent(text)}&limit=5`);
  for (const text of ["ab\u0000c", "ab\u0001c", "ab\u007fc"]) {
    const response = await search(text);
    expect(response.status(), JSON.stringify(text)).toBe(400);
    expect((await response.json()).error.code).toBe("INVALID_QUERY");
  }
  // Accents, commas and spaces are ordinary search text.
  expect((await search("Bogdanović")).status()).toBe(200);
  const named = await search("Abalde, Alberto");
  expect(named.status()).toBe(200);
  expect((await named.json()).players.length).toBe(1);
});

test("the league list can be read in one request of up to 500 players, and other lists stay at 100", async ({ page }) => {
  const stats = (limit) => page.request.get(`${API}/seasons/E2025/season-stats?phase=RS&mode=perGame&limit=${limit}`);
  expect((await stats(500)).status()).toBe(200);
  expect((await stats(501)).status()).toBe(400);
  expect((await page.request.get(`${API}/seasons/E2025/players?limit=101`)).status()).toBe(400);
});

// The body as it was sent: `page.request` and browsers unzip it themselves. No `encoding` sends no Accept-Encoding at all.
function getRaw(path, encoding, { method = "GET", headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const options = { method, headers: { ...headers, ...(encoding === undefined ? {} : { "Accept-Encoding": encoding }) } };
    const request = http.request(`${API}${path}`, options, (response) => {
      const chunks = [];
      response.on("data", (chunk) => chunks.push(chunk));
      response.on("end", () => resolve({ status: response.statusCode, headers: response.headers, body: Buffer.concat(chunks) }));
      response.on("error", reject);
    });
    request.on("error", reject);
    request.end();
  });
}

function expectEncoding(response, gzipped, label) {
  expect(response.status, label).toBe(200);
  expect(response.headers["content-encoding"], label).toBe(gzipped ? "gzip" : undefined);
  expect(response.headers["content-type"], label).toContain("application/json");
  expect(response.headers["content-length"], label).toBe(String(response.body.length));
  expect(response.headers.vary, label).toBe("Origin, Accept-Encoding");
}

test("a large answer is sent as gzip or plain JSON as each caller asks, from one cache entry", async () => {
  // The burst may find the entry warm. response-cache-fill.spec.js covers cold fills, in both orders.
  const path = `/seasons/E2025/season-stats?phase=RS&mode=perGame&limit=${100 + Math.floor(Math.random() * 400)}`;
  const cases = [
    ["br, gzip", true],
    ["identity", false],
    [undefined, false],
    ["gzip;q=0", false],
    ["identity;q=1, gzip;q=0.5", false],
    ["gzip, identity;q=0", true],
  ];
  const burst = await Promise.all(cases.map(([encoding]) => getRaw(path, encoding)));
  expect(burst.filter((response) => response.headers["x-cache"] === "MISS").length).toBeLessThanOrEqual(1);
  const plain = burst[1].body;
  for (const [index, [encoding, gzipped]] of cases.entries()) {
    const warm = await getRaw(path, encoding);
    expect(warm.headers["x-cache"], encoding).toBe("HIT");
    for (const response of [burst[index], warm]) {
      expectEncoding(response, gzipped, encoding);
      expect((gzipped ? gunzipSync(response.body) : response.body).equals(plain), encoding).toBe(true);
    }
  }
  expect(burst[0].body.length).toBeLessThan(plain.length * 0.4);
});
