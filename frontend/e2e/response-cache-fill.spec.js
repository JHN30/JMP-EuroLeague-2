import { Buffer } from "node:buffer";
import http from "node:http";
import { createRequire } from "node:module";
import process from "node:process";
import { setImmediate } from "node:timers";
import zlib from "node:zlib";
import { test, expect } from "@playwright/test";

// The response cache (backend/src/response-cache.ts) on its own, in front of made-up routes, so every fill starts cold, the
// route is held until all callers wait on it, and gzip can be counted and made to fail. No dev server or database is used:
// the addresses below only satisfy the backend's settings check, and nothing connects to them.
const LARGE = { rows: Array.from({ length: 2000 }, (_, id) => ({ id, name: "Bogdanović" })) };
const GZIP_ONLY = "gzip, identity;q=0";

let server;
let port;
let arrived = 0;
let routeRuns = 0;
let gzipCalls = 0;
let gzipFails = false;
let held = Promise.resolve();

const backend = createRequire(new URL("../../backend/package.json", import.meta.url));

// Playwright may have loaded the cache for another spec in this worker. It captures gzip at
// module load, so load a private copy and restore the worker's state before serving any requests.
function loadTestCache() {
  const path = backend.resolve("./src/response-cache.ts");
  const previousModule = backend.cache[path];
  const settings = {
    PORT: "3000",
    DB_TARGET: "local",
    LOCAL_DB_URL: "postgres://127.0.0.1:1/unused",
    FRONTEND_URL: "http://localhost:5173",
  };
  const previousSettings = Object.keys(settings).map((key) => [key, process.env[key]]);
  const realGzip = zlib.gzip;
  try {
    Object.assign(process.env, settings);
    zlib.gzip = (input, done) => {
      gzipCalls++;
      if (gzipFails) setImmediate(done, new Error("gzip failed"));
      else realGzip(input, done);
    };
    delete backend.cache[path];
    return backend(path).responseCache;
  } finally {
    if (previousModule) backend.cache[path] = previousModule;
    else delete backend.cache[path];
    zlib.gzip = realGzip;
    for (const [key, value] of previousSettings) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

test.beforeAll(async () => {
  const responseCache = loadTestCache();
  const express = backend("express");
  const routes = express.Router();
  routes.get("/large/:id", async (req, res) => {
    routeRuns++;
    await held;
    res.json(LARGE);
  });
  routes.get("/small", (req, res) => res.json({ ok: true }));
  const app = express();
  app.use((req, res, next) => {
    arrived++;
    next();
  });
  app.use("/api/seasons", responseCache, routes);
  server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  port = server.address().port;
});

test.afterAll(() => server?.close());

test.beforeEach(() => {
  arrived = 0;
  routeRuns = 0;
  gzipCalls = 0;
  gzipFails = false;
  held = Promise.resolve();
});

function get(path, encoding) {
  return new Promise((resolve, reject) => {
    const headers = { "Accept-Encoding": encoding };
    const request = http.get({ port, path: `/api/seasons${path}`, headers, agent: false }, (response) => {
      const chunks = [];
      response.on("data", (chunk) => chunks.push(chunk));
      response.on("end", () => resolve({ status: response.statusCode, headers: response.headers, body: Buffer.concat(chunks) }));
      response.on("error", reject);
    });
    request.on("error", reject);
  });
}

// The first caller starts the route, and the route answers only once every other caller has reached the cache.
async function coldBurst(path, encodings) {
  let release;
  held = new Promise((resolve) => {
    release = resolve;
  });
  const answers = [get(path, encodings[0])];
  await expect.poll(() => routeRuns).toBe(1);
  answers.push(...encodings.slice(1).map((encoding) => get(path, encoding)));
  await expect.poll(() => arrived).toBe(encodings.length);
  release();
  return Promise.all(answers);
}

for (const [first, encodings] of [
  ["gzip", ["gzip", "identity", "gzip", GZIP_ONLY, "identity"]],
  ["identity", ["identity", "gzip", "identity", GZIP_ONLY, "gzip"]],
]) {
  test(`a cold burst started by ${first === "gzip" ? "a gzip" : "an identity"} caller runs the route and gzip once`, async () => {
    const answers = await coldBurst(`/large/${first}`, encodings);
    expect(answers.map((answer) => answer.headers["x-cache"])).toEqual(["MISS", "HIT", "HIT", "HIT", "HIT"]);
    expect(routeRuns).toBe(1);
    expect(gzipCalls).toBe(1);
    for (const [index, answer] of answers.entries()) {
      const gzipped = encodings[index] !== "identity";
      expect(answer.status).toBe(200);
      expect(answer.headers["content-encoding"]).toBe(gzipped ? "gzip" : undefined);
      expect((gzipped ? zlib.gunzipSync(answer.body) : answer.body).toString()).toBe(JSON.stringify(LARGE));
    }
  });
}

test("a failed gzip is tried once per fill: plain where accepted, 406 where not, and the next fill recovers", async () => {
  gzipFails = true;
  const path = "/large/failed";
  const answers = await coldBurst(path, ["gzip", "identity", GZIP_ONLY, GZIP_ONLY, GZIP_ONLY]);
  expect(answers.map((answer) => answer.status)).toEqual([200, 200, 406, 406, 406]);
  for (const answer of answers.slice(0, 2)) {
    expect(answer.headers["content-encoding"]).toBeUndefined();
    expect(answer.body.toString()).toBe(JSON.stringify(LARGE));
  }
  expect((await get(path, GZIP_ONLY)).status).toBe(406);
  expect((await get(path, "gzip")).status).toBe(200);
  expect(routeRuns).toBe(1);
  expect(gzipCalls).toBe(1);

  gzipFails = false;
  const now = Date.now;
  Date.now = () => now() + 11 * 60 * 1000;
  try {
    const refilled = await get(path, GZIP_ONLY);
    expect(refilled.headers["x-cache"]).toBe("MISS");
    expect(refilled.headers["content-encoding"]).toBe("gzip");
    expect(gzipCalls).toBe(2);
  } finally {
    Date.now = now;
  }
});

test("a small answer is compressed only for a caller that refuses plain", async () => {
  expect((await get("/small", "gzip")).headers["content-encoding"]).toBeUndefined();
  expect(gzipCalls).toBe(0);
  const gzipOnly = await get("/small", GZIP_ONLY);
  expect(gzipOnly.headers["content-encoding"]).toBe("gzip");
  expect(zlib.gunzipSync(gzipOnly.body).toString()).toBe('{"ok":true}');
});
