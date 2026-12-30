import { and, asc, desc, eq, gte, inArray, sql, type SQL } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { db } from "./client";
import { remembered } from "./remembered";
import { catalogRead } from "./season-catalog";
import {
  gamePlayerAdvanced,
  gamePlayerOnCourt,
  gameTeamAdvanced,
  gameTeamLineupStints,
  gameTeamPossessions,
  gameTeamScoreFlow,
  gameTeamShotSplits,
  lineupRatings,
  playerOnOff,
  playerRapm,
  playerRoundRatings,
  playerRoundStats,
  playerRoundWinShares,
  standingsStats,
  teamPbpStats,
  TEAM_SPLIT_FIELDS,
} from "./season-advanced-schema";

// Read-only access to the advanced tables. They are filled for every supported season (E2018 onward); callers pass a supported season.
// Round tables are cumulative (a row is the state after round_number), so nothing here sums across rounds or scopes.
const COMPETITION_CODE = "E";
const RAPM_SCOPE = "all";

export type StandingsStatsRow = typeof standingsStats.$inferSelect;
export type PlayerRoundStatsRow = typeof playerRoundStats.$inferSelect;
export type PlayerRoundRatingsRow = typeof playerRoundRatings.$inferSelect;
export type PlayerRoundWinSharesRow = typeof playerRoundWinShares.$inferSelect;
export type TeamPbpStatsRow = typeof teamPbpStats.$inferSelect;
export type PlayerOnOffRow = typeof playerOnOff.$inferSelect;
export type LineupRatingsRow = typeof lineupRatings.$inferSelect;
export type PlayerRapmRow = typeof playerRapm.$inferSelect;
export type GamePlayerAdvancedRow = typeof gamePlayerAdvanced.$inferSelect;
export type GameTeamAdvancedRow = typeof gameTeamAdvanced.$inferSelect;

type ScopedTable = { competitionCode: AnyPgColumn; seasonCode: AnyPgColumn; scope: AnyPgColumn };

function inScope(table: ScopedTable, seasonCode: string, scope: string): SQL[] {
  return [
    eq(table.competitionCode, COMPETITION_CODE),
    eq(table.seasonCode, seasonCode),
    eq(table.scope, scope),
  ];
}

const nullsLast = (column: AnyPgColumn) => sql`${column} DESC NULLS LAST`;

// Scopes and rounds come from the stats table itself: app_rounds lists rounds that have not been played
// and has no "all" or "PS" scope. The current table of a scope is its highest round.
export const getStatsScopes = remembered(async function getStatsScopes(seasonCode: string): Promise<string[]> {
  const rows = await catalogRead(() =>
    db.selectDistinct({ scope: standingsStats.scope })
      .from(standingsStats)
      .where(and(eq(standingsStats.competitionCode, COMPETITION_CODE), eq(standingsStats.seasonCode, seasonCode))),
  );
  return rows.map((row) => row.scope);
});

export async function getTeamStatsScopes(seasonCode: string, clubCode: string): Promise<string[]> {
  const rows = await catalogRead(() =>
    db.selectDistinct({ scope: standingsStats.scope })
      .from(standingsStats)
      .where(and(
        eq(standingsStats.competitionCode, COMPETITION_CODE),
        eq(standingsStats.seasonCode, seasonCode),
        eq(standingsStats.clubCode, clubCode),
      )),
  );
  return rows.map((row) => row.scope);
}

// Another game can count without advancing the round. Read the latest cumulative totals alongside the player's
// scopes on each response miss. Each game counts once per team, and the window counts rounds before DISTINCT ON.
export async function getPlayerStatsScopes(seasonCode: string, personKey: string) {
  const player = db.selectDistinct({ scope: playerRoundStats.scope })
    .from(playerRoundStats)
    .where(and(
      eq(playerRoundStats.competitionCode, COMPETITION_CODE),
      eq(playerRoundStats.seasonCode, seasonCode),
      eq(playerRoundStats.personKey, personKey),
    )).as("player_scopes");
  const latest = db.selectDistinctOn([standingsStats.scope], {
    scope: standingsStats.scope,
    round: standingsStats.roundNumber,
    games: sql<number>`(sum(${standingsStats.gamesPlayed}) / 2)::int`.as("games"),
    rounds: sql<number>`(count(*) over (partition by ${standingsStats.scope}))::int`.as("rounds"),
  })
    .from(standingsStats)
    .where(and(eq(standingsStats.competitionCode, COMPETITION_CODE), eq(standingsStats.seasonCode, seasonCode)))
    .groupBy(standingsStats.scope, standingsStats.roundNumber)
    .orderBy(standingsStats.scope, desc(standingsStats.roundNumber))
    .as("latest");
  // Keep player scopes without standings and the season's round count even for players without stats.
  const rows = await catalogRead(() =>
    db.select({ playerScope: player.scope, scope: latest.scope, round: latest.round, games: latest.games, rounds: latest.rounds })
      .from(player)
      .fullJoin(latest, eq(player.scope, latest.scope)),
  );
  return {
    available: new Set(rows.map((row) => row.playerScope).filter((scope) => scope !== null)),
    latest: new Map(rows.map((row) => [row.scope, row])),
  };
}

export const getStatsRounds = remembered(async function getStatsRounds(seasonCode: string, scope: string): Promise<number[]> {
  const rows = await catalogRead(() =>
    db.selectDistinct({ round: standingsStats.roundNumber })
      .from(standingsStats)
      .where(and(...inScope(standingsStats, seasonCode, scope)))
      .orderBy(asc(standingsStats.roundNumber)),
  );
  return rows.map((row) => row.round);
});

export async function getStandingsStats(seasonCode: string, scope: string, round: number): Promise<StandingsStatsRow[]> {
  return catalogRead(() =>
    db.select()
      .from(standingsStats)
      .where(and(...inScope(standingsStats, seasonCode, scope), eq(standingsStats.roundNumber, round)))
      .orderBy(nullsLast(standingsStats.netRating), asc(standingsStats.clubCode)),
  );
}

// The team and player round readers return one entity across every round of a scope, oldest first, for trends. A club's rows come
// from app_standings_stats, which holds its record, ratings and splits after each round.
export async function getTeamRounds(seasonCode: string, scope: string, clubCode: string): Promise<StandingsStatsRow[]> {
  return catalogRead(() =>
    db.select()
      .from(standingsStats)
      .where(and(...inScope(standingsStats, seasonCode, scope), eq(standingsStats.clubCode, clubCode)))
      .orderBy(asc(standingsStats.roundNumber)),
  );
}

// A club's home, away, last-5 and last-10 splits after one round: the row's key fields and split fields only.
export function teamSplits(row: StandingsStatsRow) {
  const { competitionCode, seasonCode, scope, roundNumber, clubCode } = row;
  return { competitionCode, seasonCode, scope, roundNumber, clubCode, ...Object.fromEntries(TEAM_SPLIT_FIELDS.map((field) => [field, row[field]])) };
}

// What a club did in one round alone, from its cumulative rows: each row holds the points and possessions of
// every game up to its round, so a round's own numbers are the difference from the row before (the first round's row stands alone).
// A round with no new possessions (the club did not play it) has no ratings, and `roundGames` is 0.
export type TeamRoundOwnRatings = {
  roundGames: number;
  roundPossessions: number | null;
  roundOffensiveRating: number | null;
  roundDefensiveRating: number | null;
  roundNetRating: number | null;
};

type CumulativeRound = Pick<StandingsStatsRow, "gamesPlayed" | "pointsFor" | "pointsAgainst" | "possessions">;

export function teamRoundOwnRatings(rows: CumulativeRound[]): TeamRoundOwnRatings[] {
  const present = (value: number | null | undefined): value is number => value !== null && value !== undefined && Number.isFinite(value);
  const round2 = (value: number) => Math.round(value * 100) / 100;
  return rows.map((row, index) => {
    const before = index === 0 ? { gamesPlayed: 0, pointsFor: 0, pointsAgainst: 0, possessions: 0 } : rows[index - 1];
    const roundGames = row.gamesPlayed - before.gamesPlayed;
    const known = [row.pointsFor, row.pointsAgainst, row.possessions, before.pointsFor, before.pointsAgainst, before.possessions].every(present);
    if (!known) return { roundGames, roundPossessions: null, roundOffensiveRating: null, roundDefensiveRating: null, roundNetRating: null };
    const possessions = row.possessions! - before.possessions!;
    if (!(possessions > 0)) return { roundGames, roundPossessions: null, roundOffensiveRating: null, roundDefensiveRating: null, roundNetRating: null };
    const offensive = ((row.pointsFor! - before.pointsFor!) / possessions) * 100;
    const defensive = ((row.pointsAgainst! - before.pointsAgainst!) / possessions) * 100;
    return {
      roundGames,
      roundPossessions: round2(possessions),
      roundOffensiveRating: round2(offensive),
      roundDefensiveRating: round2(defensive),
      roundNetRating: round2(offensive - defensive),
    };
  });
}

export async function getPlayerRoundStats(seasonCode: string, scope: string, personKey: string): Promise<PlayerRoundStatsRow[]> {
  return catalogRead(() =>
    db.select()
      .from(playerRoundStats)
      .where(and(...inScope(playerRoundStats, seasonCode, scope), eq(playerRoundStats.personKey, personKey)))
      .orderBy(asc(playerRoundStats.roundNumber)),
  );
}

export async function getPlayerRoundRatings(seasonCode: string, scope: string, personKey: string): Promise<PlayerRoundRatingsRow[]> {
  return catalogRead(() =>
    db.select()
      .from(playerRoundRatings)
      .where(and(...inScope(playerRoundRatings, seasonCode, scope), eq(playerRoundRatings.personKey, personKey)))
      .orderBy(asc(playerRoundRatings.roundNumber)),
  );
}

export async function getPlayerRoundWinShares(seasonCode: string, scope: string, personKey: string): Promise<PlayerRoundWinSharesRow[]> {
  return catalogRead(() =>
    db.select()
      .from(playerRoundWinShares)
      .where(and(...inScope(playerRoundWinShares, seasonCode, scope), eq(playerRoundWinShares.personKey, personKey)))
      .orderBy(asc(playerRoundWinShares.roundNumber)),
  );
}

export type PlayerAdvancedRound = {
  round: number;
  clubCode: string | null;
  gamesPlayed: number | null;
  secondsPlayed: number | null;
  usgPct: number | null;
  per: number | null;
  winShares: number | null;
  winSharesPer40: number | null;
};

// The player's running PER, Win Shares and USG% after the last round of `RS` and `all` in each given season, in one query.
export async function getPlayerCareerLastAdvancedRounds(
  seasonCodes: string[],
  personKey: string,
): Promise<Map<string, { RS: PlayerAdvancedRound | null; all: PlayerAdvancedRound | null }>> {
  const bySeason = new Map<string, { RS: PlayerAdvancedRound | null; all: PlayerAdvancedRound | null }>();
  if (seasonCodes.length === 0) return bySeason;

  const seasonsArray = `{${seasonCodes.join(",")}}`;
  const result = await catalogRead(() =>
    db.execute(sql`
      with latest as (
        select distinct on (s.season_code, s.scope)
               s.season_code,
               s.scope,
               s.round_number,
               s.club_code,
               s.games_played,
               s.seconds_played,
               s.usg_pct
        from app_player_round_stats s
        where s.competition_code = ${COMPETITION_CODE}
          and s.season_code = any(${seasonsArray}::text[])
          and s.scope in ('RS', 'all')
          and s.person_key = ${personKey}
        order by s.season_code, s.scope, s.round_number desc
      )
      select l.season_code as "seasonCode",
             l.scope as "scope",
             l.round_number as "round",
             l.club_code as "clubCode",
             l.games_played as "gamesPlayed",
             l.seconds_played as "secondsPlayed",
             l.usg_pct as "usgPct",
             r.per as "per",
             w.win_shares as "winShares",
             w.win_shares_per_40 as "winSharesPer40"
      from latest l
      left join app_player_round_ratings r
        on r.competition_code = ${COMPETITION_CODE}
       and r.season_code = l.season_code
       and r.scope = l.scope
       and r.round_number = l.round_number
       and r.person_key = ${personKey}
      left join app_player_round_win_shares w
        on w.competition_code = ${COMPETITION_CODE}
       and w.season_code = l.season_code
       and w.scope = l.scope
       and w.round_number = l.round_number
       and w.person_key = ${personKey}
    `),
  );

  const num = (value: unknown): number | null => (value === null || value === undefined ? null : Number(value));
  type Row = Record<string, unknown>;
  for (const row of result.rows as Row[]) {
    const seasonCode = String(row.seasonCode);
    const scope = row.scope === "RS" ? "RS" : row.scope === "all" ? "all" : null;
    if (!scope) continue;
    let entry = bySeason.get(seasonCode);
    if (!entry) {
      entry = { RS: null, all: null };
      bySeason.set(seasonCode, entry);
    }
    entry[scope] = {
      round: Number(row.round),
      clubCode: (row.clubCode as string | null) ?? null,
      gamesPlayed: num(row.gamesPlayed),
      secondsPlayed: num(row.secondsPlayed),
      usgPct: num(row.usgPct),
      per: num(row.per),
      winShares: num(row.winShares),
      winSharesPer40: num(row.winSharesPer40),
    };
  }
  return bySeason;
}

// Leaderboards read one round only: each player's row there already holds his cumulative totals, so
// rounds are never added together. `minSeconds` drops small samples before ranking and limiting.
export async function getPerLeaders(
  seasonCode: string,
  scope: string,
  round: number,
  minSeconds: number,
  limit: number,
) {
  return catalogRead(() =>
    db.select({
      personKey: playerRoundRatings.personKey,
      playerName: playerRoundRatings.playerName,
      clubCode: playerRoundRatings.clubCode,
      gamesPlayed: playerRoundRatings.gamesPlayed,
      secondsPlayed: playerRoundRatings.secondsPlayed,
      per: playerRoundRatings.per,
    })
      .from(playerRoundRatings)
      .where(and(
        ...inScope(playerRoundRatings, seasonCode, scope),
        eq(playerRoundRatings.roundNumber, round),
        gte(playerRoundRatings.secondsPlayed, minSeconds),
      ))
      .orderBy(nullsLast(playerRoundRatings.per), asc(playerRoundRatings.personKey))
      .limit(limit),
  );
}

// The player round columns a leaderboard can rank, by metric key. Every one is a running value after the round, read at one
// round only (see getPerLeaders). Rates (usage, shooting percentages, per-100 figures) are published, never recomputed here.
export const ROUND_STAT_METRICS = {
  pointsPer100: playerRoundStats.pointsPer100,
  reboundsPer100: playerRoundStats.reboundsPer100,
  assistsPer100: playerRoundStats.assistsPer100,
  stealsPer100: playerRoundStats.stealsPer100,
  blocksPer100: playerRoundStats.blocksPer100,
  turnoversPer100: playerRoundStats.turnoversPer100,
  usgPct: playerRoundStats.usgPct,
  astPct: playerRoundStats.astPct,
  trbPct: playerRoundStats.trbPct,
  orbPct: playerRoundStats.orbPct,
  drbPct: playerRoundStats.drbPct,
  stlPct: playerRoundStats.stlPct,
  blkPct: playerRoundStats.blkPct,
  tovPct: playerRoundStats.tovPct,
  tsPct: playerRoundStats.tsPct,
  efgPct: playerRoundStats.efgPct,
  pie: playerRoundStats.pie,
  gameScoreAverage: playerRoundStats.gameScoreAverage,
} as const;
export type RoundStatMetric = keyof typeof ROUND_STAT_METRICS;

// Per-100-possession figures the pipeline does not publish, worked out from the round table's running counts and the
// possessions the player was on the floor for. Leaderboards only: the player pages keep to the published columns.
const roundPer100 = (count: SQL) => sql<number>`100 * (${count}) / nullif(${playerRoundStats.possessionsPlayed}, 0)`.mapWith(Number);
const twoPointersMade = sql`${playerRoundStats.fieldGoalsMade} - ${playerRoundStats.threePointersMade}`;
const twoPointersAttempted = sql`${playerRoundStats.fieldGoalsAttempted} - ${playerRoundStats.threePointersAttempted}`;
export const ROUND_PER_100_METRICS = {
  twoPointersAttemptedPer100: roundPer100(twoPointersAttempted),
  twoPointersMadePer100: roundPer100(twoPointersMade),
  threePointersAttemptedPer100: roundPer100(sql`${playerRoundStats.threePointersAttempted}`),
  threePointersMadePer100: roundPer100(sql`${playerRoundStats.threePointersMade}`),
  freeThrowsAttemptedPer100: roundPer100(sql`${playerRoundStats.freeThrowsAttempted}`),
  freeThrowsMadePer100: roundPer100(sql`${playerRoundStats.freeThrowsMade}`),
  offensiveReboundsPer100: roundPer100(sql`${playerRoundStats.offensiveRebounds}`),
  defensiveReboundsPer100: roundPer100(sql`${playerRoundStats.defensiveRebounds}`),
  foulsPer100: roundPer100(sql`${playerRoundStats.foulsCommitted}`),
} as const;
export type RoundPer100Metric = keyof typeof ROUND_PER_100_METRICS;

export async function getRoundStatLeaders(
  seasonCode: string,
  scope: string,
  round: number,
  metric: RoundStatMetric | RoundPer100Metric,
  minSeconds: number,
  ascending: boolean,
  limit: number,
) {
  const column = metric in ROUND_STAT_METRICS ? ROUND_STAT_METRICS[metric as RoundStatMetric] : ROUND_PER_100_METRICS[metric as RoundPer100Metric];
  return catalogRead(() =>
    db.select({
      personKey: playerRoundStats.personKey,
      playerName: playerRoundStats.playerName,
      clubCode: playerRoundStats.clubCode,
      gamesPlayed: playerRoundStats.gamesPlayed,
      secondsPlayed: playerRoundStats.secondsPlayed,
      value: column,
    })
      .from(playerRoundStats)
      .where(and(
        ...inScope(playerRoundStats, seasonCode, scope),
        eq(playerRoundStats.roundNumber, round),
        gte(playerRoundStats.secondsPlayed, minSeconds),
      ))
      .orderBy(ascending ? sql`${column} ASC NULLS LAST` : sql`${column} DESC NULLS LAST`, asc(playerRoundStats.personKey))
      .limit(limit),
  );
}

// Every player's rate and per-100 columns (both published and derived) after one round, in one query for batching all
// round-table leader cards at once.
export async function getRoundStatBoardRows(seasonCode: string, scope: string, round: number, minSeconds = 0) {
  return catalogRead(() =>
    db.select({
      personKey: playerRoundStats.personKey,
      playerName: playerRoundStats.playerName,
      clubCode: playerRoundStats.clubCode,
      gamesPlayed: playerRoundStats.gamesPlayed,
      secondsPlayed: playerRoundStats.secondsPlayed,
      ...ROUND_STAT_METRICS,
      ...ROUND_PER_100_METRICS,
    })
      .from(playerRoundStats)
      .where(and(
        ...inScope(playerRoundStats, seasonCode, scope),
        eq(playerRoundStats.roundNumber, round),
        gte(playerRoundStats.secondsPlayed, minSeconds),
      ))
      .orderBy(asc(playerRoundStats.personKey)),
  );
}

// Each player's games and club in a scope after one round, for enriching RAPM in one lookup.
export async function getPlayerGamesAndClubs(
  seasonCode: string,
  scope: string,
  round: number,
): Promise<Map<string, { gamesPlayed: number; clubCode: string | null }>> {
  const rows = await catalogRead(() =>
    db.select({
      personKey: playerRoundStats.personKey,
      gamesPlayed: playerRoundStats.gamesPlayed,
      clubCode: playerRoundStats.clubCode,
    })
      .from(playerRoundStats)
      .where(and(
        ...inScope(playerRoundStats, seasonCode, scope),
        eq(playerRoundStats.roundNumber, round),
      )),
  );
  return new Map(rows.map((row) => [row.personKey, { gamesPlayed: Number(row.gamesPlayed) || 0, clubCode: row.clubCode }]));
}

// Every player's published rate and per-100 columns after one round (those who played at least `minSeconds`), to rank one
// player among them in memory.
export async function getRoundStatRows(seasonCode: string, scope: string, round: number, minSeconds: number) {
  return catalogRead(() =>
    db.select({
      personKey: playerRoundStats.personKey,
      pointsPer100: playerRoundStats.pointsPer100,
      reboundsPer100: playerRoundStats.reboundsPer100,
      assistsPer100: playerRoundStats.assistsPer100,
      stealsPer100: playerRoundStats.stealsPer100,
      blocksPer100: playerRoundStats.blocksPer100,
      turnoversPer100: playerRoundStats.turnoversPer100,
      usgPct: playerRoundStats.usgPct,
      astPct: playerRoundStats.astPct,
      trbPct: playerRoundStats.trbPct,
      orbPct: playerRoundStats.orbPct,
      drbPct: playerRoundStats.drbPct,
      stlPct: playerRoundStats.stlPct,
      blkPct: playerRoundStats.blkPct,
      tovPct: playerRoundStats.tovPct,
      tsPct: playerRoundStats.tsPct,
      efgPct: playerRoundStats.efgPct,
      pie: playerRoundStats.pie,
      gameScoreAverage: playerRoundStats.gameScoreAverage,
    })
      .from(playerRoundStats)
      .where(and(
        ...inScope(playerRoundStats, seasonCode, scope),
        eq(playerRoundStats.roundNumber, round),
        gte(playerRoundStats.secondsPlayed, minSeconds),
      )),
  );
}

// The advanced figures of every player of one club after one round: the round table's row for the club (usage, shooting,
// rates, per-100 numbers, PIE, game score) with each player's PER and Win Shares from their own tables, the on/off for
// this club in the scope, and the whole-season RAPM (its scope is always "all"), joined on the player key.
export async function getClubPlayersAdvanced(seasonCode: string, scope: string, round: number, clubCode: string) {
  const stats = await catalogRead(() =>
    db.select({
      personKey: playerRoundStats.personKey,
      playerName: playerRoundStats.playerName,
      gamesPlayed: playerRoundStats.gamesPlayed,
      secondsPlayed: playerRoundStats.secondsPlayed,
      usgPct: playerRoundStats.usgPct,
      tsPct: playerRoundStats.tsPct,
      efgPct: playerRoundStats.efgPct,
      astPct: playerRoundStats.astPct,
      stlPct: playerRoundStats.stlPct,
      blkPct: playerRoundStats.blkPct,
      tovPct: playerRoundStats.tovPct,
      orbPct: playerRoundStats.orbPct,
      drbPct: playerRoundStats.drbPct,
      trbPct: playerRoundStats.trbPct,
      possessionsPlayed: playerRoundStats.possessionsPlayed,
      pointsPer100: playerRoundStats.pointsPer100,
      reboundsPer100: playerRoundStats.reboundsPer100,
      assistsPer100: playerRoundStats.assistsPer100,
      stealsPer100: playerRoundStats.stealsPer100,
      blocksPer100: playerRoundStats.blocksPer100,
      turnoversPer100: playerRoundStats.turnoversPer100,
      pie: playerRoundStats.pie,
      gameScoreAverage: playerRoundStats.gameScoreAverage,
    })
      .from(playerRoundStats)
      .where(and(...inScope(playerRoundStats, seasonCode, scope), eq(playerRoundStats.roundNumber, round), eq(playerRoundStats.clubCode, clubCode))),
  );
  if (stats.length === 0) return [];
  const keys = stats.map((row) => row.personKey);
  const [ratings, shares, onOff, rapm] = await Promise.all([
    catalogRead(() =>
      db.select({ personKey: playerRoundRatings.personKey, per: playerRoundRatings.per })
        .from(playerRoundRatings)
        .where(and(...inScope(playerRoundRatings, seasonCode, scope), eq(playerRoundRatings.roundNumber, round), inArray(playerRoundRatings.personKey, keys))),
    ),
    catalogRead(() =>
      db.select({
        personKey: playerRoundWinShares.personKey,
        winShares: playerRoundWinShares.winShares,
        offWinShares: playerRoundWinShares.offWinShares,
        defWinShares: playerRoundWinShares.defWinShares,
        winSharesPer40: playerRoundWinShares.winSharesPer40,
      })
        .from(playerRoundWinShares)
        .where(and(...inScope(playerRoundWinShares, seasonCode, scope), eq(playerRoundWinShares.roundNumber, round), inArray(playerRoundWinShares.personKey, keys))),
    ),
    catalogRead(() =>
      db.select({
        personKey: playerOnOff.personKey,
        onSeconds: playerOnOff.onSeconds,
        onNetRating: playerOnOff.onNetRating,
        offNetRating: playerOnOff.offNetRating,
        netRatingDiff: playerOnOff.netRatingDiff,
      })
        .from(playerOnOff)
        .where(and(...inScope(playerOnOff, seasonCode, scope), eq(playerOnOff.clubCode, clubCode), inArray(playerOnOff.personKey, keys))),
    ),
    catalogRead(() =>
      db.select({ personKey: playerRapm.personKey, rapm: playerRapm.rapm, rapmOffense: playerRapm.offense, rapmDefense: playerRapm.defense })
        .from(playerRapm)
        .where(and(...inScope(playerRapm, seasonCode, "all"), inArray(playerRapm.personKey, keys))),
    ),
  ]);
  const perByKey = new Map(ratings.map((row) => [row.personKey, row.per]));
  const sharesByKey = new Map(shares.map((row) => [row.personKey, row]));
  const onOffByKey = new Map(onOff.map((row) => [row.personKey, row]));
  const rapmByKey = new Map(rapm.map((row) => [row.personKey, row]));
  return stats.map((row) => ({
    ...row,
    per: perByKey.get(row.personKey) ?? null,
    winShares: sharesByKey.get(row.personKey)?.winShares ?? null,
    offWinShares: sharesByKey.get(row.personKey)?.offWinShares ?? null,
    defWinShares: sharesByKey.get(row.personKey)?.defWinShares ?? null,
    winSharesPer40: sharesByKey.get(row.personKey)?.winSharesPer40 ?? null,
    onSeconds: onOffByKey.get(row.personKey)?.onSeconds ?? null,
    onNetRating: onOffByKey.get(row.personKey)?.onNetRating ?? null,
    offNetRating: onOffByKey.get(row.personKey)?.offNetRating ?? null,
    netRatingDiff: onOffByKey.get(row.personKey)?.netRatingDiff ?? null,
    rapm: rapmByKey.get(row.personKey)?.rapm ?? null,
    rapmOffense: rapmByKey.get(row.personKey)?.rapmOffense ?? null,
    rapmDefense: rapmByKey.get(row.personKey)?.rapmDefense ?? null,
  }));
}

export async function getWinShareLeaders(
  seasonCode: string,
  scope: string,
  round: number,
  minSeconds: number,
  limit: number,
) {
  return catalogRead(() =>
    db.select({
      personKey: playerRoundWinShares.personKey,
      playerName: playerRoundWinShares.playerName,
      clubCode: playerRoundWinShares.clubCode,
      gamesPlayed: playerRoundWinShares.gamesPlayed,
      secondsPlayed: playerRoundWinShares.secondsPlayed,
      winShares: playerRoundWinShares.winShares,
      offWinShares: playerRoundWinShares.offWinShares,
      defWinShares: playerRoundWinShares.defWinShares,
      winSharesPer40: playerRoundWinShares.winSharesPer40,
    })
      .from(playerRoundWinShares)
      .where(and(
        ...inScope(playerRoundWinShares, seasonCode, scope),
        eq(playerRoundWinShares.roundNumber, round),
        gte(playerRoundWinShares.secondsPlayed, minSeconds),
      ))
      .orderBy(nullsLast(playerRoundWinShares.winSharesPer40), asc(playerRoundWinShares.personKey))
      .limit(limit),
  );
}

// app_player_rapm has no club, so leaderboards borrow each player's club from the round table's latest row.
export async function getPlayerClubs(seasonCode: string, scope: string, round: number, personKeys: string[]): Promise<Map<string, string | null>> {
  if (personKeys.length === 0) return new Map();
  const rows = await catalogRead(() =>
    db.select({ personKey: playerRoundStats.personKey, clubCode: playerRoundStats.clubCode })
      .from(playerRoundStats)
      .where(and(
        ...inScope(playerRoundStats, seasonCode, scope),
        eq(playerRoundStats.roundNumber, round),
        inArray(playerRoundStats.personKey, personKeys),
      )),
  );
  return new Map(rows.map((row) => [row.personKey, row.clubCode]));
}

// Each player's games in a scope after one round, for a table that has none of its own (RAPM).
export async function getPlayerGames(seasonCode: string, scope: string, round: number, personKeys: string[]): Promise<Map<string, number>> {
  if (personKeys.length === 0) return new Map();
  const rows = await catalogRead(() =>
    db.select({ personKey: playerRoundStats.personKey, gamesPlayed: playerRoundStats.gamesPlayed })
      .from(playerRoundStats)
      .where(and(
        ...inScope(playerRoundStats, seasonCode, scope),
        eq(playerRoundStats.roundNumber, round),
        inArray(playerRoundStats.personKey, personKeys),
      )),
  );
  return new Map(rows.map((row) => [row.personKey, Number(row.gamesPlayed) || 0]));
}

export async function getTeamPbpStats(seasonCode: string, scope: string, clubCode: string): Promise<TeamPbpStatsRow | null> {
  const rows = await catalogRead(() =>
    db.select()
      .from(teamPbpStats)
      .where(and(...inScope(teamPbpStats, seasonCode, scope), eq(teamPbpStats.clubCode, clubCode)))
      .limit(1),
  );
  return rows[0] ?? null;
}

export type GameFlowRow = Pick<
  TeamPbpStatsRow,
  | "clubCode"
  | "games"
  | "timeLeadingSeconds"
  | "timeTrailingSeconds"
  | "timeTiedSeconds"
  | "leadChangesPerGame"
  | "largestLead"
  | "tiesPerGame"
  | "longestRun"
  | "runs6Plus"
  | "clutchSeconds"
  | "clutchPointsFor"
  | "clutchPointsAgainst"
  | "assistedFgPct"
  | "avgPossessionSeconds"
>;

// Every club's play-by-play game flow in a scope: time leading, tied and trailing, lead changes, runs and clutch time.
export async function getGameFlow(seasonCode: string, scope: string): Promise<GameFlowRow[]> {
  return catalogRead(() =>
    db.select({
      clubCode: teamPbpStats.clubCode,
      games: teamPbpStats.games,
      timeLeadingSeconds: teamPbpStats.timeLeadingSeconds,
      timeTrailingSeconds: teamPbpStats.timeTrailingSeconds,
      timeTiedSeconds: teamPbpStats.timeTiedSeconds,
      leadChangesPerGame: teamPbpStats.leadChangesPerGame,
      largestLead: teamPbpStats.largestLead,
      tiesPerGame: teamPbpStats.tiesPerGame,
      longestRun: teamPbpStats.longestRun,
      runs6Plus: teamPbpStats.runs6Plus,
      clutchSeconds: teamPbpStats.clutchSeconds,
      clutchPointsFor: teamPbpStats.clutchPointsFor,
      clutchPointsAgainst: teamPbpStats.clutchPointsAgainst,
      assistedFgPct: teamPbpStats.assistedFgPct,
      avgPossessionSeconds: teamPbpStats.avgPossessionSeconds,
    })
      .from(teamPbpStats)
      .where(and(...inScope(teamPbpStats, seasonCode, scope)))
      .orderBy(asc(teamPbpStats.clubCode)),
  );
}

export type PlayerOnOffFilter = {
  clubCode?: string;
  personKey?: string;
  // On-court seconds; rows below it (or with no on-court time) are left out.
  minSeconds?: number;
  limit: number;
};

// A traded player has one row per club, so a personKey filter can return several rows.
export async function getPlayerOnOff(seasonCode: string, scope: string, filter: PlayerOnOffFilter): Promise<PlayerOnOffRow[]> {
  const conditions = inScope(playerOnOff, seasonCode, scope);
  if (filter.clubCode !== undefined) conditions.push(eq(playerOnOff.clubCode, filter.clubCode));
  if (filter.personKey !== undefined) conditions.push(eq(playerOnOff.personKey, filter.personKey));
  if (filter.minSeconds !== undefined) conditions.push(gte(playerOnOff.onSeconds, filter.minSeconds));
  return catalogRead(() =>
    db.select()
      .from(playerOnOff)
      .where(and(...conditions))
      .orderBy(nullsLast(playerOnOff.netRatingDiff), asc(playerOnOff.personKey), asc(playerOnOff.clubCode))
      .limit(filter.limit),
  );
}

// Every player's on/off line in a scope, for leaderboards and ranks: only the columns they read.
export async function getOnOffLeaders(seasonCode: string, scope: string, minSeconds: number, limit: number) {
  return catalogRead(() =>
    db.select({
      personKey: playerOnOff.personKey,
      playerName: playerOnOff.playerName,
      clubCode: playerOnOff.clubCode,
      games: playerOnOff.games,
      onSeconds: playerOnOff.onSeconds,
      netRatingDiff: playerOnOff.netRatingDiff,
      onNetRating: playerOnOff.onNetRating,
      offNetRating: playerOnOff.offNetRating,
    })
      .from(playerOnOff)
      .where(and(...inScope(playerOnOff, seasonCode, scope), gte(playerOnOff.onSeconds, minSeconds)))
      .orderBy(nullsLast(playerOnOff.netRatingDiff), asc(playerOnOff.personKey), asc(playerOnOff.clubCode))
      .limit(limit),
  );
}

export type LineupFilter = {
  clubCode: string;
  lineupSize: 2 | 3 | 5;
  // Lineups are not filtered for sample size in Neon, so a minimum is always applied here.
  minPossessions: number;
  limit: number;
};

export async function getLineupRatings(seasonCode: string, scope: string, filter: LineupFilter): Promise<LineupRatingsRow[]> {
  return catalogRead(() =>
    db.select()
      .from(lineupRatings)
      .where(and(
        ...inScope(lineupRatings, seasonCode, scope),
        eq(lineupRatings.clubCode, filter.clubCode),
        eq(lineupRatings.lineupSize, filter.lineupSize),
        gte(lineupRatings.possessionsFor, filter.minPossessions),
      ))
      .orderBy(nullsLast(lineupRatings.netRating), desc(lineupRatings.possessionsFor), asc(lineupRatings.lineup))
      .limit(filter.limit),
  );
}

export type PlayerRapmFilter = {
  personKey?: string;
  // Tracked seconds; players below it are left out.
  minSeconds?: number;
  limit: number;
};

export async function getPlayerRapm(seasonCode: string, filter: PlayerRapmFilter): Promise<PlayerRapmRow[]> {
  const conditions = inScope(playerRapm, seasonCode, RAPM_SCOPE);
  if (filter.personKey !== undefined) conditions.push(eq(playerRapm.personKey, filter.personKey));
  if (filter.minSeconds !== undefined) conditions.push(gte(playerRapm.seconds, filter.minSeconds));
  return catalogRead(() =>
    db.select()
      .from(playerRapm)
      .where(and(...conditions))
      .orderBy(nullsLast(playerRapm.rapm), asc(playerRapm.personKey))
      .limit(filter.limit),
  );
}

// Every tracked player's RAPM, for leaderboards and ranks: only the columns they read.
export async function getRapmLeaders(seasonCode: string, minSeconds: number, limit: number) {
  return catalogRead(() =>
    db.select({
      personKey: playerRapm.personKey,
      playerName: playerRapm.playerName,
      seconds: playerRapm.seconds,
      rapm: playerRapm.rapm,
      offense: playerRapm.offense,
      defense: playerRapm.defense,
    })
      .from(playerRapm)
      .where(and(...inScope(playerRapm, seasonCode, RAPM_SCOPE), gte(playerRapm.seconds, minSeconds)))
      .orderBy(nullsLast(playerRapm.rapm), asc(playerRapm.personKey))
      .limit(limit),
  );
}

// Both sides of one game, as the pipeline published them. No rows means the game has no advanced data.
export async function getGameAdvanced(
  seasonCode: string,
  gameCode: number,
): Promise<{ teams: GameTeamAdvancedRow[]; players: GamePlayerAdvancedRow[] }> {
  const [teams, players] = await Promise.all([
    catalogRead(() =>
      db.select()
        .from(gameTeamAdvanced)
        .where(and(
          eq(gameTeamAdvanced.competitionCode, COMPETITION_CODE),
          eq(gameTeamAdvanced.seasonCode, seasonCode),
          eq(gameTeamAdvanced.gameCode, gameCode),
        ))
        .orderBy(asc(gameTeamAdvanced.side)),
    ),
    catalogRead(() =>
      db.select()
        .from(gamePlayerAdvanced)
        .where(and(
          eq(gamePlayerAdvanced.competitionCode, COMPETITION_CODE),
          eq(gamePlayerAdvanced.seasonCode, seasonCode),
          eq(gamePlayerAdvanced.gameCode, gameCode),
        ))
        .orderBy(asc(gamePlayerAdvanced.side), asc(gamePlayerAdvanced.personKey)),
    ),
  ]);
  return { teams, players };
}

export type PlayerSeasonToDate = {
  secondsPlayed: number | null;
  per: number | null;
  usgPct: number | null;
  winShares: number | null;
};

// Season-to-date PER, USG% and Win Shares for some players: their cumulative row at one round of the `all`
// scope (round numbers run across phases). A player with no row at that round is left out of the map.
export async function getPlayersSeasonToDate(
  seasonCode: string,
  roundNumber: number,
  personKeys: string[],
): Promise<Map<string, PlayerSeasonToDate>> {
  const result = new Map<string, PlayerSeasonToDate>();
  if (personKeys.length === 0) return result;
  const roundScope = (table: typeof playerRoundRatings | typeof playerRoundStats | typeof playerRoundWinShares) =>
    and(
      ...inScope(table, seasonCode, "all"),
      eq(table.roundNumber, roundNumber),
      inArray(table.personKey, personKeys),
    );
  const [ratings, stats, winShares] = await Promise.all([
    catalogRead(() =>
      db.select({ personKey: playerRoundRatings.personKey, secondsPlayed: playerRoundRatings.secondsPlayed, per: playerRoundRatings.per })
        .from(playerRoundRatings)
        .where(roundScope(playerRoundRatings)),
    ),
    catalogRead(() =>
      db.select({ personKey: playerRoundStats.personKey, secondsPlayed: playerRoundStats.secondsPlayed, usgPct: playerRoundStats.usgPct })
        .from(playerRoundStats)
        .where(roundScope(playerRoundStats)),
    ),
    catalogRead(() =>
      db.select({ personKey: playerRoundWinShares.personKey, secondsPlayed: playerRoundWinShares.secondsPlayed, winShares: playerRoundWinShares.winShares })
        .from(playerRoundWinShares)
        .where(roundScope(playerRoundWinShares)),
    ),
  ]);
  const entry = (personKey: string) => {
    let current = result.get(personKey);
    if (!current) {
      current = { secondsPlayed: null, per: null, usgPct: null, winShares: null };
      result.set(personKey, current);
    }
    return current;
  };
  for (const row of ratings) Object.assign(entry(row.personKey), { per: row.per, secondsPlayed: row.secondsPlayed });
  for (const row of stats) Object.assign(entry(row.personKey), { usgPct: row.usgPct, secondsPlayed: row.secondsPlayed });
  for (const row of winShares) Object.assign(entry(row.personKey), { winShares: row.winShares, secondsPlayed: row.secondsPlayed });
  return result;
}

export type TeamSeasonToDate = Pick<
  StandingsStatsRow,
  | "clubCode" | "gamesPlayed" | "pace" | "offensiveRating" | "defensiveRating" | "netRating" | "efgPct" | "tovPct"
  | "orbPct" | "drbPct" | "ftRate" | "oppEfgPct" | "oppTovPct" | "oppFtRate" | "trueShootingPct" | "assistRatio"
>;

// Season-to-date team values for some clubs: their cumulative row at one round of the `all` scope. A club with no
// row at that round is left out of the map.
export async function getTeamsSeasonToDate(
  seasonCode: string,
  roundNumber: number,
  clubCodes: string[],
): Promise<Map<string, TeamSeasonToDate>> {
  if (clubCodes.length === 0) return new Map();
  const rows = await catalogRead(() =>
    db.select({
      clubCode: standingsStats.clubCode,
      gamesPlayed: standingsStats.gamesPlayed,
      pace: standingsStats.pace,
      offensiveRating: standingsStats.offensiveRating,
      defensiveRating: standingsStats.defensiveRating,
      netRating: standingsStats.netRating,
      efgPct: standingsStats.efgPct,
      tovPct: standingsStats.tovPct,
      orbPct: standingsStats.orbPct,
      drbPct: standingsStats.drbPct,
      ftRate: standingsStats.ftRate,
      oppEfgPct: standingsStats.oppEfgPct,
      oppTovPct: standingsStats.oppTovPct,
      oppFtRate: standingsStats.oppFtRate,
      trueShootingPct: standingsStats.trueShootingPct,
      assistRatio: standingsStats.assistRatio,
    })
      .from(standingsStats)
      .where(and(
        ...inScope(standingsStats, seasonCode, "all"),
        eq(standingsStats.roundNumber, roundNumber),
        inArray(standingsStats.clubCode, clubCodes),
      )),
  );
  return new Map(rows.map((row) => [row.clubCode, row]));
}

type GameTeamTableRow = { side: string; clubCode: string };

// The part of a per-game team row that is not its key: what the page shows.
function without<Row extends GameTeamTableRow>(row: Row | undefined) {
  if (!row) return null;
  const { side: _side, clubCode: _club, opponentClubCode: _opponent, competitionCode: _competition, seasonCode: _season, gameCode: _game, ...rest } =
    row as Row & { opponentClubCode?: unknown; competitionCode?: unknown; seasonCode?: unknown; gameCode?: unknown };
  return rest as Omit<Row, "side" | "clubCode" | "opponentClubCode" | "competitionCode" | "seasonCode" | "gameCode">;
}

// Score flow, shot splits and counted possessions of both sides of one game. A side's block is null when its table
// has no row for it; no teams at all means the game has none of the three.
export async function getGameTeamFlow(seasonCode: string, gameCode: number) {
  const scopeOf = (table: { competitionCode: AnyPgColumn; seasonCode: AnyPgColumn; gameCode: AnyPgColumn }) =>
    and(eq(table.competitionCode, COMPETITION_CODE), eq(table.seasonCode, seasonCode), eq(table.gameCode, gameCode));
  const [flow, splits, possessions] = await Promise.all([
    catalogRead(() => db.select().from(gameTeamScoreFlow).where(scopeOf(gameTeamScoreFlow))),
    catalogRead(() => db.select().from(gameTeamShotSplits).where(scopeOf(gameTeamShotSplits))),
    catalogRead(() => db.select().from(gameTeamPossessions).where(scopeOf(gameTeamPossessions))),
  ]);
  const clubs = new Map<string, string>();
  for (const row of [...flow, ...splits, ...possessions]) clubs.set(row.side, row.clubCode);
  return ["local", "road"]
    .filter((side) => clubs.has(side))
    .map((side) => ({
      side,
      clubCode: clubs.get(side) as string,
      flow: without(flow.find((row) => row.side === side)),
      splits: without(splits.find((row) => row.side === side)),
      possessions: without(possessions.find((row) => row.side === side)),
    }));
}

const REGULATION_SECONDS = 2400;
const OVERTIME_SECONDS = 300;

type UnitTotals = {
  side: string;
  clubCode: string;
  players: string[];
  seconds: number;
  stints: number;
  possessionsFor: number;
  possessionsAgainst: number;
  pointsFor: number;
  pointsAgainst: number;
};

const twoDecimals = (value: number) => Math.round(value * 100) / 100;

// Points per 100 possessions, or null when there were no possessions.
const per100 = (points: number, possessions: number) => (possessions > 0 ? (100 * points) / possessions : null);

// Each player's on-court intervals and the game's lineup stints rolled up by five-man unit, both read as the pipeline
// published them. A unit is the sorted person_keys of one side; its totals sum every stint of that unit.
export async function getGameLineups(seasonCode: string, gameCode: number) {
  const scopeOf = (table: { competitionCode: AnyPgColumn; seasonCode: AnyPgColumn; gameCode: AnyPgColumn }) =>
    and(eq(table.competitionCode, COMPETITION_CODE), eq(table.seasonCode, seasonCode), eq(table.gameCode, gameCode));
  const [intervals, stints] = await Promise.all([
    catalogRead(() =>
      db.select().from(gamePlayerOnCourt).where(scopeOf(gamePlayerOnCourt))
        .orderBy(asc(gamePlayerOnCourt.side), asc(gamePlayerOnCourt.personKey), asc(gamePlayerOnCourt.intervalOrdinal)),
    ),
    catalogRead(() => db.select().from(gameTeamLineupStints).where(scopeOf(gameTeamLineupStints))),
  ]);

  const onCourt = new Map<string, {
    side: string;
    clubCode: string | null;
    personKey: string;
    intervals: { startSeconds: number; endSeconds: number }[];
  }>();
  let lastSecond = 0;
  for (const row of intervals) {
    if (row.startSeconds === null || row.endSeconds === null) continue;
    const key = `${row.side}|${row.personKey}`;
    let player = onCourt.get(key);
    if (!player) {
      player = { side: row.side, clubCode: row.clubCode, personKey: row.personKey, intervals: [] };
      onCourt.set(key, player);
    }
    player.intervals.push({ startSeconds: row.startSeconds, endSeconds: row.endSeconds });
    lastSecond = Math.max(lastSecond, row.endSeconds);
  }

  const units = new Map<string, UnitTotals>();
  for (const row of stints) {
    if (row.players === null || row.startSeconds === null || row.endSeconds === null) continue;
    const key = `${row.side}|${row.players}`;
    let unit = units.get(key);
    if (!unit) {
      unit = {
        side: row.side,
        clubCode: row.clubCode ?? "",
        players: row.players.split(","),
        seconds: 0,
        stints: 0,
        possessionsFor: 0,
        possessionsAgainst: 0,
        pointsFor: 0,
        pointsAgainst: 0,
      };
      units.set(key, unit);
    }
    unit.seconds += row.endSeconds - row.startSeconds;
    unit.stints += 1;
    unit.possessionsFor += row.possessionsFor ?? 0;
    unit.possessionsAgainst += row.possessionsAgainst ?? 0;
    unit.pointsFor += row.pointsFor ?? 0;
    unit.pointsAgainst += row.pointsAgainst ?? 0;
    lastSecond = Math.max(lastSecond, row.endSeconds);
  }

  const overtimes = lastSecond > REGULATION_SECONDS ? Math.ceil((lastSecond - REGULATION_SECONDS) / OVERTIME_SECONDS) : 0;
  return {
    available: onCourt.size > 0 || units.size > 0,
    gameSeconds: REGULATION_SECONDS + overtimes * OVERTIME_SECONDS,
    onCourt: [...onCourt.values()],
    units: [...units.values()].map((unit) => {
      const offensive = per100(unit.pointsFor, unit.possessionsFor);
      const defensive = per100(unit.pointsAgainst, unit.possessionsAgainst);
      return {
        ...unit,
        plusMinus: unit.pointsFor - unit.pointsAgainst,
        offensiveRating: offensive === null ? null : twoDecimals(offensive),
        defensiveRating: defensive === null ? null : twoDecimals(defensive),
        netRating: offensive === null || defensive === null ? null : twoDecimals(offensive - defensive),
      };
    }),
  };
}
