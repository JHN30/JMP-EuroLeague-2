import { Router, type Request, type Response, type ErrorRequestHandler } from "express";
import { liveGameKey } from "../live/game";
import { LiveHub, SelectionError, summary, type LiveView } from "../live/hub";

function reject(res: Response, status: number) {
  if (res.destroyed || res.writableEnded) return;
  if (res.headersSent) { res.end(); return; }
  res.status(status).json({ error: { code: "LIVE_UNAVAILABLE", message: "Live games unavailable" } });
}

function select(season: unknown, games: unknown) {
  if (typeof games !== "string" || games.length > 49 ||
      !/^[1-9]\d{0,3}(,[1-9]\d{0,3}){0,9}$/.test(games)) return;
  const keys = games.split(",").map(code => liveGameKey(season, code));
  if (!keys.every((key): key is string => key !== null) || new Set(keys).size !== keys.length) return;
  return keys;
}

const payloads = new WeakMap<LiveView, string>();
function encode(view: LiveView) {
  let body = payloads.get(view);
  if (!body) {
    body = JSON.stringify(view);
    if (Buffer.byteLength(body) > 2_000_000) throw new SelectionError(503);
    payloads.set(view, body);
  }
  return body;
}

function stream(hub: LiveHub, res: Response, first: LiveView) {
  res.set({ "Content-Type": "text/event-stream; charset=utf-8", "X-Accel-Buffering": "no" });
  let revision = 0, blocked = false;
  let leave: (() => void) | undefined;
  let keepalive: NodeJS.Timeout | undefined;
  let expiry: NodeJS.Timeout | undefined;
  const end = () => {
    leave?.();
    leave = undefined;
    clearInterval(keepalive);
    clearTimeout(expiry);
    if (!res.writableEnded && !res.destroyed) res.end();
  };
  res.once("close", end);
  res.once("error", end);
  res.on("drain", () => { blocked = false; });
  function write(message: string) {
    if (res.destroyed || res.writableEnded) return end();
    // A normal large snapshot can fill the high-water mark. Never queue a second one.
    if (blocked) { res.destroy(); return end(); }
    blocked = !res.write(message);
  }
  function send(view: LiveView | null) {
    if (!view || view.revision <= revision) return end();
    try {
      const event = revision ? "update" : "snapshot";
      write(`id: ${view.revision}\nevent: ${event}\ndata: {"from":${revision},"game":${encode(view)}}\n\n`);
      revision = view.revision;
      if (view.done || view.scheduled) end();
    } catch { end(); }
  }
  send(first);
  if (res.writableEnded || res.destroyed) return;
  leave = hub.watch(first.key, send);
  keepalive = setInterval(() => write(": ping\n\n"), 15_000);
  // A client must periodically prove it can reconnect, even on half-open sockets.
  expiry = setTimeout(end, 120_000);
}

export function liveRouter(hub: LiveHub, origin: string) {
  const router = Router();
  let inFlight = 0, windowStart = 0, requests = 0;
  router.use((req, res, next) => {
    res.set("Cache-Control", "no-store, no-transform");
    if (req.method !== "GET") return reject(res, 405);
    if (req.headers.origin !== undefined && req.headers.origin !== origin) return reject(res, 403);
    if (!req.headers.origin && req.headers["sec-fetch-site"] === "cross-site") return reject(res, 403);
    if (req.url.length > 180) return reject(res, 400);
    next();
  });
  router.get("/collection", (_req, res) => {
    res.json({ status: hub.status });
  });

  const serve = (mode: "summary" | "game" | "events") => async (req: Request, res: Response) => {
    // Browser automation opts out before any catalog lookup, lease or upstream work.
    if (req.get("X-Disable-Live") === "1") return reject(res, 403);
    const list = mode === "summary";
    const keys = list ? select(req.query.season, req.query.games) : select(req.params.season, req.params.game);
    if (!keys || (!list && keys.length !== 1) || Object.keys(req.query).length !== (list ? 2 : 0)) {
      return reject(res, 400);
    }
    // Reserve capacity before the first await, including during a cold database wake.
    const now = Date.now();
    if (now - windowStart >= 10_000) { windowStart = now; requests = 0; }
    if (++requests > 600 || inFlight >= 128) return reject(res, 429);
    inFlight++;
    res.once("close", () => { inFlight--; });
    const gone = () => res.destroyed || req.destroyed && !req.complete;
    const views = await hub.read(keys, list ? "score" : "full", gone);
    if (gone()) return;
    if (mode === "events") return stream(hub, res, views[0]);
    const body = list ? JSON.stringify({ games: views.map(summary) }) : encode(views[0]);
    res.type("json").end(body);
  };
  router.get("/games", serve("summary"));
  router.get("/games/:season/:game", serve("game"));
  router.get("/games/:season/:game/events", serve("events"));
  const fail: ErrorRequestHandler = (error, _req, res, _next) => {
    reject(res, error instanceof SelectionError ? error.status : error instanceof URIError ? 400 : 503);
  };
  router.use(fail);
  return router;
}
