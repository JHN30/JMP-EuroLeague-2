import { and, asc, eq, gte } from "drizzle-orm";
import { db, pool } from "../db/client";
import { getDefaultSeasonCode } from "../db/season-catalog";
import { games } from "../db/season-schema";
import { liveGameKey } from "./game";
import { LiveHub } from "./hub";
import { restore, RETENTION } from "./storage/postgres";
import { LiveSession } from "./storage/session";

// Unpublished games in tip order. The hub serves those near today and plans its checks from the rest.
async function fixtures(now: number) {
  const season = await getDefaultSeasonCode();
  if (!season) return [];
  const rows = await db.select({
    code: games.gameCode, start: games.scheduledAt, status: games.status,
    raw: games.gameStatus, played: games.played,
  }).from(games).where(and(
    eq(games.competitionCode, "E"), eq(games.seasonCode, season),
    gte(games.scheduledAt, new Date(now - RETENTION)),
  )).orderBy(asc(games.scheduledAt), asc(games.gameCode)).limit(100);
  return rows.flatMap(row => {
    const key = liveGameKey(season, row.code);
    const excluded = [row.status, row.raw].some(s => /^(completed|cancelled|canceled|postponed|finished)$/i.test(s?.trim() ?? ""));
    if (!key || !row.start || row.played || excluded) return [];
    return [{ key, startAt: row.start.getTime(), eligible: true, finalAt: null }];
  });
}

export const live = new LiveHub(fixtures, season => new LiveSession(pool, season),
  async (key, full, now) => {
    const saved = await restore(pool, key, full, now);
    return saved ? { state: saved.state, finalAt: saved.lifecycle.finalSince } : undefined;
  });
