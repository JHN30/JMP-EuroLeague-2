import { and, asc, desc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { db } from "./client";
import { catalogRead, SUPPORTED_SEASONS } from "./season-catalog";
import {
  registrations,
  seasonStatsAdvanced,
  seasonStatsMisc,
  seasonStatsScoring,
  seasonStatsTraditional,
} from "./season-schema";

const COMPETITION_CODE = "E";

export type Page<T> = { items: T[]; hasMore: boolean; total: number };

export type StatsTraditional = {
  playerRanking: number | null;
  entryOrdinal: number;
  gamesPlayed: string | null;
  gamesStarted: string | null;
  minutesPlayed: string | null;
  pointsScored: string | null;
  twoPointersMade: string | null;
  twoPointersAttempted: string | null;
  twoPointersPercentage: string | null;
  threePointersMade: string | null;
  threePointersAttempted: string | null;
  threePointersPercentage: string | null;
  freeThrowsMade: string | null;
  freeThrowsAttempted: string | null;
  freeThrowsPercentage: string | null;
  offensiveRebounds: string | null;
  defensiveRebounds: string | null;
  totalRebounds: string | null;
  assists: string | null;
  steals: string | null;
  turnovers: string | null;
  blocks: string | null;
  blocksAgainst: string | null;
  foulsCommited: string | null;
  foulsDrawn: string | null;
  pir: string | null;
};

export type StatsAdvanced = {
  playerRanking: number | null;
  entryOrdinal: number;
  gamesPlayed: string | null;
  minutesPlayed: string | null;
  effectiveFieldGoalPercentage: string | null;
  trueShootingPercentage: string | null;
  offensiveReboundsPercentage: string | null;
  defensiveReboundsPercentage: string | null;
  reboundsPercentage: string | null;
  assistsToTurnoversRatio: string | null;
  assistsRatio: string | null;
  turnoversRatio: string | null;
  twoPointAttemptsRatio: string | null;
  threePointAttemptsRatio: string | null;
  freeThrowsRate: string | null;
  possessions: string | null;
};

export type StatsScoring = {
  playerRanking: number | null;
  entryOrdinal: number;
  gamesPlayed: string | null;
  gamesStarted: string | null;
  twoPointAttemptsShare: string | null;
  threePointAttemptsShare: string | null;
  freeThrowsAttemptsShare: string | null;
  twoPointersMadeShare: string | null;
  threePointersMadeShare: string | null;
  freeThrowsMadeShare: string | null;
  twoPointRate: string | null;
  threePointRate: string | null;
  pointsFromTwoPointersPercentage: string | null;
  pointsFromThreePointersPercentage: string | null;
  pointsFromFreeThrowsPercentage: string | null;
};

export type StatsMisc = {
  playerRanking: number | null;
  entryOrdinal: number;
  gamesPlayed: string | null;
  gamesStarted: string | null;
  wins: string | null;
  losses: string | null;
  minutesPlayed: string | null;
  doubleDoubles: string | null;
  tripleDoubles: string | null;
};

export type StatsEntry = {
  personKey: string;
  clubCode: string | null;
  playerName: string | null;
  playerAge: number | null;
  playerImageUrl: string | null;
  positionName: string | null;
  isCalculated: boolean | null;
  minGames: number | null;
  qualified: boolean | null;
  clubName: string | null;
  clubTvCodes: string | null;
  clubImageUrl: string | null;
  traditional: StatsTraditional;
  advanced: StatsAdvanced | null;
  scoring: StatsScoring | null;
  misc: StatsMisc | null;
};

const traditionalFields = {
  playerRanking: seasonStatsTraditional.playerRanking,
  entryOrdinal: seasonStatsTraditional.entryOrdinal,
  gamesPlayed: seasonStatsTraditional.gamesPlayed,
  gamesStarted: seasonStatsTraditional.gamesStarted,
  minutesPlayed: seasonStatsTraditional.minutesPlayed,
  pointsScored: seasonStatsTraditional.pointsScored,
  twoPointersMade: seasonStatsTraditional.twoPointersMade,
  twoPointersAttempted: seasonStatsTraditional.twoPointersAttempted,
  twoPointersPercentage: seasonStatsTraditional.twoPointersPercentage,
  threePointersMade: seasonStatsTraditional.threePointersMade,
  threePointersAttempted: seasonStatsTraditional.threePointersAttempted,
  threePointersPercentage: seasonStatsTraditional.threePointersPercentage,
  freeThrowsMade: seasonStatsTraditional.freeThrowsMade,
  freeThrowsAttempted: seasonStatsTraditional.freeThrowsAttempted,
  freeThrowsPercentage: seasonStatsTraditional.freeThrowsPercentage,
  offensiveRebounds: seasonStatsTraditional.offensiveRebounds,
  defensiveRebounds: seasonStatsTraditional.defensiveRebounds,
  totalRebounds: seasonStatsTraditional.totalRebounds,
  assists: seasonStatsTraditional.assists,
  steals: seasonStatsTraditional.steals,
  turnovers: seasonStatsTraditional.turnovers,
  blocks: seasonStatsTraditional.blocks,
  blocksAgainst: seasonStatsTraditional.blocksAgainst,
  foulsCommited: seasonStatsTraditional.foulsCommited,
  foulsDrawn: seasonStatsTraditional.foulsDrawn,
  pir: seasonStatsTraditional.pir,
};

// In a left-joined group the first field must never be null: Drizzle drops the whole group when it is, and
// playerRanking is null on the rows the pipeline calculated. entryOrdinal is part of the primary key, so it never is.
const advancedFields = {
  entryOrdinal: seasonStatsAdvanced.entryOrdinal,
  playerRanking: seasonStatsAdvanced.playerRanking,
  gamesPlayed: seasonStatsAdvanced.gamesPlayed,
  minutesPlayed: seasonStatsAdvanced.minutesPlayed,
  effectiveFieldGoalPercentage: seasonStatsAdvanced.effectiveFieldGoalPercentage,
  trueShootingPercentage: seasonStatsAdvanced.trueShootingPercentage,
  offensiveReboundsPercentage: seasonStatsAdvanced.offensiveReboundsPercentage,
  defensiveReboundsPercentage: seasonStatsAdvanced.defensiveReboundsPercentage,
  reboundsPercentage: seasonStatsAdvanced.reboundsPercentage,
  assistsToTurnoversRatio: seasonStatsAdvanced.assistsToTurnoversRatio,
  assistsRatio: seasonStatsAdvanced.assistsRatio,
  turnoversRatio: seasonStatsAdvanced.turnoversRatio,
  twoPointAttemptsRatio: seasonStatsAdvanced.twoPointAttemptsRatio,
  threePointAttemptsRatio: seasonStatsAdvanced.threePointAttemptsRatio,
  freeThrowsRate: seasonStatsAdvanced.freeThrowsRate,
  possessions: seasonStatsAdvanced.possessions,
};

const scoringFields = {
  entryOrdinal: seasonStatsScoring.entryOrdinal,
  playerRanking: seasonStatsScoring.playerRanking,
  gamesPlayed: seasonStatsScoring.gamesPlayed,
  gamesStarted: seasonStatsScoring.gamesStarted,
  twoPointAttemptsShare: seasonStatsScoring.twoPointAttemptsShare,
  threePointAttemptsShare: seasonStatsScoring.threePointAttemptsShare,
  freeThrowsAttemptsShare: seasonStatsScoring.freeThrowsAttemptsShare,
  twoPointersMadeShare: seasonStatsScoring.twoPointersMadeShare,
  threePointersMadeShare: seasonStatsScoring.threePointersMadeShare,
  freeThrowsMadeShare: seasonStatsScoring.freeThrowsMadeShare,
  twoPointRate: seasonStatsScoring.twoPointRate,
  threePointRate: seasonStatsScoring.threePointRate,
  pointsFromTwoPointersPercentage: seasonStatsScoring.pointsFromTwoPointersPercentage,
  pointsFromThreePointersPercentage: seasonStatsScoring.pointsFromThreePointersPercentage,
  pointsFromFreeThrowsPercentage: seasonStatsScoring.pointsFromFreeThrowsPercentage,
};

const miscFields = {
  entryOrdinal: seasonStatsMisc.entryOrdinal,
  playerRanking: seasonStatsMisc.playerRanking,
  gamesPlayed: seasonStatsMisc.gamesPlayed,
  gamesStarted: seasonStatsMisc.gamesStarted,
  wins: seasonStatsMisc.wins,
  losses: seasonStatsMisc.losses,
  minutesPlayed: seasonStatsMisc.minutesPlayed,
  doubleDoubles: seasonStatsMisc.doubleDoubles,
  tripleDoubles: seasonStatsMisc.tripleDoubles,
};

function joinOn(
  joined: { competitionCode: unknown; seasonCode: unknown; phaseCode: unknown; mode: unknown; personKey: unknown },
) {
  return and(
    eq(joined.competitionCode as never, seasonStatsTraditional.competitionCode),
    eq(joined.seasonCode as never, seasonStatsTraditional.seasonCode),
    eq(joined.phaseCode as never, seasonStatsTraditional.phaseCode),
    eq(joined.mode as never, seasonStatsTraditional.mode),
    eq(joined.personKey as never, seasonStatsTraditional.personKey),
  );
}

const SORTABLE_FIELDS = {
  gamesPlayed: seasonStatsTraditional.gamesPlayed,
  minutesPlayed: seasonStatsTraditional.minutesPlayed,
  pointsScored: seasonStatsTraditional.pointsScored,
  twoPointersMade: seasonStatsTraditional.twoPointersMade,
  twoPointersAttempted: seasonStatsTraditional.twoPointersAttempted,
  twoPointersPercentage: seasonStatsTraditional.twoPointersPercentage,
  threePointersMade: seasonStatsTraditional.threePointersMade,
  threePointersAttempted: seasonStatsTraditional.threePointersAttempted,
  threePointersPercentage: seasonStatsTraditional.threePointersPercentage,
  freeThrowsMade: seasonStatsTraditional.freeThrowsMade,
  freeThrowsAttempted: seasonStatsTraditional.freeThrowsAttempted,
  freeThrowsPercentage: seasonStatsTraditional.freeThrowsPercentage,
  offensiveRebounds: seasonStatsTraditional.offensiveRebounds,
  defensiveRebounds: seasonStatsTraditional.defensiveRebounds,
  blocksAgainst: seasonStatsTraditional.blocksAgainst,
  foulsCommited: seasonStatsTraditional.foulsCommited,
  foulsDrawn: seasonStatsTraditional.foulsDrawn,
  assistsRatio: seasonStatsAdvanced.assistsRatio,
  turnoversRatio: seasonStatsAdvanced.turnoversRatio,
  freeThrowsRate: seasonStatsAdvanced.freeThrowsRate,
  offensiveReboundsPercentage: seasonStatsAdvanced.offensiveReboundsPercentage,
  defensiveReboundsPercentage: seasonStatsAdvanced.defensiveReboundsPercentage,
  totalRebounds: seasonStatsTraditional.totalRebounds,
  assists: seasonStatsTraditional.assists,
  steals: seasonStatsTraditional.steals,
  turnovers: seasonStatsTraditional.turnovers,
  blocks: seasonStatsTraditional.blocks,
  pir: seasonStatsTraditional.pir,
  effectiveFieldGoalPercentage: seasonStatsAdvanced.effectiveFieldGoalPercentage,
  trueShootingPercentage: seasonStatsAdvanced.trueShootingPercentage,
  reboundsPercentage: seasonStatsAdvanced.reboundsPercentage,
  assistsToTurnoversRatio: seasonStatsAdvanced.assistsToTurnoversRatio,
  possessions: seasonStatsAdvanced.possessions,
  twoPointRate: seasonStatsScoring.twoPointRate,
  threePointRate: seasonStatsScoring.threePointRate,
  pointsFromTwoPointersPercentage: seasonStatsScoring.pointsFromTwoPointersPercentage,
  pointsFromThreePointersPercentage: seasonStatsScoring.pointsFromThreePointersPercentage,
  pointsFromFreeThrowsPercentage: seasonStatsScoring.pointsFromFreeThrowsPercentage,
  wins: seasonStatsMisc.wins,
  losses: seasonStatsMisc.losses,
  doubleDoubles: seasonStatsMisc.doubleDoubles,
  tripleDoubles: seasonStatsMisc.tripleDoubles,
} as const;

export const SORTABLE_STATS_FIELDS = Object.keys(SORTABLE_FIELDS);
export type SortableStatsField = keyof typeof SORTABLE_FIELDS;

// Each player's position in a season, one row per player: the one on their current registration (the active one, else the
// first by sort order). Read once for the whole league, or for one player with `personKey`.
function currentPositions(seasonCode: string, personKey?: string) {
  return db.selectDistinctOn([registrations.personKey], {
    personKey: registrations.personKey,
    positionName: registrations.positionName,
  })
    .from(registrations)
    .where(and(
      eq(registrations.competitionCode, COMPETITION_CODE),
      eq(registrations.seasonCode, seasonCode),
      eq(registrations.roleCode, "J"),
      personKey === undefined ? undefined : eq(registrations.personKey, personKey),
    ))
    .orderBy(
      asc(registrations.personKey),
      sql`${registrations.active} DESC NULLS LAST`,
      asc(registrations.sortOrder),
      asc(registrations.registrationKey),
    )
    .as("positions");
}

// The columns of a StatsEntry, for a query that joins the four stats tables and the players' positions.
function entryFields(positions: ReturnType<typeof currentPositions>) {
  return {
    personKey: seasonStatsTraditional.personKey,
    clubCode: seasonStatsTraditional.clubCode,
    playerName: seasonStatsTraditional.playerName,
    playerAge: seasonStatsTraditional.playerAge,
    playerImageUrl: seasonStatsTraditional.playerImageUrl,
    positionName: positions.positionName,
    isCalculated: seasonStatsTraditional.isCalculated,
    minGames: seasonStatsTraditional.minGames,
    qualified: seasonStatsTraditional.qualified,
    clubName: seasonStatsTraditional.clubName,
    clubTvCodes: seasonStatsTraditional.clubTvCodes,
    clubImageUrl: seasonStatsTraditional.clubImageUrl,
    traditional: traditionalFields,
    advanced: advancedFields,
    scoring: scoringFields,
    misc: miscFields,
  };
}

function leagueScope(seasonCode: string, phaseCode: string, mode: string) {
  return and(
    eq(seasonStatsTraditional.competitionCode, COMPETITION_CODE),
    eq(seasonStatsTraditional.seasonCode, seasonCode),
    eq(seasonStatsTraditional.phaseCode, phaseCode),
    eq(seasonStatsTraditional.mode, mode),
  );
}

// Which players a leaderboard keeps. `qualified` keeps the players who meet the season and phase minimum of games;
// `minGames` keeps players with at least that many games instead (it wins when both are given). `clubCode` keeps one
// club's players, including a traded player whose row names several clubs ("OLY;PAR").
export type StatsFilters = { qualified?: boolean; minGames?: number; clubCode?: string };

export async function getSeasonStats(
  seasonCode: string,
  phaseCode: string,
  mode: string,
  limit: number,
  offset: number,
  personKey?: string,
  sort?: SortableStatsField,
  order: "asc" | "desc" = "asc",
  filters: StatsFilters = {},
): Promise<Page<StatsEntry>> {
  const conditions = [leagueScope(seasonCode, phaseCode, mode)];
  if (personKey !== undefined) conditions.push(eq(seasonStatsTraditional.personKey, personKey));
  if (filters.clubCode !== undefined) {
    conditions.push(sql`${filters.clubCode} = ANY(string_to_array(${seasonStatsTraditional.clubCode}, ';'))`);
  }
  if (filters.minGames !== undefined) {
    conditions.push(sql`${seasonStatsTraditional.gamesPlayed} >= ${filters.minGames}`);
  } else if (filters.qualified) {
    conditions.push(eq(seasonStatsTraditional.qualified, true));
  }

  const sortColumn = sort !== undefined ? SORTABLE_FIELDS[sort] : undefined;
  const orderBy = sortColumn
    ? [
        order === "desc" ? sql`${sortColumn} DESC NULLS LAST` : asc(sortColumn),
        asc(seasonStatsTraditional.entryOrdinal),
      ]
    : [asc(seasonStatsTraditional.entryOrdinal), asc(seasonStatsTraditional.personKey)];

  const positions = currentPositions(seasonCode, personKey);
  const countAll = () => catalogRead(async () => {
    const [row] = await db.select({ count: sql<number>`count(*)::int` })
      .from(seasonStatsTraditional)
      .where(and(...conditions));
    return row?.count ?? 0;
  });
  // A first page that holds every row is its own total, so only an offset or a cut-off page needs the count.
  const [rows, offsetTotal] = await Promise.all([
    catalogRead(() =>
      db.select(entryFields(positions))
        .from(seasonStatsTraditional)
        .leftJoin(seasonStatsAdvanced, joinOn(seasonStatsAdvanced))
        .leftJoin(seasonStatsScoring, joinOn(seasonStatsScoring))
        .leftJoin(seasonStatsMisc, joinOn(seasonStatsMisc))
        .leftJoin(positions, eq(positions.personKey, seasonStatsTraditional.personKey))
        .where(and(...conditions))
        .orderBy(...orderBy)
        .limit(limit + 1)
        .offset(offset),
    ),
    offset > 0 ? countAll() : null,
  ]);
  const hasMore = rows.length > limit;
  const total = offsetTotal ?? (hasMore ? await countAll() : rows.length);
  return { items: rows.slice(0, limit), hasMore, total };
}

// The qualified leader of each stat, in one statement: the first row `getSeasonStats` gives for it with `qualified`, highest
// first (nulls last, then entry order, so a stat nobody has still names the first player). Null when nobody qualifies.
export async function getSeasonStatsLeaders(
  seasonCode: string,
  phaseCode: string,
  mode: string,
  stats: SortableStatsField[],
): Promise<Map<SortableStatsField, StatsEntry | null>> {
  // One pass over the qualified players picks every leader's entry, and only those rows are then read in full.
  const names = stats.map((stat) => sql`${stat}`);
  const winners = stats.map((stat) =>
    sql`(array_agg(${seasonStatsTraditional.entryOrdinal} order by ${SORTABLE_FIELDS[stat]} desc nulls last, ${seasonStatsTraditional.entryOrdinal}))[1]`);
  const leaders = db.select({
    stat: sql<SortableStatsField>`unnest(array[${sql.join(names, sql`, `)}]::text[])`.as("stat"),
    entryOrdinal: sql<number>`unnest(array[${sql.join(winners, sql`, `)}])`.as("leader_ordinal"),
  })
    .from(seasonStatsTraditional)
    .leftJoin(seasonStatsAdvanced, joinOn(seasonStatsAdvanced))
    .leftJoin(seasonStatsScoring, joinOn(seasonStatsScoring))
    .leftJoin(seasonStatsMisc, joinOn(seasonStatsMisc))
    .where(and(leagueScope(seasonCode, phaseCode, mode), eq(seasonStatsTraditional.qualified, true)))
    .as("leaders");
  const positions = currentPositions(seasonCode);

  const rows = await catalogRead(() =>
    db.select({ stat: leaders.stat, ...entryFields(positions) })
      .from(leaders)
      .innerJoin(seasonStatsTraditional, and(
        leagueScope(seasonCode, phaseCode, mode),
        eq(seasonStatsTraditional.entryOrdinal, leaders.entryOrdinal),
      ))
      .leftJoin(seasonStatsAdvanced, joinOn(seasonStatsAdvanced))
      .leftJoin(seasonStatsScoring, joinOn(seasonStatsScoring))
      .leftJoin(seasonStatsMisc, joinOn(seasonStatsMisc))
      .leftJoin(positions, eq(positions.personKey, seasonStatsTraditional.personKey)),
  );
  const byStat = new Map(rows.map(({ stat, ...entry }) => [stat, entry]));
  return new Map(stats.map((stat) => [stat, byStat.get(stat) ?? null]));
}

// One player's per-game RS and `all` season stats across all given seasons (reusing caller-loaded positions).
// Reads each of the four tables directly with person_key pushed down so Postgres never hash/nested-loop joins across seasons.
export async function getPlayerCareerSeasonStats(
  seasonCodes: string[],
  personKey: string,
): Promise<Map<string, { RS: Omit<StatsEntry, "positionName"> | null; all: Omit<StatsEntry, "positionName"> | null }>> {
  const bySeason = new Map<string, { RS: Omit<StatsEntry, "positionName"> | null; all: Omit<StatsEntry, "positionName"> | null }>();
  if (seasonCodes.length === 0) return bySeason;

  const scopeOf = (table: typeof seasonStatsTraditional | typeof seasonStatsAdvanced | typeof seasonStatsScoring | typeof seasonStatsMisc) =>
    and(
      eq(table.competitionCode, COMPETITION_CODE),
      inArray(table.seasonCode, seasonCodes),
      inArray(table.phaseCode, ["RS", "all"]),
      eq(table.mode, "perGame"),
      eq(table.personKey, personKey),
    );

  const [tradRows, advRows, scoreRows, miscRows] = await Promise.all([
    catalogRead(() =>
      db.select({
        seasonCode: seasonStatsTraditional.seasonCode,
        phaseCode: seasonStatsTraditional.phaseCode,
        personKey: seasonStatsTraditional.personKey,
        clubCode: seasonStatsTraditional.clubCode,
        playerName: seasonStatsTraditional.playerName,
        playerAge: seasonStatsTraditional.playerAge,
        playerImageUrl: seasonStatsTraditional.playerImageUrl,
        isCalculated: seasonStatsTraditional.isCalculated,
        minGames: seasonStatsTraditional.minGames,
        qualified: seasonStatsTraditional.qualified,
        clubName: seasonStatsTraditional.clubName,
        clubTvCodes: seasonStatsTraditional.clubTvCodes,
        clubImageUrl: seasonStatsTraditional.clubImageUrl,
        traditional: traditionalFields,
      })
        .from(seasonStatsTraditional)
        .where(scopeOf(seasonStatsTraditional))
        .orderBy(asc(seasonStatsTraditional.seasonCode), asc(seasonStatsTraditional.phaseCode), asc(seasonStatsTraditional.entryOrdinal)),
    ),
    catalogRead(() =>
      db.select({ seasonCode: seasonStatsAdvanced.seasonCode, phaseCode: seasonStatsAdvanced.phaseCode, data: advancedFields })
        .from(seasonStatsAdvanced)
        .where(scopeOf(seasonStatsAdvanced))
        .orderBy(asc(seasonStatsAdvanced.entryOrdinal)),
    ),
    catalogRead(() =>
      db.select({ seasonCode: seasonStatsScoring.seasonCode, phaseCode: seasonStatsScoring.phaseCode, data: scoringFields })
        .from(seasonStatsScoring)
        .where(scopeOf(seasonStatsScoring))
        .orderBy(asc(seasonStatsScoring.entryOrdinal)),
    ),
    catalogRead(() =>
      db.select({ seasonCode: seasonStatsMisc.seasonCode, phaseCode: seasonStatsMisc.phaseCode, data: miscFields })
        .from(seasonStatsMisc)
        .where(scopeOf(seasonStatsMisc))
        .orderBy(asc(seasonStatsMisc.entryOrdinal)),
    ),
  ]);

  const indexFirst = <T>(rows: Array<{ seasonCode: string; phaseCode: string; data: T }>) => {
    const map = new Map<string, T>();
    for (const row of rows) {
      const key = `${row.seasonCode}:${row.phaseCode}`;
      if (!map.has(key)) map.set(key, row.data);
    }
    return map;
  };
  const advMap = indexFirst(advRows);
  const scoreMap = indexFirst(scoreRows);
  const miscMap = indexFirst(miscRows);

  for (const { seasonCode, phaseCode, ...entry } of tradRows) {
    if (phaseCode !== "RS" && phaseCode !== "all") continue;
    let bucket = bySeason.get(seasonCode);
    if (!bucket) {
      bucket = { RS: null, all: null };
      bySeason.set(seasonCode, bucket);
    }
    if (bucket[phaseCode] === null) {
      const key = `${seasonCode}:${phaseCode}`;
      bucket[phaseCode] = {
        ...entry,
        advanced: advMap.get(key) ?? null,
        scoring: scoreMap.get(key) ?? null,
        misc: miscMap.get(key) ?? null,
      };
    }
  }
  return bySeason;
}

// The season totals a record can rank: every one is a key of SORTABLE_FIELDS.
export type RecordMetric =
  | "pointsScored"
  | "totalRebounds"
  | "offensiveRebounds"
  | "defensiveRebounds"
  | "assists"
  | "steals"
  | "blocks"
  | "twoPointersMade"
  | "threePointersMade"
  | "freeThrowsMade"
  | "pir";

// The top players on one whole-season traditional metric across all supported seasons, in one query.
// With `minGamesBySeason`, reads per-game averages filtered by each season's regular-season minimum.
export async function getSeasonRecordRowsAll(
  metric: RecordMetric,
  limit: number,
  minGamesBySeason?: number[],
) {
  const perGame = minGamesBySeason !== undefined;
  const col = sql.identifier(SORTABLE_FIELDS[metric].name);
  const seasonsParam = `{${SUPPORTED_SEASONS.join(",")}}`;

  if (!perGame) {
    const result = await catalogRead(() =>
      db.execute(sql`
        select s.season_code as "seasonCode", r.*
        from unnest(${seasonsParam}::text[]) as s(season_code)
        cross join lateral (
          select st.person_key as "personKey",
                 st.player_name as "playerName",
                 st.club_name as "clubName",
                 st.club_tv_codes as "clubTvCodes",
                 st.player_image_url as "playerImageUrl",
                 st.club_image_url as "clubImageUrl",
                 null::int as "regularGames",
                 st.${col} as "value"
          from app_season_player_stats_traditional st
          where st.competition_code = ${COMPETITION_CODE}
            and st.season_code = s.season_code
            and st.phase_code = 'all'
            and st.mode = 'accumulated'
            and st.${col} is not null
          order by st.${col} desc, st.entry_ordinal asc
          limit ${limit}
        ) r
      `),
    );
    return result.rows as Array<{
      seasonCode: string;
      personKey: string;
      playerName: string | null;
      clubName: string | null;
      clubTvCodes: string | null;
      playerImageUrl: string | null;
      clubImageUrl: string | null;
      regularGames: number | null;
      value: string | null;
    }>;
  }

  const minsParam = `{${minGamesBySeason.join(",")}}`;
  const result = await catalogRead(() =>
    db.execute(sql`
      select s.season_code as "seasonCode", r.*
      from unnest(${seasonsParam}::text[], ${minsParam}::int[]) as s(season_code, min_games)
      cross join lateral (
        select st.person_key as "personKey",
               st.player_name as "playerName",
               st.club_name as "clubName",
               st.club_tv_codes as "clubTvCodes",
               st.player_image_url as "playerImageUrl",
               st.club_image_url as "clubImageUrl",
               reg.regular_games as "regularGames",
               st.${col} as "value"
        from app_season_player_stats_traditional st
        left join (
          select person_key, sum(games_played)::int as regular_games
          from app_season_player_stats_traditional
          where competition_code = ${COMPETITION_CODE}
            and season_code = s.season_code
            and phase_code in ('RS', 'TS')
            and mode = 'accumulated'
          group by person_key
        ) reg on reg.person_key = st.person_key
        where st.competition_code = ${COMPETITION_CODE}
          and st.season_code = s.season_code
          and st.phase_code = 'all'
          and st.mode = 'perGame'
          and st.${col} is not null
          and coalesce(reg.regular_games, 0) >= s.min_games
        order by st.${col} desc, st.entry_ordinal asc
        limit ${limit}
      ) r
    `),
  );
  return result.rows as Array<{
    seasonCode: string;
    personKey: string;
    playerName: string | null;
    clubName: string | null;
    clubTvCodes: string | null;
    playerImageUrl: string | null;
    clubImageUrl: string | null;
    regularGames: number | null;
    value: string | null;
  }>;
}
