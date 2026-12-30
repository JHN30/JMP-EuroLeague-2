import { promisify } from "node:util";
import zlib from "node:zlib";
import type { NextFunction, Request, Response } from "express";
import { ENV } from "./config/env";
import { DATA_TTL_MS } from "./db/remembered";
import { SUPPORTED_SEASONS } from "./db/season-catalog";

// Repeated reads within the window skip Neon, whose free plan meters every byte sent back.
const MAX_ENTRIES = 1000;

// In production a reload or a new tab within 5 minutes (the frontend's staleTime) reuses the browser's copy. `private` would
// keep shared caches out, but the live site's Cloudflare cache rules override it on purpose to save Neon traffic: the current
// season's answers are kept for 2 hours and older seasons' for 1 month. After a publish or a deploy, purge Cloudflare's cache
// for new data or headers to show at once. Development sends nothing, so a change of database or data shows at once.
const BROWSER_CACHE = ENV.NODE_ENV === "production" ? "private, max-age=300" : null;

// In production every cache miss (the requests that can read the database) is logged with its country and user agent, but no
// IP, so Render's logs show who keeps waking Neon's compute. Development and the browser tests stay quiet.
const LOG_ROUTE_RUNS = ENV.NODE_ENV === "production";

function logRouteRun(key: string, res: Response) {
  const started = Date.now();
  res.on("finish", () => {
    const country = res.req.get("cf-ipcountry") ?? "-";
    const agent = (res.req.get("user-agent") ?? "-").slice(0, 200);
    console.log(
      `cache miss ${res.statusCode} ${Date.now() - started}ms ${res.req.method} ${key} country=${country} ua=${JSON.stringify(agent)}`,
    );
  });
}

// The bodies' total size is capped too: one season's shot map alone is about 1.5 MB of JSON, so 1000 large answers could hold
// gigabytes. Counted as the bytes kept: the gzip bytes, or UTF-8 bytes for plain JSON (almost all ASCII), close to what the
// strings take in memory.
const MAX_BYTES = 100 * 1024 * 1024;
let storedBytes = 0;

// Answers from this size up are kept as gzip only, 76 to 87% smaller for the largest ones. Smaller ones stay plain.
const MIN_GZIP_BYTES = 16 * 1024;
const gzip = promisify(zlib.gzip);
const gunzip = promisify(zlib.gunzip);

// A stored answer holds one of the two. The answer to a miss can hold both, until everyone waiting for it is served.
// `gzipFailed` keeps a failed gzip from being tried again for each caller: only the next fill tries again.
type Answer = { plain: string; gzipped: Buffer | null; gzipFailed: boolean } | { plain: null; gzipped: Buffer };

const entries = new Map<string, { answer: Answer; bytes: number; expiresAt: number }>();

// The answers being worked out now, by key: the answer once it is a 200, or null when it will not be cached.
const pending = new Map<string, Promise<Answer | null>>();

function drop(key: string) {
  const entry = entries.get(key);
  if (!entry) return;
  storedBytes -= entry.bytes;
  entries.delete(key);
}

function remember(key: string, answer: Answer, bytes: number) {
  const now = Date.now();
  drop(key);
  if (bytes > MAX_BYTES) return;
  // Every entry lives DATA_TTL_MS from when it was stored and a re-store moves it to the end, so the map is in expiry order:
  // expired entries are all at the front, and dropping them here frees what no one has asked for again.
  for (const [oldKey, old] of entries) {
    if (old.expiresAt > now) break;
    drop(oldKey);
  }
  entries.set(key, { answer, bytes, expiresAt: now + DATA_TTL_MS });
  storedBytes += bytes;
  // Over either cap, the entries closest to expiring go first.
  while (entries.size > MAX_ENTRIES || storedBytes > MAX_BYTES) {
    const oldest = entries.keys().next().value;
    if (oldest === undefined) break;
    drop(oldest);
  }
}

// The records routes rank the loaded seasons together, so the season in their address does not change the answer: one entry serves them
// all. A season that is not supported keeps its own key, so the route still answers it with its 400.
const RECORDS_URL = /^\/api\/seasons\/(E?\d{4})\/records\//;

function cacheKey(url: string) {
  const season = RECORDS_URL.exec(url)?.[1];
  if (!season) return url;
  const code = season.startsWith("E") ? season : `E${season}`;
  return SUPPORTED_SEASONS.some((supported) => supported === code) ? url.replace(RECORDS_URL, "/api/seasons/records/") : url;
}

// Stores a 200 body in its smaller form; it stays plain when gzip fails or does not make it smaller. Never rejects, so the
// requests waiting for the answer always get it.
async function store(key: string, plain: string): Promise<Answer> {
  const bytes = Buffer.byteLength(plain);
  let gzipped: Buffer | null = null;
  let gzipFailed = false;
  if (bytes >= MIN_GZIP_BYTES) {
    try {
      const result = await gzip(plain);
      // An exact copy: Node hands out small buffers as slices of a shared 64 KB block, which keeping one would hold in full.
      if (result.length < bytes) gzipped = Buffer.from(new Uint8Array(result).buffer);
    } catch {
      gzipFailed = true;
    }
  }
  if (gzipped) remember(key, { plain: null, gzipped }, gzipped.length);
  else remember(key, { plain, gzipped, gzipFailed }, bytes);
  return { plain, gzipped, gzipFailed };
}

// Sends the answer in the encoding this caller prefers, among those it accepts. Plain JSON is what is left when there is no
// gzip copy, so a small answer is compressed only for a caller that refuses plain. A caller left with nothing gets a 406.
async function deliver(res: Response, answer: Answer) {
  const accepted = res.req.acceptsEncodings("gzip", "identity");
  const plainAccepted = res.req.acceptsEncodings("identity") !== false;
  let body: string | Buffer | null = null;
  let gzipped = false;
  if (accepted === "gzip" && (answer.gzipped || !plainAccepted)) {
    if (answer.gzipped) body = answer.gzipped;
    else if (answer.plain !== null && !answer.gzipFailed) body = await gzip(answer.plain).catch(() => null);
    gzipped = body !== null;
  } else if (plainAccepted) {
    body = answer.plain ?? (await gunzip(answer.gzipped));
  }

  res.vary("Accept-Encoding");
  if (body === null) {
    res.status(406).end();
    return;
  }
  if (gzipped) res.setHeader("Content-Encoding", "gzip");
  if (BROWSER_CACHE) res.setHeader("Cache-Control", BROWSER_CACHE);
  res.type("json").send(body);
}

function sendHit(res: Response, answer: Answer, next: NextFunction) {
  res.setHeader("X-Cache", "HIT");
  deliver(res, answer).catch(next);
}

// Runs the route and stores a 200 answer. With `share`, identical requests arriving meanwhile wait for this answer instead of
// running the route too; whatever happens (a 200, an error, a connection closed before answering) the wait ends once.
function runRoute(key: string, res: Response, next: NextFunction, share: boolean) {
  let settle: (answer: Answer | null) => void = () => {};
  let storing = false;
  if (share) {
    let resolve: (answer: Answer | null) => void = () => {};
    const result = new Promise<Answer | null>((done) => {
      resolve = done;
    });
    pending.set(key, result);
    let settled = false;
    settle = (answer) => {
      if (settled) return;
      settled = true;
      if (pending.get(key) === result) pending.delete(key);
      resolve(answer);
    };
    // Once the route has answered, the others still get that answer even if this caller leaves while it is compressed.
    res.on("close", () => {
      if (!storing) settle(null);
    });
  }

  if (LOG_ROUTE_RUNS) logRouteRun(key, res);
  res.setHeader("X-Cache", "MISS");
  const json = res.json.bind(res);
  res.json = (data: unknown) => {
    if (res.statusCode !== 200) {
      settle(null);
      return json(data);
    }
    const body = JSON.stringify(data);
    storing = true;
    void store(key, body)
      .then((answer) => {
        settle(answer);
        return deliver(res, answer);
      })
      .catch(next);
    return res;
  };
  next();
}

// Caches successful GET replies by canonical address (the records routes by one address for every season). Identical
// requests that arrive while the first is still running share its answer. Errors are never stored or shared: a request
// that was waiting on one runs the route itself. One entry serves every encoding: each caller gets gzip or plain JSON as its
// own Accept-Encoding asks.
// Only canonical addresses reach the routes, so an address that differs in spelling but not in meaning can neither skip
// the cache (a fresh database read each time) nor fill it with copies:
// - the mount must be spelled exactly (the router itself is case-sensitive and strict, so its route words and a trailing
//   slash must be too);
// - no `%` in the path, as every path value (season, club, player, game and phase codes) is plain letters and digits;
// - each query parameter given once (the routes read single strings).
// Each route also refuses any parameter it does not read (`allowQuery` in routes/seasons.ts), before any database work.
// The cache key is rebuilt from the path and the decoded parameters in name order.
export function responseCache(req: Request, res: Response, next: NextFunction) {
  if (req.baseUrl !== "/api/seasons") {
    res.sendStatus(404);
    return;
  }
  const query = req.query as Record<string, unknown>;
  const names = Object.keys(query).sort();
  if (req.path.includes("%") || names.some((name) => typeof query[name] !== "string")) {
    res.status(400).json({ error: { code: "INVALID_QUERY", message: "Invalid query" } });
    return;
  }
  // Express runs a GET route for HEAD and sends no body, so HEAD is answered from the cache and shares pending answers too.
  if (req.method !== "GET" && req.method !== "HEAD") {
    next();
    return;
  }
  const search = names.map((name) => `${encodeURIComponent(name)}=${encodeURIComponent(query[name] as string)}`).join("&");
  const key = cacheKey(`${req.baseUrl}${req.path}${search ? `?${search}` : ""}`);
  const hit = entries.get(key);
  if (hit && hit.expiresAt > Date.now()) {
    sendHit(res, hit.answer, next);
    return;
  }
  if (hit) drop(key);

  const waiting = pending.get(key);
  if (waiting) {
    void waiting.then((answer) => {
      if (answer !== null) sendHit(res, answer, next);
      else runRoute(key, res, next, false);
    });
    return;
  }
  runRoute(key, res, next, true);
}
