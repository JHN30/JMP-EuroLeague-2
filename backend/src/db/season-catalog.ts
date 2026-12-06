import { and, asc, desc, eq, inArray, max, min } from "drizzle-orm";
import { db } from "./client";
import { remembered } from "./remembered";
import { games, rounds, seasons } from "./season-schema";

const COMPETITION_CODE = "E";
// The seasons the API serves, E2000 to E2026. Neon and the local copy hold the same ones; a season the database lacks answers as a season it lacks
// (omitted from the list, 404 on its own address, no rows in the records).
export const SUPPORTED_SEASONS: readonly string[] = Array.from({ length: 27 }, (_, index) => `E${2000 + index}`);

export type Season = {
  seasonCode: string;
  name: string | null;
  startYear: number | null;
  competition: { code: string; name: string | null };
};

// `startDate` and `endDate` are the phase's first and last scheduled tip-offs (ISO), null when no game of it has a date.
export type Phase = { code: string; name: string | null; startDate: string | null; endDate: string | null };
export type Round = { key: string; number: number; index: number | null; name: string | null };

export class CatalogDatabaseError extends Error {
  constructor() {
    super("Database unavailable");
  }
}

export async function catalogRead<T>(query: () => Promise<T>): Promise<T> {
  try {
    return await query();
  } catch {
    throw new CatalogDatabaseError();
  }
}

function toSeason(row: {
  seasonCode: string;
  name: string | null;
  startYear: number | null;
  competitionCode: string;
  competitionName: string | null;
}): Season {
  return {
    seasonCode: row.seasonCode,
    name: row.name,
    startYear: row.startYear,
    competition: { code: row.competitionCode, name: row.competitionName },
  };
}

const seasonFields = {
  seasonCode: seasons.seasonCode,
  name: seasons.name,
  startYear: seasons.startYear,
  competitionCode: seasons.competitionCode,
  competitionName: seasons.competitionName,
};

export const getSeasons = remembered(async function getSeasons(): Promise<Season[]> {
  const rows = await catalogRead(() =>
    db
      .select(seasonFields)
      .from(seasons)
      .where(
        and(
          eq(seasons.competitionCode, COMPETITION_CODE),
          inArray(seasons.seasonCode, SUPPORTED_SEASONS),
        ),
      )
      .orderBy(desc(seasons.seasonCode)),
  );
  return rows.map(toSeason);
});

export const getDefaultSeasonCode = remembered(async function getDefaultSeasonCode() {
  const catalog = await getSeasons();
  if (catalog.length === 0) return null;

  // Each season's first fixture decides whether it has started. Match the Games list's ascending tip-off order and tie-break.
  const firstGame = db.select({ played: games.played }).from(games)
    .where(and(eq(games.competitionCode, COMPETITION_CODE), eq(games.seasonCode, seasons.seasonCode)))
    .orderBy(asc(games.scheduledAt), asc(games.gameCode))
    .limit(1)
    .as("first_game");
  const started = await catalogRead(() =>
    db.select({ seasonCode: seasons.seasonCode })
      .from(seasons)
      .innerJoinLateral(firstGame, eq(firstGame.played, true))
      .where(and(eq(seasons.competitionCode, COMPETITION_CODE), inArray(seasons.seasonCode, catalog.map((season) => season.seasonCode))))
      .orderBy(desc(seasons.seasonCode))
      .limit(1),
  );
  return started[0]?.seasonCode ?? catalog[0].seasonCode;
});

export const getSeason = remembered(async function getSeason(seasonCode: string): Promise<Season | null> {
  const rows = await catalogRead(() =>
    db
      .select(seasonFields)
      .from(seasons)
      .where(
        and(
          eq(seasons.competitionCode, COMPETITION_CODE),
          eq(seasons.seasonCode, seasonCode),
        ),
      )
      .limit(1),
  );
  return rows[0] ? toSeason(rows[0]) : null;
});

function compareText(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

export const getPhases = remembered(async function getPhases(seasonCode: string): Promise<Phase[]> {
  const scope = and(
    eq(rounds.competitionCode, COMPETITION_CODE),
    eq(rounds.seasonCode, seasonCode),
  );
  const gameScope = and(
    eq(games.competitionCode, COMPETITION_CODE),
    eq(games.seasonCode, seasonCode),
  );
  const [roundRows, gameRows] = await Promise.all([
    catalogRead(() =>
      db.select({ code: rounds.phaseCode, number: rounds.roundNumber }).from(rounds).where(scope),
    ),
    catalogRead(() =>
      db.select({ code: games.phaseCode, name: games.phaseName, first: min(games.scheduledAt), last: max(games.scheduledAt) })
        .from(games)
        .where(gameScope)
        .groupBy(games.phaseCode, games.phaseName),
    ),
  ]);

  type Entry = { firstRound: number | null; names: Set<string>; startDate: string | null; endDate: string | null };
  const empty = (): Entry => ({ firstRound: null, names: new Set<string>(), startDate: null, endDate: null });
  const phases = new Map<string, Entry>();
  for (const row of roundRows) {
    const phase = phases.get(row.code) ?? empty();
    if (phase.firstRound === null || row.number < phase.firstRound) {
      phase.firstRound = row.number;
    }
    phases.set(row.code, phase);
  }
  for (const row of gameRows) {
    if (row.code === null) continue;
    const phase = phases.get(row.code) ?? empty();
    if (row.name !== null) phase.names.add(row.name);
    // A phase whose games carry several names spans all of them. ISO strings of one format compare as dates.
    const first = row.first === null ? null : new Date(row.first).toISOString();
    const last = row.last === null ? null : new Date(row.last).toISOString();
    if (first !== null && (phase.startDate === null || first < phase.startDate)) phase.startDate = first;
    if (last !== null && (phase.endDate === null || last > phase.endDate)) phase.endDate = last;
    phases.set(row.code, phase);
  }
  return [...phases.entries()]
    .sort(([leftCode, left], [rightCode, right]) =>
      (left.firstRound ?? Infinity) - (right.firstRound ?? Infinity) || compareText(leftCode, rightCode),
    )
    .map(([code, phase]) => ({
      code,
      name: phase.names.size === 1 ? [...phase.names][0] : null,
      startDate: phase.startDate,
      endDate: phase.endDate,
    }));
});

export const getRounds = remembered(async function getRounds(seasonCode: string, phaseCode: string): Promise<Round[]> {
  const rows = await catalogRead(() =>
    db.select({
      key: rounds.roundKey,
      number: rounds.roundNumber,
      index: rounds.roundIndex,
      name: rounds.name,
    })
      .from(rounds)
      .where(and(
        eq(rounds.competitionCode, COMPETITION_CODE),
        eq(rounds.seasonCode, seasonCode),
        eq(rounds.phaseCode, phaseCode),
      )),
  );
  return rows.sort((left, right) =>
    (left.index ?? Infinity) - (right.index ?? Infinity) ||
    left.number - right.number ||
    compareText(left.key, right.key),
  );
});
