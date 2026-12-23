import fs from "node:fs";
import path from "node:path";
import express from "express";
import cors from "cors";
import { sql } from "drizzle-orm";
import { ENV } from "./config/env";
import { db } from "./db/client";
import { responseCache } from "./response-cache";
import { seasonRouter } from "./routes/seasons";

import { live } from "./live/catalog";
import { liveRouter } from "./routes/live";

const app = express();
app.disable("x-powered-by");

// Set first, so cached API answers, static files and index.html all carry them. No site, this one included, may show the
// app in a frame, and links out (club websites) pass on only this domain. HSTS and nosniff are added by Cloudflare.
app.use((req, res, next) => {
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  next();
});

// Only the dev frontend (another port) needs CORS; production is same-origin. No cookies or auth, so no credentials.
// Every route is a GET, so there are no body parsers: a request body is never read.
app.use(cors({ origin: ENV.FRONTEND_URL }));
app.use("/api/seasons", responseCache, seasonRouter);

// Outside production the health answers also say which database the server reads, so a dev backend can be checked without its .env.
const healthTarget = ENV.NODE_ENV === "production" ? {} : { target: ENV.DB_TARGET };

// Render calls this every 5 seconds, so it must not touch the database: a query that often keeps Neon from ever scaling to zero.
app.get("/api/health", (req, res) => {
  res.json({ status: "ok", ...healthTarget });
});

// Where the Live page sends visitors on game days: the separate live-games app. It comes from the server's configuration,
// never from the request, and needs no database.
app.get("/api/live", (req, res) => {
  res.json({ url: ENV.LIVE_URL });
});

// Whether the live app is awake. Render's free plan answers a sleeping service at once with its own waiting page, so the Live page
// keeps its own message up and asks here until the app itself answers its health address. Anything else (Render's page, a
// timeout, a network error) is "not ready", never an error, so the page simply asks again.
async function liveAppReady(): Promise<boolean> {
  try {
    const response = await fetch(new URL("api/health", ENV.LIVE_URL), {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) return false;
    const body = (await response.json()) as { status?: unknown } | null;
    return body?.status === "ok";
  } catch {
    return false;
  }
}

// Viewers waiting at the same time share one check, so a busy game day sends the live app one request at a time.
let liveCheck: Promise<boolean> | null = null;

app.get("/api/live/status", async (req, res) => {
  liveCheck ??= liveAppReady().finally(() => {
    liveCheck = null;
  });
  const ready = await liveCheck;
  res.setHeader("Cache-Control", "no-store");
  res.json({ ready });
});

app.use("/api/live", liveRouter(live, ENV.FRONTEND_URL));

// The database check, for manual use only; Render does not call it.
app.get("/api/health/db", async (req, res) => {
  try {
    await db.execute(sql`select 1`);
    res.json({ status: "ok", database: "connected", ...healthTarget });
  } catch {
    res.status(503).json({
      error: { code: "DATABASE_UNAVAILABLE", message: "Database unavailable" },
    });
  }
});

// Serve the built frontend (frontend/dist) when it exists, so one service hosts the whole app.
const frontendDist = path.resolve(__dirname, "../../frontend/dist");
const frontendIndex = path.join(frontendDist, "index.html");
if (fs.existsSync(frontendIndex)) {
  app.use(
    express.static(frontendDist, {
      // Vite fingerprints everything under /assets, so it can be cached for good.
      setHeaders(res, filePath) {
        if (filePath.includes(`${path.sep}assets${path.sep}`)) {
          res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
        }
      },
    }),
  );
  // Page addresses like /2026/standings are handled by the React router, so they get index.html.
  app.use((req, res, next) => {
    if ((req.method !== "GET" && req.method !== "HEAD") || req.path.startsWith("/api")) {
      next();
      return;
    }
    res.setHeader("Cache-Control", "no-cache");
    // A script or stylesheet this build doesn't have, such as an old one asked for by a tab opened before a deploy, is a
    // plain 404. Answering it with index.html would hand the browser a page where it expects JavaScript.
    if (req.path.startsWith("/assets/")) {
      res.sendStatus(404);
      return;
    }
    res.sendFile(frontendIndex);
  });
}

const server = app.listen(ENV.PORT, () => {
  console.log(`Server is running on port ${ENV.PORT}`);
  console.log(`Database: ${ENV.DB_TARGET}${ENV.DB_SCHEMA ? ` (${ENV.DB_SCHEMA})` : ""}`);
});

process.once("SIGTERM", () => {
  server.close();
  void live.close();
});
