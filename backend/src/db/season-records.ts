import { and, desc, eq, getTableName, inArray, sql } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import { db } from "./client";
import { remembered } from "./remembered";
import { gamePlayerAdvanced, gameTeamAdvanced, playerRoundRatings, playerRoundStats, playerRoundWinShares, standingsStats } from "./season-advanced-schema";
import { catalogRead, SUPPORTED_SEASONS } from "./season-catalog";
import { seasonFormat } from "./season-format-registry";
import { getTeams } from "./season-identities";
import { clubs, gamePlayerStats, gameTeamStats, games, standings } from "./season-schema";
import { getSeasonRecordRowsAll, type RecordMetric } from "./season-stats";

// The records the API serves: four kinds, each with the metrics it can rank. A metric is a key, a label and a group; the routes read this
// list, so a new record is one entry here and one value source below.
export const RECORD_KINDS = ["player-seasons", "single-games", "team-seasons", "team-games"] as const;
export type RecordKind = (typeof RECORD_KINDS)[number];
export type RecordGroup = "traditional" | "advanced";
// `minGames`: a record of a season's rate counts only players or clubs with at least two thirds of the season's regular-season games. It is
// the minimum of a 34-game regular season; each season has its own (seasonMinGames), and every row says the minimum of its season.
// `lowerIsBetter` ranks from the lowest (the best defense allows the fewest points). `format` says how the page writes the value: whole
// numbers for totals, one decimal for rates, a sign for margins, and a stored fraction as a percentage.
// `volume` names a minimum beyond games (minutes, shots) for the page to say.
export type RecordFormat = "count" | "decimal" | "decimal3" | "signed" | "percent";
export type RecordMetricDef = { key: string; label: string; group: RecordGroup; minGames?: number; lowerIsBetter?: boolean; format?: RecordFormat; volume?: string };
// A season record as the season's total or as its per-game average.
export const RECORD_PERS = ["total", "game"] as const;
export type RecordPer = (typeof RECORD_PERS)[number];

const LIMIT = 50;
// Two thirds of a season's regular-season games, rounded up: 23 of 34, 26 of 38, 16 of a 10-game group stage and a 14-game Top 16. That is
// stricter than the Leaders boards' half, since a record stands against every season. The regular season is the group stage and the Top 16
// where there was one; the postseason counts neither toward the minimum nor toward a player's games. It counts the whole schedule rather
// than the games played so far, so a season in progress stays out of the all-time lists until two thirds of it are played. The answer's
// `minGames` is the minimum of a 34-game season, and every row says the minimum of its own.
const REFERENCE_SEASON_GAMES = 34;
const minimumOf = (regularSeason: number) => Math.ceil((regularSeason * 2) / 3);
export const MIN_SEASON_GAMES = minimumOf(REFERENCE_SEASON_GAMES);

// A season's own minimum, from a club's games in the group stage and the Top 16. A season without a format counts 34 games.
function seasonMinGames(seasonCode: string): number {
  const stages = seasonFormat(seasonCode)?.stages.filter((stage) => stage.code === "RS" || stage.code === "TS") ?? [];
  const regularSeason = stages.reduce((total, stage) => total + (stage.gamesPerClub ?? 0), 0) || REFERENCE_SEASON_GAMES;
  return minimumOf(regularSeason);
}
const COMPETITION_CODE = "E";

const TRADITIONAL: RecordMetricDef[] = [
  { key: "pointsScored", label: "Points", group: "traditional" },
  { key: "totalRebounds", label: "Rebounds", group: "traditional" },
  { key: "offensiveRebounds", label: "Offensive rebounds", group: "traditional" },
  { key: "defensiveRebounds", label: "Defensive rebounds", group: "traditional" },
  { key: "assists", label: "Assists", group: "traditional" },
  { key: "steals", label: "Steals", group: "traditional" },
  { key: "blocks", label: "Blocks", group: "traditional" },
  { key: "twoPointersMade", label: "2-pointers made", group: "traditional" },
  { key: "threePointersMade", label: "3-pointers made", group: "traditional" },
  { key: "freeThrowsMade", label: "Free throws made", group: "traditional" },
  { key: "pir", label: "PIR", group: "traditional" },
];

const advanced = (key: string, label: string, extra: Partial<RecordMetricDef> = {}): RecordMetricDef => ({ key, label, group: "advanced", ...extra });
const OFFENSIVE_RATING = advanced("offensiveRating", "Offensive rating");
const DEFENSIVE_RATING = advanced("defensiveRating", "Defensive rating", { lowerIsBetter: true });
const NET_RATING = advanced("netRating", "Net rating", { format: "signed" });
const PACE = advanced("pace", "Pace");
const EFG = advanced("effectiveFieldGoalPct", "Effective FG%", { format: "percent" });
const TRUE_SHOOTING = advanced("trueShootingPct", "True shooting %", { format: "percent" });

// The season metrics of the advanced standings, in the order the page lists them, each with its column.
const TEAM_SEASON_ADVANCED: Array<[RecordMetricDef, PgColumn]> = [
  [OFFENSIVE_RATING, standingsStats.offensiveRating],
  [DEFENSIVE_RATING, standingsStats.defensiveRating],
  [NET_RATING, standingsStats.netRating],
  [advanced("adjustedOffensiveRating", "Adjusted offensive rating"), standingsStats.adjOffensiveRating],
  [advanced("adjustedDefensiveRating", "Adjusted defensive rating", { lowerIsBetter: true }), standingsStats.adjDefensiveRating],
  [advanced("adjustedNetRating", "Adjusted net rating", { format: "signed" }), standingsStats.adjNetRating],
  [advanced("marginOfVictory", "Margin of victory", { format: "signed" }), standingsStats.mov],
  [advanced("srs", "Simple rating (SRS)", { format: "signed" }), standingsStats.srs],
  [PACE, standingsStats.pace],
  [EFG, standingsStats.efgPct],
  [advanced("opponentEffectiveFieldGoalPct", "Opponents' eFG%", { format: "percent", lowerIsBetter: true }), standingsStats.oppEfgPct],
  [TRUE_SHOOTING, standingsStats.trueShootingPct],
  [advanced("turnoverPct", "Turnover %", { format: "percent", lowerIsBetter: true }), standingsStats.tovPct],
  [advanced("offensiveReboundPct", "Offensive rebound %", { format: "percent" }), standingsStats.orbPct],
  [advanced("defensiveReboundPct", "Defensive rebound %", { format: "percent" }), standingsStats.drbPct],
  [advanced("assistRatio", "Assist ratio", { format: "percent" }), standingsStats.assistRatio],
];

// The same for a club's single game.
const TEAM_GAME_ADVANCED: Array<[RecordMetricDef, PgColumn]> = [
  [OFFENSIVE_RATING, gameTeamAdvanced.offensiveRating],
  [DEFENSIVE_RATING, gameTeamAdvanced.defensiveRating],
  [NET_RATING, gameTeamAdvanced.netRating],
  [PACE, gameTeamAdvanced.pace],
  [EFG, gameTeamAdvanced.efgPct],
  [TRUE_SHOOTING, gameTeamAdvanced.trueShootingPct],
];
const columnOf = (catalogue: Array<[RecordMetricDef, PgColumn]>, key: string) => catalogue.find(([metric]) => metric.key === key)![1];

// Every advanced player record needs two thirds of the season's games. A rate also needs 10 minutes a game, and a
// shooting percentage 5 field goal attempts a game as well (the Leaders boards' FIELD_GOALS rule), so a few minutes or shots cannot set a
// record. Both read the same round row as the value.
type PlayerVolume = "minutes" | "shooting";
const PLAYER_VOLUME_TEXT: Record<PlayerVolume, string> = { minutes: "10+ minutes a game", shooting: "10+ minutes and 5+ field goal attempts a game" };
type PlayerRoundTable = typeof playerRoundRatings | typeof playerRoundWinShares | typeof playerRoundStats;
type PlayerSeasonSource = { metric: RecordMetricDef; table: PlayerRoundTable; column: PgColumn; volume?: PlayerVolume };
const playerSeason = (key: string, label: string, table: PlayerRoundTable, column: PgColumn, extra: Partial<RecordMetricDef> = {}, volume?: PlayerVolume): PlayerSeasonSource => ({
  metric: { key, label, group: "advanced", minGames: MIN_SEASON_GAMES, ...extra, ...(volume ? { volume: PLAYER_VOLUME_TEXT[volume] } : {}) },
  table,
  column,
  volume,
});
const PLAYER_SEASON_ADVANCED: PlayerSeasonSource[] = [
  playerSeason("per", "PER", playerRoundRatings, playerRoundRatings.per),
  playerSeason("winShares", "Win Shares", playerRoundWinShares, playerRoundWinShares.winShares),
  playerSeason("offensiveWinShares", "Offensive Win Shares", playerRoundWinShares, playerRoundWinShares.offWinShares),
  playerSeason("defensiveWinShares", "Defensive Win Shares", playerRoundWinShares, playerRoundWinShares.defWinShares),
  playerSeason("winSharesPer40", "Win Shares / 40", playerRoundWinShares, playerRoundWinShares.winSharesPer40, { format: "decimal3" }, "minutes"),
  playerSeason("trueShootingPct", "True shooting %", playerRoundStats, playerRoundStats.tsPct, { format: "percent" }, "shooting"),
  playerSeason("effectiveFieldGoalPct", "Effective FG%", playerRoundStats, playerRoundStats.efgPct, { format: "percent" }, "shooting"),
  playerSeason("usagePct", "Usage %", playerRoundStats, playerRoundStats.usgPct, { format: "percent" }, "minutes"),
  playerSeason("assistPct", "Assist %", playerRoundStats, playerRoundStats.astPct, { format: "percent" }, "minutes"),
  playerSeason("reboundPct", "Rebound %", playerRoundStats, playerRoundStats.trbPct, { format: "percent" }, "minutes"),
  playerSeason("stealPct", "Steal %", playerRoundStats, playerRoundStats.stlPct, { format: "percent" }, "minutes"),
  playerSeason("blockPct", "Block %", playerRoundStats, playerRoundStats.blkPct, { format: "percent" }, "minutes"),
  playerSeason("gameScoreAverage", "Game Score average", playerRoundStats, playerRoundStats.gameScoreAverage, {}, "minutes"),
  playerSeason("pie", "PIE", playerRoundStats, playerRoundStats.pie, { format: "percent" }, "minutes"),
];

const ADVANCED: Record<RecordKind, RecordMetricDef[]> = {
  "player-seasons": PLAYER_SEASON_ADVANCED.map((source) => source.metric),
  // Game PER counts players with 10 minutes in the game, as the game page's best player does; a few minutes can give any number.
  "single-games": [advanced("gameScore", "Game Score"), advanced("gamePer", "Game PER", { volume: "10+ minutes in the game" })],
  "team-seasons": TEAM_SEASON_ADVANCED.map(([metric]) => ({ ...metric, minGames: MIN_SEASON_GAMES })),
  "team-games": TEAM_GAME_ADVANCED.map(([metric]) => metric),
};

// The names the single-game and team-season routes answered to before the metrics shared one vocabulary; they keep working.
const BOX_SCORE_NAMES: Record<string, string> = { points: "pointsScored", assistances: "assists", valuation: "pir" };
const ALIASES: Partial<Record<RecordKind, Record<string, string>>> = { "single-games": BOX_SCORE_NAMES, "team-seasons": BOX_SCORE_NAMES };

// What each route ranks when no metric is asked for.
export const DEFAULT_METRIC: Record<RecordKind, string> = {
  "player-seasons": "pointsScored",
  "single-games": "points",
  "team-seasons": "points",
  "team-games": "pointsScored",
};

// Per game is a season reading of a counted total: a single game is already one game, and the advanced metrics are already rates.
export function perGameAvailable(kind: RecordKind, metric: RecordMetricDef): boolean {
  return (kind === "player-seasons" || kind === "team-seasons") && metric.group === "traditional";
}

// How the page writes a metric's values; a per-game average always has one decimal.
export function recordFormat(metric: RecordMetricDef, per: RecordPer): RecordFormat {
  if (per === "game") return "decimal";
  return metric.format ?? (metric.group === "traditional" ? "count" : "decimal");
}

// The catalogue entry a request asks for (by its own key or one of the old names), or null when the kind has no such metric.
export function findRecordMetric(kind: RecordKind, requested: string): RecordMetricDef | null {
  const key = ALIASES[kind]?.[requested] ?? requested;
  return [...TRADITIONAL, ...ADVANCED[kind]].find((metric) => metric.key === key) ?? null;
}

export type RecordRow = { seasonCode: string; value: string | null; numericValue: number } & Record<string, unknown>;

// A value as the tables store it: a numeric column comes back as a string, a measure as a number. A game row also has its day and code.
type Scored = { seasonCode: string; value: string | number | null; scheduledAt?: Date | null; gameCode?: number };
type Ranked<Row extends Scored> = Omit<Row, "value"> & { value: string; numericValue: number };

// What a records route answers for one metric: the best 50 over the loaded seasons, the best of each season that has any, and the record
// progression. The last two come from every row read, so a season that never reaches the best 50 still has its entry.
export type RecordLists = { records: RecordRow[]; bySeason: RecordRow[]; progression: RecordRow[] };

// A picture URL as the pipeline stored it, or null when there is none (never an empty string).
const picture = (url: string | null | undefined) => (url ? url : null);

// Season by season; within a season, games by day and then by code (a season total has neither).
function oldestFirst(a: Ranked<Scored>, b: Ranked<Scored>) {
  return a.seasonCode.localeCompare(b.seasonCode) || (a.scheduledAt?.getTime() ?? 0) - (b.scheduledAt?.getTime() ?? 0) || (a.gameCode ?? 0) - (b.gameCode ?? 0);
}

// The first season's best opens the progression; after it, every row that beat the standing record, oldest first. Only the first season's
// best counts from that season, so the chain does not open with the first nights of the archive. `sign` is 1 when higher is better and -1
// when lower is.
function progressionOf<Row extends Scored>(ranked: Ranked<Row>[], first: Ranked<Row> | undefined, sign: number): Ranked<Row>[] {
  if (!first) return [];
  const later = ranked.filter((row) => row.seasonCode !== first.seasonCode).sort(oldestFirst);
  return later.reduce((steps, row) => (sign * (row.numericValue - steps[steps.length - 1].numericValue) > 0 ? [...steps, row] : steps), [first]);
}

// Drops rows with no usable value, orders the rest best first (highest, or lowest when lower is better; ties broken by `tie`), and answers the
// best 50, the best of each season and the progression. `value` always leaves as a string, as the routes have always sent it.
function best<Row extends Scored>(rows: Row[], tie: (a: Row, b: Row) => number, lowerIsBetter = false) {
  const sign = lowerIsBetter ? -1 : 1;
  const ranked: Ranked<Row>[] = rows
    .filter((row) => row.value !== null && row.value !== undefined && Number.isFinite(Number(row.value)))
    .sort((a, b) => sign * (Number(b.value) - Number(a.value)) || a.seasonCode.localeCompare(b.seasonCode) || tie(a, b))
    .map((row) => ({ ...row, value: String(row.value), numericValue: Number(row.value) }));
  const seasonBest = new Map<string, Ranked<Row>>();
  for (const row of ranked) if (!seasonBest.has(row.seasonCode)) seasonBest.set(row.seasonCode, row);
  const bySeason = [...seasonBest.values()].sort((a, b) => a.seasonCode.localeCompare(b.seasonCode));
  return { records: ranked.slice(0, LIMIT), bySeason, progression: progressionOf(ranked, bySeason[0], sign) };
}

// The box-score column of a game table (player or team) behind a traditional metric.
function boxColumn(table: typeof gamePlayerStats | typeof gameTeamStats, key: string): PgColumn {
  const columns: Record<string, PgColumn> = {
    pointsScored: table.points,
    totalRebounds: table.totalRebounds,
    offensiveRebounds: table.offensiveRebounds,
    defensiveRebounds: table.defensiveRebounds,
    assists: table.assistances,
    steals: table.steals,
    blocks: table.blocksFavour,
    twoPointersMade: table.fieldGoalsMade2,
    threePointersMade: table.fieldGoalsMade3,
    freeThrowsMade: table.freeThrowsMade,
    pir: table.valuation,
  };
  return columns[key];
}

const SUPPORTED_SEASONS_ARRAY = `{${SUPPORTED_SEASONS.join(",")}}`;
const SEASON_MIN_GAMES_ARRAY = `{${SUPPORTED_SEASONS.map(seasonMinGames).join(",")}}`;

type ClubLooks = {
  crestOf: (clubCode: string | null) => string | null;
  tvCodeOf: (clubCode: string | null) => string | null;
};

// Each season's club crests and TV codes, by club code, from the season's team list (which already carries the TV codes).
async function clubLooks(seasonCode: string): Promise<ClubLooks> {
  const teams = new Map((await getTeams(seasonCode)).map((team) => [team.clubCode, team]));
  return {
    crestOf: (clubCode: string | null) => (clubCode ? picture(teams.get(clubCode)?.crestUrl) : null),
    tvCodeOf: (clubCode: string | null) => (clubCode ? (teams.get(clubCode)?.tvCode ?? clubCode) : null),
  };
}

// All supported seasons' club crests and TV codes in two queries, cached for DATA_TTL_MS so multi-season records avoid 27x3 lookups.
const getAllClubLooks = remembered(async function getAllClubLooks(): Promise<Map<string, ClubLooks>> {
  const [clubRows, standingRows] = await Promise.all([
    catalogRead(() =>
      db.select({
        seasonCode: clubs.seasonCode,
        clubCode: clubs.clubCode,
        abbreviatedName: clubs.abbreviatedName,
        crestUrl: clubs.crestUrl,
      })
        .from(clubs)
        .where(and(eq(clubs.competitionCode, COMPETITION_CODE), inArray(clubs.seasonCode, [...SUPPORTED_SEASONS]))),
    ),
    catalogRead(() =>
      db.selectDistinctOn([standings.seasonCode, standings.clubCode], {
        seasonCode: standings.seasonCode,
        clubCode: standings.clubCode,
        tvCode: standings.clubTvCode,
      })
        .from(standings)
        .where(and(
          eq(standings.competitionCode, COMPETITION_CODE),
          inArray(standings.seasonCode, [...SUPPORTED_SEASONS]),
          sql`btrim(${standings.clubTvCode}) <> ''`,
        ))
        .orderBy(standings.seasonCode, standings.clubCode, sql`(${standings.phaseCode} = 'RS') desc`, desc(standings.roundNumber)),
    ),
  ]);

  const tvBySeason = new Map<string, Map<string, string>>();
  for (const row of standingRows) {
    if (!row.tvCode) continue;
    let map = tvBySeason.get(row.seasonCode);
    if (!map) {
      map = new Map();
      tvBySeason.set(row.seasonCode, map);
    }
    map.set(row.clubCode, row.tvCode.trim());
  }

  const clubsBySeason = new Map<string, Map<string, { crestUrl: string | null; tvCode: string }>>();
  for (const club of clubRows) {
    let map = clubsBySeason.get(club.seasonCode);
    if (!map) {
      map = new Map();
      clubsBySeason.set(club.seasonCode, map);
    }
    const tvCode = tvBySeason.get(club.seasonCode)?.get(club.clubCode) ?? (club.abbreviatedName?.trim() || club.clubCode);
    map.set(club.clubCode, { crestUrl: picture(club.crestUrl), tvCode });
  }

  const result = new Map<string, ClubLooks>();
  for (const seasonCode of SUPPORTED_SEASONS) {
    const seasonClubs = clubsBySeason.get(seasonCode) ?? new Map();
    result.set(seasonCode, {
      crestOf: (clubCode: string | null) => (clubCode ? (seasonClubs.get(clubCode)?.crestUrl ?? null) : null),
      tvCodeOf: (clubCode: string | null) => (clubCode ? (seasonClubs.get(clubCode)?.tvCode ?? clubCode) : null),
    });
  }
  return result;
}, 1);

// ---- Player seasons ----

type AdvancedPlayerSeasonRow = {
  seasonCode: string;
  personKey: string;
  playerName: string | null;
  clubName: string | null;
  clubTvCodes: string | null;
  playerImageUrl: string | null;
  clubImageUrl: string | null;
  gamesPlayed: number | null;
  value: string | number | null;
};

// An advanced player metric after each season's latest round (scope `all`), in one query using LATERAL index lookups.
async function advancedPlayerSeasonRows(key: string, hasMinGames: boolean): Promise<AdvancedPlayerSeasonRow[]> {
  const { table, column, volume } = PLAYER_SEASON_ADVANCED.find((source) => source.metric.key === key)!;
  const tableIdent = sql.identifier(getTableName(table));
  const colIdent = sql.identifier(column.name);
  const minutesFilter = volume ? sql`and t.seconds_played >= 600 * t.games_played` : sql``;
  const shotsFilter = volume === "shooting" ? sql`and t.field_goals_attempted >= 5 * t.games_played` : sql``;
  const minGamesFilter = hasMinGames ? sql`and coalesce(reg.regular_games, 0) >= l.min_games` : sql``;

  const result = await catalogRead(() =>
    db.execute(sql`
      with seasons(season_code, min_games) as (
        select * from unnest(${SUPPORTED_SEASONS_ARRAY}::text[], ${SEASON_MIN_GAMES_ARRAY}::int[])
      ),
      latest as (
        select s.season_code, s.min_games, lr.round_number
        from seasons s
        cross join lateral (
          select t.round_number
          from ${tableIdent} t
          where t.competition_code = ${COMPETITION_CODE}
            and t.season_code = s.season_code
            and t.scope = 'all'
          order by t.round_number desc
          limit 1
        ) lr
      )
      select l.season_code as "seasonCode", r.*
      from latest l
      cross join lateral (
        select t.person_key as "personKey",
               st.player_name as "playerName",
               st.club_name as "clubName",
               st.club_tv_codes as "clubTvCodes",
               st.player_image_url as "playerImageUrl",
               st.club_image_url as "clubImageUrl",
               reg.regular_games as "gamesPlayed",
               t.${colIdent} as "value"
        from ${tableIdent} t
        inner join app_season_player_stats_traditional st
          on st.competition_code = t.competition_code
         and st.season_code = t.season_code
         and st.person_key = t.person_key
         and st.phase_code = 'all'
         and st.mode = 'accumulated'
        left join (
          select person_key, sum(games_played)::int as regular_games
          from app_season_player_stats_traditional
          where competition_code = ${COMPETITION_CODE}
            and season_code = l.season_code
            and phase_code in ('RS', 'TS')
            and mode = 'accumulated'
          group by person_key
        ) reg on reg.person_key = t.person_key
        where t.competition_code = ${COMPETITION_CODE}
          and t.season_code = l.season_code
          and t.scope = 'all'
          and t.round_number = l.round_number
          and t.${colIdent} is not null
          ${minutesFilter}
          ${shotsFilter}
          ${minGamesFilter}
        order by t.${colIdent} desc, t.person_key asc
        limit ${LIMIT}
      ) r
    `),
  );
  return result.rows as AdvancedPlayerSeasonRow[];
}

async function playerSeasonRecords(metric: RecordMetricDef, per: RecordPer) {
  if (metric.group === "traditional") {
    const minGamesBySeason = per === "game" ? SUPPORTED_SEASONS.map(seasonMinGames) : undefined;
    const rows = await getSeasonRecordRowsAll(metric.key as RecordMetric, LIMIT, minGamesBySeason);
    return best(
      rows.map((player) => ({
        ...(per === "game" ? { gamesPlayed: Number(player.regularGames ?? 0), minGames: seasonMinGames(player.seasonCode) } : {}),
        seasonCode: player.seasonCode,
        personKey: player.personKey,
        playerName: player.playerName,
        clubName: player.clubName,
        clubTvCodes: player.clubTvCodes,
        playerImageUrl: picture(player.playerImageUrl),
        clubImageUrl: picture(player.clubImageUrl),
        value: player.value,
      })),
      () => 0,
    );
  }

  const hasMinGames = metric.minGames !== undefined;
  const rows = await advancedPlayerSeasonRows(metric.key, hasMinGames);
  return best(
    rows.map((player) => ({
      ...(hasMinGames ? { gamesPlayed: Number(player.gamesPlayed), minGames: seasonMinGames(player.seasonCode) } : {}),
      seasonCode: player.seasonCode,
      personKey: player.personKey,
      playerName: player.playerName,
      clubName: player.clubName,
      clubTvCodes: player.clubTvCodes,
      playerImageUrl: picture(player.playerImageUrl),
      clubImageUrl: picture(player.clubImageUrl),
      value: player.value === null ? null : Number(player.value),
    })),
    () => 0,
  );
}

// ---- Single games ----

type SingleGameRow = {
  seasonCode: string;
  gameCode: number;
  personKey: string;
  playerName: string | null;
  clubName: string | null;
  clubCode: string | null;
  playerImageUrl: string | null;
  scheduledAt: Date | string | null;
  value: string | number | null;
};

function toDate(value: Date | string | null): Date | null {
  if (value === null || value === undefined) return null;
  return value instanceof Date ? value : new Date(value);
}

async function singleGameRecords(metric: RecordMetricDef) {
  const [rows, allLooks] = await Promise.all([
    metric.group === "traditional"
      ? catalogRead(async () => {
          const colIdent = sql.identifier(boxColumn(gamePlayerStats, metric.key).name);
          const result = await db.execute(sql`
            select s.season_code as "seasonCode", r.*
            from unnest(${SUPPORTED_SEASONS_ARRAY}::text[]) as s(season_code)
            cross join lateral (
              select p.game_code as "gameCode",
                     p.person_key as "personKey",
                     p.person_name as "playerName",
                     p.club_name as "clubName",
                     p.club_code as "clubCode",
                     p.headshot_url as "playerImageUrl",
                     (select g.scheduled_at from app_games g
                      where g.competition_code = ${COMPETITION_CODE}
                        and g.season_code = s.season_code
                        and g.game_code = p.game_code) as "scheduledAt",
                     p.${colIdent} as "value"
              from app_game_player_stats p
              where p.competition_code = ${COMPETITION_CODE}
                and p.season_code = s.season_code
                and p.${colIdent} is not null
                and p.game_code = any(array(
                  select g.game_code from app_games g
                  where g.competition_code = ${COMPETITION_CODE}
                    and g.season_code = s.season_code
                    and g.played = true
                ))
              order by p.${colIdent} desc, p.game_code asc, p.person_key asc
              limit ${LIMIT}
            ) r
          `);
          return result.rows as SingleGameRow[];
        })
      : catalogRead(async () => {
          const colIdent = sql.identifier((metric.key === "gamePer" ? gamePlayerAdvanced.gamePer : gamePlayerAdvanced.gameScore).name);
          const minutesFilter = metric.key === "gamePer" ? sql`and a.seconds_played >= 600` : sql``;
          const result = await db.execute(sql`
            with top_adv as (
              select s.season_code, r.*
              from unnest(${SUPPORTED_SEASONS_ARRAY}::text[]) as s(season_code)
              cross join lateral (
                select a.game_code, a.side, a.person_key, a.${colIdent} as value
                from app_game_player_advanced a
                where a.competition_code = ${COMPETITION_CODE}
                  and a.season_code = s.season_code
                  and a.${colIdent} is not null
                  ${minutesFilter}
                  and a.game_code = any(array(
                    select g.game_code from app_games g
                    where g.competition_code = ${COMPETITION_CODE}
                      and g.season_code = s.season_code
                      and g.played = true
                  ))
                order by a.${colIdent} desc, a.game_code asc, a.person_key asc
                limit ${LIMIT}
              ) r
            )
            select t.season_code as "seasonCode",
                   t.game_code as "gameCode",
                   t.person_key as "personKey",
                   p.person_name as "playerName",
                   p.club_name as "clubName",
                   p.club_code as "clubCode",
                   p.headshot_url as "playerImageUrl",
                   g.scheduled_at as "scheduledAt",
                   t.value as "value"
            from top_adv t
            inner join app_game_player_stats p
              on p.competition_code = ${COMPETITION_CODE}
             and p.season_code = t.season_code
             and p.game_code = t.game_code
             and p.side = t.side
             and p.person_key = t.person_key
            inner join app_games g
              on g.competition_code = ${COMPETITION_CODE}
             and g.season_code = t.season_code
             and g.game_code = t.game_code
          `);
          return result.rows as SingleGameRow[];
        }),
    getAllClubLooks(),
  ]);

  const shaped = rows.map(({ clubCode, playerImageUrl, value, scheduledAt, ...row }) => {
    const looks = allLooks.get(row.seasonCode);
    return {
      gameCode: Number(row.gameCode),
      personKey: row.personKey,
      playerName: row.playerName,
      clubName: row.clubName,
      scheduledAt: toDate(scheduledAt),
      value: metric.group === "advanced" && value !== null ? Number(value) : value,
      seasonCode: row.seasonCode,
      playerImageUrl: picture(playerImageUrl),
      clubImageUrl: looks?.crestOf(clubCode) ?? null,
      clubTvCode: clubCode === null ? null : (looks?.tvCodeOf(clubCode) ?? clubCode),
    };
  });
  return best(shaped, (a, b) => a.gameCode - b.gameCode || a.personKey.localeCompare(b.personKey));
}

// ---- Team seasons ----

type AdvancedTeamSeasonRow = {
  seasonCode: string;
  clubCode: string;
  clubName: string | null;
  gamesPlayed: number;
  value: string | number | null;
};

// A club plays every game of its regular season, so its games so far meet the minimum once two thirds of a season in progress are played, and the
// postseason never decides it.
async function teamSeasonRecords(metric: RecordMetricDef, per: RecordPer) {
  if (metric.group === "advanced") {
    const colIdent = sql.identifier(columnOf(TEAM_SEASON_ADVANCED, metric.key).name);
    const hasMinGames = metric.minGames !== undefined;
    const orderDir = metric.lowerIsBetter ? sql`asc` : sql`desc`;
    const minGamesFilter = hasMinGames ? sql`and st.games_played >= l.min_games` : sql``;
    const [rows, allLooks] = await Promise.all([
      catalogRead(async () => {
        const result = await db.execute(sql`
          with seasons(season_code, min_games) as (
            select * from unnest(${SUPPORTED_SEASONS_ARRAY}::text[], ${SEASON_MIN_GAMES_ARRAY}::int[])
          ),
          latest as (
            select s.season_code, s.min_games, lr.round_number
            from seasons s
            cross join lateral (
              select st.round_number
              from app_standings_stats st
              where st.competition_code = ${COMPETITION_CODE}
                and st.season_code = s.season_code
                and st.scope = 'all'
              order by st.round_number desc
              limit 1
            ) lr
          )
          select l.season_code as "seasonCode", r.*
          from latest l
          cross join lateral (
            select st.club_code as "clubCode",
                   st.club_name as "clubName",
                   st.games_played as "gamesPlayed",
                   st.${colIdent} as "value"
            from app_standings_stats st
            where st.competition_code = ${COMPETITION_CODE}
              and st.season_code = l.season_code
              and st.scope = 'all'
              and st.round_number = l.round_number
              and st.${colIdent} is not null
              ${minGamesFilter}
            order by st.${colIdent} ${orderDir}, st.club_code asc
            limit ${LIMIT}
          ) r
        `);
        return result.rows as AdvancedTeamSeasonRow[];
      }),
      getAllClubLooks(),
    ]);
    const shaped = rows.map(({ value, ...row }) => {
      const looks = allLooks.get(row.seasonCode);
      return {
        seasonCode: row.seasonCode,
        clubCode: row.clubCode,
        clubName: row.clubName,
        gamesPlayed: Number(row.gamesPlayed),
        value: value === null ? null : Number(value),
        ...(hasMinGames ? { minGames: seasonMinGames(row.seasonCode) } : {}),
        clubTvCode: looks?.tvCodeOf(row.clubCode) ?? row.clubCode,
        clubImageUrl: looks?.crestOf(row.clubCode) ?? null,
      };
    });
    return best(shaped, (a, b) => a.clubCode.localeCompare(b.clubCode), metric.lowerIsBetter);
  }

  // The season's sum of the club's game totals, over the games played; per game, that sum over those games.
  const column = boxColumn(gameTeamStats, metric.key);
  const clubCode = sql<string | null>`case when ${gameTeamStats.side} = 'local' then ${games.localClubCode} else ${games.roadClubCode} end`;
  const clubName = sql<string | null>`case when ${gameTeamStats.side} = 'local' then ${games.localClubName} else ${games.roadClubName} end`;
  const total = sql<string | null>`sum(${column})`;
  const played = sql<number>`count(*)::int`;
  const [totals, allLooks] = await Promise.all([
    catalogRead(() =>
      db.select({ seasonCode: gameTeamStats.seasonCode, clubCode, clubName, gamesPlayed: played, value: total })
        .from(gameTeamStats)
        .innerJoin(games, and(
          eq(games.competitionCode, gameTeamStats.competitionCode),
          eq(games.seasonCode, gameTeamStats.seasonCode),
          eq(games.gameCode, gameTeamStats.gameCode),
        ))
        .where(and(
          eq(gameTeamStats.competitionCode, COMPETITION_CODE),
          inArray(gameTeamStats.seasonCode, [...SUPPORTED_SEASONS]),
          eq(gameTeamStats.statsKind, "total"),
          eq(games.played, true),
        ))
        .groupBy(gameTeamStats.seasonCode, clubCode, clubName),
    ),
    getAllClubLooks(),
  ]);
  // A club needs two thirds of the season's regular-season games for a per-game record, as for the season ratings, so a few games cannot set one.
  const rows =
    per === "game"
      ? totals.flatMap(({ value, ...row }) => {
          const minGames = seasonMinGames(row.seasonCode);
          return row.gamesPlayed >= minGames && value !== null ? [{ ...row, minGames, value: Number(value) / row.gamesPlayed }] : [];
        })
      : totals.map(({ seasonCode, clubCode, clubName, value }) => ({ seasonCode, clubCode, clubName, value }));
  const withClub = rows.flatMap((row) => {
    if (row.clubCode === null) return [];
    const seasonLooks = allLooks.get(row.seasonCode);
    return [{ ...row, clubCode: row.clubCode, clubTvCode: seasonLooks?.tvCodeOf(row.clubCode) ?? row.clubCode, clubImageUrl: seasonLooks?.crestOf(row.clubCode) ?? null }];
  });
  return best(withClub, (a, b) => a.clubCode.localeCompare(b.clubCode));
}

// ---- Team games ----

type TeamGameRow = {
  seasonCode: string;
  gameCode: number;
  clubCode: string | null;
  clubName: string | null;
  opponentClubCode: string | null;
  opponentName: string | null;
  scheduledAt: Date | string | null;
  value: string | number | null;
};

async function teamGameRecords(metric: RecordMetricDef) {
  const isTraditional = metric.group === "traditional";
  const tableIdent = sql.identifier(getTableName(isTraditional ? gameTeamStats : gameTeamAdvanced));
  const colIdent = sql.identifier((isTraditional ? boxColumn(gameTeamStats, metric.key) : columnOf(TEAM_GAME_ADVANCED, metric.key)).name);
  const statsKindFilter = isTraditional ? sql`and t.stats_kind = 'total'` : sql``;
  const orderDir = metric.lowerIsBetter ? sql`asc` : sql`desc`;

  const [rows, allLooks] = await Promise.all([
    catalogRead(async () => {
      const result = await db.execute(sql`
        with top_games as (
          select s.season_code, r.*
          from unnest(${SUPPORTED_SEASONS_ARRAY}::text[]) as s(season_code)
          cross join lateral (
            select t.game_code, t.side, t.${colIdent} as value
            from ${tableIdent} t
            where t.competition_code = ${COMPETITION_CODE}
              and t.season_code = s.season_code
              ${statsKindFilter}
              and t.${colIdent} is not null
              and t.game_code = any(array(
                select g.game_code from app_games g
                where g.competition_code = ${COMPETITION_CODE}
                  and g.season_code = s.season_code
                  and g.played = true
              ))
            order by t.${colIdent} ${orderDir}, t.game_code asc, t.side asc
            limit ${LIMIT}
          ) r
        )
        select t.season_code as "seasonCode",
               t.game_code as "gameCode",
               case when t.side = 'local' then g.local_club_code else g.road_club_code end as "clubCode",
               case when t.side = 'local' then g.local_club_name else g.road_club_name end as "clubName",
               case when t.side = 'local' then g.road_club_code else g.local_club_code end as "opponentClubCode",
               case when t.side = 'local' then g.road_club_name else g.local_club_name end as "opponentName",
               g.scheduled_at as "scheduledAt",
               t.value as "value"
        from top_games t
        inner join app_games g
          on g.competition_code = ${COMPETITION_CODE}
         and g.season_code = t.season_code
         and g.game_code = t.game_code
      `);
      return result.rows as TeamGameRow[];
    }),
    getAllClubLooks(),
  ]);

  const shaped = rows.flatMap(({ value, scheduledAt, ...row }) => {
    if (row.clubCode === null) return [];
    const looks = allLooks.get(row.seasonCode);
    return [{
      gameCode: Number(row.gameCode),
      clubCode: row.clubCode,
      clubName: row.clubName,
      opponentClubCode: row.opponentClubCode,
      opponentName: row.opponentName,
      scheduledAt: toDate(scheduledAt),
      value: !isTraditional && value !== null ? Number(value) : value,
      seasonCode: row.seasonCode,
      clubTvCode: looks?.tvCodeOf(row.clubCode) ?? row.clubCode,
      clubImageUrl: looks?.crestOf(row.clubCode) ?? null,
      opponentTvCode: looks?.tvCodeOf(row.opponentClubCode) ?? null,
    }];
  });
  return best(shaped, (a, b) => a.gameCode - b.gameCode || a.clubCode.localeCompare(b.clubCode), metric.lowerIsBetter);
}

// The best 50 rows of one record kind and metric over the loaded seasons (highest first), the best of each season and the progression.
// `per` is "game" only where perGameAvailable says so; the route checks it.
export async function getRecordRows(kind: RecordKind, metric: RecordMetricDef, per: RecordPer = "total"): Promise<RecordLists> {
  if (kind === "player-seasons") return playerSeasonRecords(metric, per);
  if (kind === "single-games") return singleGameRecords(metric);
  if (kind === "team-seasons") return teamSeasonRecords(metric, per);
  return teamGameRecords(metric);
}

// ---- Record book ----

// The headline records of the book, the same six for every kind, in the order the page shows them.
const BOOK_METRICS = ["pointsScored", "totalRebounds", "assists", "steals", "blocks", "pir"] as const;
type BookMetricKey = (typeof BOOK_METRICS)[number];
const BOOK_COLUMNS: ReadonlyArray<{ key: BookMetricKey; col: string }> = [
  { key: "pointsScored", col: "points" },
  { key: "totalRebounds", col: "total_rebounds" },
  { key: "assists", col: "assists" },
  { key: "steals", col: "steals" },
  { key: "blocks", col: "blocks" },
  { key: "pir", col: "pir" },
];
// The record and the row behind it, for the margin.
const BOOK_ROWS = 2;

function groupByMetric<Row extends { metric: string }>(rows: Row[]): Map<string, Row[]> {
  const map = new Map<string, Row[]>();
  for (const row of rows) {
    const list = map.get(row.metric);
    if (list) list.push(row);
    else map.set(row.metric, [row]);
  }
  return map;
}

async function bookPlayerSeasonsAll(): Promise<Map<string, RecordRow[]>> {
  const branches = BOOK_COLUMNS.map(({ key, col }) => {
    const id = sql.identifier(col);
    return sql`(select ${key} as "metric", season_code as "seasonCode", person_key as "personKey", player_name as "playerName", club_name as "clubName", club_tv_codes as "clubTvCodes", player_image_url as "playerImageUrl", club_image_url as "clubImageUrl", ${id} as "value" from base where ${id} is not null order by ${id} desc, season_code asc, entry_ordinal asc limit ${BOOK_ROWS})`;
  });
  const result = await catalogRead(() =>
    db.execute(sql`
      with base as materialized (
        select season_code, person_key, player_name, club_name, club_tv_codes, player_image_url, club_image_url, entry_ordinal,
               points, total_rebounds, assists, steals, blocks, pir
        from app_season_player_stats_traditional
        where competition_code = ${COMPETITION_CODE}
          and season_code = any(${SUPPORTED_SEASONS_ARRAY}::text[])
          and phase_code = 'all'
          and mode = 'accumulated'
      )
      ${sql.join(branches, sql` union all `)}
    `),
  );
  type Row = {
    metric: string;
    seasonCode: string;
    personKey: string;
    playerName: string | null;
    clubName: string | null;
    clubTvCodes: string | null;
    playerImageUrl: string | null;
    clubImageUrl: string | null;
    value: string | null;
  };
  const grouped = groupByMetric(result.rows as Row[]);
  const out = new Map<string, RecordRow[]>();
  for (const key of BOOK_METRICS) {
    const shaped = (grouped.get(key) ?? []).map(({ metric: _m, ...player }) => ({
      ...player,
      playerImageUrl: picture(player.playerImageUrl),
      clubImageUrl: picture(player.clubImageUrl),
    }));
    out.set(key, best(shaped, () => 0).records);
  }
  return out;
}

// Top-2 single games for all 6 headline metrics in one query: first compute each season's max per metric via PK bitmap scans,
// derive each metric's exact 2nd-highest season max as a lower bound (any global top-2 row must meet or beat it), then scan
// only the qualifying seasons and rows.
async function bookSingleGamesAll(looksPromise: Promise<Map<string, ClubLooks>>): Promise<Map<string, RecordRow[]>> {
  const branches = BOOK_COLUMNS.map(({ key, col }) => {
    const id = sql.identifier(col);
    return sql`(select ${key} as "metric", season_code as "seasonCode", game_code as "gameCode", person_key as "personKey", person_name as "playerName", club_name as "clubName", club_code as "clubCode", headshot_url as "playerImageUrl", scheduled_at as "scheduledAt", ${id} as "value" from cand where ${id} is not null order by ${id} desc, season_code asc, game_code asc, person_key asc limit ${BOOK_ROWS})`;
  });
  const [result, allLooks] = await Promise.all([
    catalogRead(() =>
      db.execute(sql`
      with per_season as materialized (
        select s.season_code, m.*
        from unnest(${SUPPORTED_SEASONS_ARRAY}::text[]) as s(season_code)
        cross join lateral (
          select max(p.points) as mp,
                 max(p.total_rebounds) as mr,
                 max(p.assists) as ma,
                 max(p.steals) as ms,
                 max(p.blocks) as mb,
                 max(p.pir) as mpir
          from app_game_player_stats p
          where p.competition_code = ${COMPETITION_CODE}
            and p.season_code = s.season_code
            and p.game_code = any(array(
              select g.game_code from app_games g
              where g.competition_code = ${COMPETITION_CODE}
                and g.season_code = s.season_code
                and g.played = true
            ))
        ) m
      ),
      bounds as (
        select
          (select mp from per_season where mp is not null order by mp desc offset 1 limit 1) as b_pts,
          (select mr from per_season where mr is not null order by mr desc offset 1 limit 1) as b_reb,
          (select ma from per_season where ma is not null order by ma desc offset 1 limit 1) as b_ast,
          (select ms from per_season where ms is not null order by ms desc offset 1 limit 1) as b_stl,
          (select mb from per_season where mb is not null order by mb desc offset 1 limit 1) as b_blk,
          (select mpir from per_season where mpir is not null order by mpir desc offset 1 limit 1) as b_pir
      ),
      qualifying_seasons as (
        select ps.season_code
        from per_season ps
        cross join bounds b
        where (b.b_pts is null and ps.mp is not null) or ps.mp >= b.b_pts
           or (b.b_reb is null and ps.mr is not null) or ps.mr >= b.b_reb
           or (b.b_ast is null and ps.ma is not null) or ps.ma >= b.b_ast
           or (b.b_stl is null and ps.ms is not null) or ps.ms >= b.b_stl
           or (b.b_blk is null and ps.mb is not null) or ps.mb >= b.b_blk
           or (b.b_pir is null and ps.mpir is not null) or ps.mpir >= b.b_pir
      ),
      cand as materialized (
        select qs.season_code, r.*
        from qualifying_seasons qs
        cross join bounds b
        cross join lateral (
          select p.game_code, p.person_key, p.person_name, p.club_name, p.club_code, p.headshot_url,
                 (select g.scheduled_at from app_games g
                  where g.competition_code = ${COMPETITION_CODE}
                    and g.season_code = qs.season_code
                    and g.game_code = p.game_code) as scheduled_at,
                 p.points, p.total_rebounds, p.assists, p.steals, p.blocks, p.pir
          from app_game_player_stats p
          where p.competition_code = ${COMPETITION_CODE}
            and p.season_code = qs.season_code
            and (
              (b.b_pts is null and p.points is not null) or p.points >= b.b_pts
              or (b.b_reb is null and p.total_rebounds is not null) or p.total_rebounds >= b.b_reb
              or (b.b_ast is null and p.assists is not null) or p.assists >= b.b_ast
              or (b.b_stl is null and p.steals is not null) or p.steals >= b.b_stl
              or (b.b_blk is null and p.blocks is not null) or p.blocks >= b.b_blk
              or (b.b_pir is null and p.pir is not null) or p.pir >= b.b_pir
            )
            and p.game_code = any(array(
              select g.game_code from app_games g
              where g.competition_code = ${COMPETITION_CODE}
                and g.season_code = qs.season_code
                and g.played = true
            ))
        ) r
      )
      ${sql.join(branches, sql` union all `)}
    `),
    ),
    looksPromise,
  ]);
  type Row = SingleGameRow & { metric: string };
  const grouped = groupByMetric(result.rows as Row[]);
  const out = new Map<string, RecordRow[]>();
  for (const key of BOOK_METRICS) {
    const shaped = (grouped.get(key) ?? []).map(({ metric: _m, clubCode, playerImageUrl, scheduledAt, ...row }) => {
      const looks = allLooks.get(row.seasonCode);
      return {
        seasonCode: row.seasonCode,
        gameCode: Number(row.gameCode),
        personKey: row.personKey,
        playerName: row.playerName,
        clubName: row.clubName,
        scheduledAt: toDate(scheduledAt),
        value: row.value,
        playerImageUrl: picture(playerImageUrl),
        clubImageUrl: looks?.crestOf(clubCode) ?? null,
        clubTvCode: clubCode === null ? null : (looks?.tvCodeOf(clubCode) ?? clubCode),
      };
    });
    out.set(key, best(shaped, (a, b) => a.gameCode - b.gameCode || a.personKey.localeCompare(b.personKey)).records);
  }
  return out;
}

// ---- Season highs ----

// The six categories of Overview's Statistical leaders, in their order.
const SEASON_HIGH_METRICS = ["pointsScored", "totalRebounds", "assists", "steals", "blocks", "pir"] as const;

// Overview's season highs: one season's best single game for each of the leaders' categories, with the opponent. A tie goes to the
// earliest game, as in the record book; null when the season has no played game with the number. With `round`, the best games of
// that one round (Home's Round in review).
export async function getSeasonHighs(seasonCode: string, round?: { phaseCode: string; roundNumber: number }) {
  const inRound = round ? sql`and g.phase_code = ${round.phaseCode} and g.round_number = ${round.roundNumber}` : sql``;
  // One statement: read the played games' lines once, keep those that reach the best value of any metric, then settle each
  // metric's ties among those few.
  const branches = SEASON_HIGH_METRICS.map((key) => {
    const column = sql.identifier(boxColumn(gamePlayerStats, key).name);
    return sql`(select ${key} as "metric", person_key as "personKey", person_name as "playerName", club_name as "clubName", club_code as "clubCode", headshot_url as "playerImageUrl", game_code as "gameCode", scheduled_at as "scheduledAt", local_club_code as "localClubCode", road_club_code as "roadClubCode", ${column} as "value" from candidates where ${column} is not null order by ${column} desc, game_code asc, person_key asc limit 1)`;
  });
  const [result, looks] = await Promise.all([
    catalogRead(() =>
      db.execute(sql`
        with lines as materialized (
          select p.game_code, p.person_key, p.person_name, p.club_name, p.club_code, p.headshot_url,
                 p.points, p.total_rebounds, p.assists, p.steals, p.blocks, p.pir
          from app_game_player_stats p
          where p.competition_code = ${COMPETITION_CODE}
            and p.season_code = ${seasonCode}
            and p.game_code = any(array(
              select g.game_code from app_games g
              where g.competition_code = ${COMPETITION_CODE}
                and g.season_code = ${seasonCode}
                and g.played = true
                ${inRound}
            ))
        ),
        highs as materialized (
          select max(points) as points, max(total_rebounds) as total_rebounds, max(assists) as assists,
                 max(steals) as steals, max(blocks) as blocks, max(pir) as pir
          from lines
        ),
        candidates as materialized (
          select lines.*, g.scheduled_at, g.local_club_code, g.road_club_code
          from lines
          join highs
            on lines.points = highs.points or lines.total_rebounds = highs.total_rebounds or lines.assists = highs.assists
              or lines.steals = highs.steals or lines.blocks = highs.blocks or lines.pir = highs.pir
          join app_games g
            on g.competition_code = ${COMPETITION_CODE} and g.season_code = ${seasonCode} and g.game_code = lines.game_code
        )
        ${sql.join(branches, sql` union all `)}
      `),
    ),
    clubLooks(seasonCode),
  ]);
  type Row = Omit<SingleGameRow, "seasonCode"> & { metric: string; localClubCode: string | null; roadClubCode: string | null };
  const rowOf = new Map((result.rows as Row[]).map((row) => [row.metric, row]));
  const cards = SEASON_HIGH_METRICS.map((key) => {
    const row = rowOf.get(key);
    const opponentCode = row ? (row.clubCode === row.localClubCode ? row.roadClubCode : row.localClubCode) : null;
    return {
      metric: key,
      label: findRecordMetric("single-games", key)!.label,
      record: row
        ? {
            personKey: row.personKey,
            playerName: row.playerName,
            clubName: row.clubName,
            clubCode: row.clubCode,
            clubTvCode: looks.tvCodeOf(row.clubCode),
            playerImageUrl: picture(row.playerImageUrl),
            gameCode: Number(row.gameCode),
            scheduledAt: toDate(row.scheduledAt),
            opponentTvCode: looks.tvCodeOf(opponentCode),
            value: row.value === null ? null : String(row.value),
          }
        : null,
    };
  });
  return { cards };
}

async function bookTeamSeasonsAll(looksPromise: Promise<Map<string, ClubLooks>>): Promise<Map<string, RecordRow[]>> {
  const branches = BOOK_COLUMNS.map(({ key, col }) => {
    const id = sql.identifier(col);
    return sql`(select ${key} as "metric", season_code as "seasonCode", club_code as "clubCode", club_name as "clubName", ${id} as "value" from totals where ${id} is not null order by ${id} desc, season_code asc, club_code asc limit ${BOOK_ROWS})`;
  });
  const [result, allLooks] = await Promise.all([
    catalogRead(() =>
      db.execute(sql`
      with totals as materialized (
        select t.season_code,
               case when t.side = 'local' then g.local_club_code else g.road_club_code end as club_code,
               case when t.side = 'local' then g.local_club_name else g.road_club_name end as club_name,
               sum(t.points) as points,
               sum(t.total_rebounds) as total_rebounds,
               sum(t.assists) as assists,
               sum(t.steals) as steals,
               sum(t.blocks) as blocks,
               sum(t.pir) as pir
        from app_game_team_stats t
        inner join app_games g
          on g.competition_code = t.competition_code
         and g.season_code = t.season_code
         and g.game_code = t.game_code
        where t.competition_code = ${COMPETITION_CODE}
          and t.season_code = any(${SUPPORTED_SEASONS_ARRAY}::text[])
          and t.stats_kind = 'total'
          and g.played = true
          and (case when t.side = 'local' then g.local_club_code else g.road_club_code end) is not null
        group by 1, 2, 3
      )
      ${sql.join(branches, sql` union all `)}
    `),
    ),
    looksPromise,
  ]);
  type Row = { metric: string; seasonCode: string; clubCode: string | null; clubName: string | null; value: string | null };
  const grouped = groupByMetric(result.rows as Row[]);
  const out = new Map<string, RecordRow[]>();
  for (const key of BOOK_METRICS) {
    const shaped = (grouped.get(key) ?? []).map(({ metric: _m, ...row }) => {
      const clubCode = row.clubCode ?? "";
      const looks = allLooks.get(row.seasonCode);
      return {
        seasonCode: row.seasonCode,
        clubCode,
        clubName: row.clubName,
        value: row.value,
        clubTvCode: looks?.tvCodeOf(clubCode) ?? clubCode,
        clubImageUrl: looks?.crestOf(clubCode) ?? null,
      };
    });
    out.set(key, best(shaped, (a, b) => a.clubCode.localeCompare(b.clubCode)).records);
  }
  return out;
}

async function bookTeamGamesAll(looksPromise: Promise<Map<string, ClubLooks>>): Promise<Map<string, RecordRow[]>> {
  const branches = BOOK_COLUMNS.map(({ key, col }) => {
    const id = sql.identifier(col);
    return sql`(select ${key} as "metric", season_code as "seasonCode", game_code as "gameCode", club_code as "clubCode", club_name as "clubName", opponent_club_code as "opponentClubCode", opponent_name as "opponentName", scheduled_at as "scheduledAt", ${id} as "value" from base where ${id} is not null order by ${id} desc, season_code asc, game_code asc, club_code asc limit ${BOOK_ROWS})`;
  });
  const [result, allLooks] = await Promise.all([
    catalogRead(() =>
      db.execute(sql`
      with base as materialized (
        select t.season_code,
               t.game_code,
               case when t.side = 'local' then g.local_club_code else g.road_club_code end as club_code,
               case when t.side = 'local' then g.local_club_name else g.road_club_name end as club_name,
               case when t.side = 'local' then g.road_club_code else g.local_club_code end as opponent_club_code,
               case when t.side = 'local' then g.road_club_name else g.local_club_name end as opponent_name,
               g.scheduled_at,
               t.points, t.total_rebounds, t.assists, t.steals, t.blocks, t.pir
        from app_game_team_stats t
        inner join app_games g
          on g.competition_code = t.competition_code
         and g.season_code = t.season_code
         and g.game_code = t.game_code
        where t.competition_code = ${COMPETITION_CODE}
          and t.season_code = any(${SUPPORTED_SEASONS_ARRAY}::text[])
          and t.stats_kind = 'total'
          and g.played = true
          and (case when t.side = 'local' then g.local_club_code else g.road_club_code end) is not null
      )
      ${sql.join(branches, sql` union all `)}
    `),
    ),
    looksPromise,
  ]);
  type Row = TeamGameRow & { metric: string };
  const grouped = groupByMetric(result.rows as Row[]);
  const out = new Map<string, RecordRow[]>();
  for (const key of BOOK_METRICS) {
    const shaped = (grouped.get(key) ?? []).map(({ metric: _m, scheduledAt, ...row }) => {
      const clubCode = row.clubCode ?? "";
      const looks = allLooks.get(row.seasonCode);
      return {
        seasonCode: row.seasonCode,
        gameCode: Number(row.gameCode),
        clubCode,
        clubName: row.clubName,
        opponentClubCode: row.opponentClubCode,
        opponentName: row.opponentName,
        scheduledAt: toDate(scheduledAt),
        value: row.value,
        clubTvCode: looks?.tvCodeOf(clubCode) ?? clubCode,
        clubImageUrl: looks?.crestOf(clubCode) ?? null,
        opponentTvCode: looks?.tvCodeOf(row.opponentClubCode) ?? null,
      };
    });
    out.set(key, best(shaped, (a, b) => a.gameCode - b.gameCode || a.clubCode.localeCompare(b.clubCode)).records);
  }
  return out;
}

// The record book: for every kind, the headline metrics with their record and the row behind it. One query per kind
// reads every loaded season across all six headline metrics at once.
export async function getRecordBook() {
  const looksPromise = getAllClubLooks();
  const [playerSeasons, singleGames, teamSeasons, teamGames] = await Promise.all([
    bookPlayerSeasonsAll(),
    bookSingleGamesAll(looksPromise),
    bookTeamSeasonsAll(looksPromise),
    bookTeamGamesAll(looksPromise),
  ]);
  const byKind: Record<RecordKind, Map<string, RecordRow[]>> = {
    "player-seasons": playerSeasons,
    "single-games": singleGames,
    "team-seasons": teamSeasons,
    "team-games": teamGames,
  };
  const sections = RECORD_KINDS.map((kind) => ({
    kind,
    cards: BOOK_METRICS.map((key) => {
      const metric = findRecordMetric(kind, key)!;
      return {
        metric: key,
        label: metric.label,
        format: recordFormat(metric, "total"),
        lowerIsBetter: metric.lowerIsBetter ?? false,
        records: byKind[kind].get(key) ?? [],
      };
    }),
  }));
  return { sections };
}
