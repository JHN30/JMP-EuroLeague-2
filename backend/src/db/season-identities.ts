import { and, asc, desc, eq, exists, ilike, inArray, isNull, or, sql } from "drizzle-orm";
import { db } from "./client";
import { remembered } from "./remembered";
import { catalogRead } from "./season-catalog";
import { clubIdentities, clubs, games, people, registrations, seasonStatsTraditional, standings } from "./season-schema";

const COMPETITION_CODE = "E";
const PLAYER_ROLE_CODE = "J";

export type Page<T> = { items: T[]; hasMore: boolean };
export type CountedPage<T> = Page<T> & { total: number };

export type Team = {
  clubCode: string;
  name: string | null;
  abbreviatedName: string | null;
  countryCode: string | null;
  crestUrl: string | null;
};

// A club as the API names it: the club's permanent code and, for the requested season, the TV code it goes by.
export type TeamRef = Team & { tvCode: string };

// A club in the season's teams list: also the city it plays in, as the feed writes it.
export type TeamListItem = TeamRef & { city: string | null };

export type Player = {
  personKey: string;
  name: string | null;
  jerseyName: string | null;
  countryCode: string | null;
  heightCm: number | null;
  weightKg: number | null;
  // The birth date as YYYY-MM-DD.
  birthDate: string | null;
};

// A directory entry: the player plus what the card shows beside the name. The photo exists only for a player who has
// played (it comes from the season statistics), and the club is the one on his current registration.
export type PlayerListEntry = Player & {
  imageUrl: string | null;
  clubCode: string | null;
  clubName: string | null;
  crestUrl: string | null;
  clubTvCode: string | null;
  dorsal: string | null;
  positionName: string | null;
};

export type Registration = {
  registrationKey: string;
  personKey: string;
  clubCode: string | null;
  roleCode: string | null;
  roleName: string | null;
  active: boolean | null;
  sortOrder: number | null;
  dorsal: string | null;
  positionName: string | null;
};

export type RosterEntry = Registration & { player: Player | null };
export type PlayerRegistration = Registration & { team: TeamRef | null };

const teamFields = {
  clubCode: clubs.clubCode,
  name: clubs.name,
  abbreviatedName: clubs.abbreviatedName,
  countryCode: clubs.countryCode,
  crestUrl: clubs.crestUrl,
};

const playerFields = {
  personKey: people.personKey,
  name: people.name,
  jerseyName: people.jerseyName,
  countryCode: people.countryCode,
  heightCm: people.heightCm,
  weightKg: people.weightKg,
  birthDate: sql<string | null>`to_char(${people.birthAt}, 'YYYY-MM-DD')`,
};

const registrationFields = {
  registrationKey: registrations.registrationKey,
  personKey: registrations.personKey,
  clubCode: registrations.clubCode,
  roleCode: registrations.roleCode,
  roleName: registrations.roleName,
  active: registrations.active,
  sortOrder: registrations.sortOrder,
  dorsal: registrations.dorsal,
  positionName: registrations.positionName,
};

function playerScope(seasonCode: string) {
  // The live registration role J is "Player"; other roles are staff.
  return and(
    eq(people.competitionCode, COMPETITION_CODE),
    eq(people.seasonCode, seasonCode),
    or(eq(people.isReferee, false), isNull(people.isReferee)),
    exists(db.select({ one: sql`1` }).from(registrations).where(and(
      eq(registrations.competitionCode, COMPETITION_CODE),
      eq(registrations.seasonCode, seasonCode),
      eq(registrations.personKey, people.personKey),
      eq(registrations.roleCode, PLAYER_ROLE_CODE),
    ))),
  );
}

// A club code mapped to the code the club goes by on TV in one season. It is the most recent non-empty `club_tv_code` the
// season's standings hold for the club (regular-season rows first, then the highest round); a club the standings do not
// code gets its abbreviated name, and failing that its club code. The club code is the club's permanent ID, while the TV
// code follows sponsors and renames, so the same club can have a different one in another season.
export type ClubTvCodes = Map<string, string>;

export const getClubTvCodes = remembered(async function getClubTvCodes(seasonCode: string): Promise<ClubTvCodes> {
  const [clubRows, standingRows] = await Promise.all([
    catalogRead(() =>
      db.select({ clubCode: clubs.clubCode, abbreviatedName: clubs.abbreviatedName })
        .from(clubs)
        .where(and(eq(clubs.competitionCode, COMPETITION_CODE), eq(clubs.seasonCode, seasonCode))),
    ),
    catalogRead(() =>
      db.selectDistinctOn([standings.clubCode], { clubCode: standings.clubCode, tvCode: standings.clubTvCode })
        .from(standings)
        .where(and(
          eq(standings.competitionCode, COMPETITION_CODE),
          eq(standings.seasonCode, seasonCode),
          sql`btrim(${standings.clubTvCode}) <> ''`,
        ))
        .orderBy(standings.clubCode, sql`(${standings.phaseCode} = 'RS') desc`, desc(standings.roundNumber)),
    ),
  ]);
  const fromStandings = new Map<string, string>();
  for (const row of standingRows) if (row.tvCode) fromStandings.set(row.clubCode, row.tvCode.trim());
  const codes: ClubTvCodes = new Map();
  for (const club of clubRows) {
    codes.set(club.clubCode, fromStandings.get(club.clubCode) ?? (club.abbreviatedName?.trim() || club.clubCode));
  }
  for (const [clubCode, tvCode] of fromStandings) codes.set(clubCode, tvCode);
  return codes;
});

// The TV code of a club, or `null` for no club. A club the lookup does not know (not in the season's club list) falls back
// to its abbreviated name, then its club code.
export function tvCodeOf(codes: ClubTvCodes, clubCode: string | null, abbreviatedName?: string | null): string | null {
  if (clubCode === null) return null;
  return codes.get(clubCode) ?? (abbreviatedName?.trim() || clubCode);
}

function withTvCode(team: Team, codes: ClubTvCodes): TeamRef {
  return { ...team, tvCode: tvCodeOf(codes, team.clubCode, team.abbreviatedName) ?? team.clubCode };
}

export const getTeams = remembered(async function getTeams(seasonCode: string): Promise<TeamListItem[]> {
  const [rows, codes] = await Promise.all([
    catalogRead(() =>
      db.select({ ...teamFields, city: clubs.city })
        .from(clubs)
        .where(and(eq(clubs.competitionCode, COMPETITION_CODE), eq(clubs.seasonCode, seasonCode)))
        .orderBy(asc(clubs.name), asc(clubs.clubCode)),
    ),
    getClubTvCodes(seasonCode),
  ]);
  return rows.map(({ city, ...team }) => ({ ...withTvCode(team, codes), city: city?.trim() || null }));
});

// Every club across these seasons, one item per club code in the `getTeams` shape, taken from the latest season the club
// appears in (with that season's TV code). Ordered by club code.
export async function getTeamsAcrossSeasons(seasonCodes: string[]): Promise<TeamListItem[]> {
  if (seasonCodes.length === 0) return [];
  const rows = await catalogRead(() =>
    db.selectDistinctOn([clubs.clubCode], { ...teamFields, city: clubs.city, seasonCode: clubs.seasonCode })
      .from(clubs)
      .where(and(eq(clubs.competitionCode, COMPETITION_CODE), inArray(clubs.seasonCode, seasonCodes)))
      .orderBy(asc(clubs.clubCode), desc(clubs.seasonCode)),
  );
  const latestSeasons = [...new Set(rows.map((row) => row.seasonCode))];
  const codesBySeason = new Map(await Promise.all(latestSeasons.map(async (seasonCode) => [seasonCode, await getClubTvCodes(seasonCode)] as const)));
  return rows.map(({ city, seasonCode, ...team }) => ({
    ...withTvCode(team, codesBySeason.get(seasonCode) ?? new Map()),
    city: city?.trim() || null,
  }));
}

// Whether the season has this exact club code, read from its kept teams list.
export async function hasTeam(seasonCode: string, clubCode: string): Promise<boolean> {
  return (await getTeams(seasonCode)).some((team) => team.clubCode === clubCode);
}

// One team with its TV code. The handlers that only need to know a team exists use hasTeam.
export async function getTeamRef(seasonCode: string, clubCode: string): Promise<TeamRef | null> {
  const rows = await catalogRead(() =>
    db.select(teamFields)
      .from(clubs)
      .where(and(
        eq(clubs.competitionCode, COMPETITION_CODE),
        eq(clubs.seasonCode, seasonCode),
        eq(clubs.clubCode, clubCode),
      ))
      .limit(1),
  );
  const team = rows[0];
  return team ? withTvCode(team, await getClubTvCodes(seasonCode)) : null;
}

export type ClubDetails = {
  city: string | null;
  website: string | null;
  arena: string | null;
  firstSeasonCode: string | null;
  lastSeasonCode: string | null;
  seasonsPlayed: number | null;
};

// Where a club plays and how long it has been in the EuroLeague. The arena is the one most of its home games that season are in
// (scheduled ones too): the club row's venue code does not always match the games' codes. The history covers every season.
export async function getClubDetails(seasonCode: string, clubCode: string): Promise<ClubDetails> {
  const homeGames = sql<number>`count(*)`;
  const [clubRows, identityRows, arenaRows] = await Promise.all([
    catalogRead(() =>
      db.select({ city: clubs.city, website: clubs.website })
        .from(clubs)
        .where(and(eq(clubs.competitionCode, COMPETITION_CODE), eq(clubs.seasonCode, seasonCode), eq(clubs.clubCode, clubCode)))
        .limit(1),
    ),
    catalogRead(() =>
      db.select({
        firstSeasonCode: clubIdentities.firstSeasonCode,
        lastSeasonCode: clubIdentities.lastSeasonCode,
        seasonsPlayed: clubIdentities.seasonsPlayed,
      })
        .from(clubIdentities)
        .where(and(eq(clubIdentities.competitionCode, COMPETITION_CODE), eq(clubIdentities.clubCode, clubCode)))
        .limit(1),
    ),
    catalogRead(() =>
      db.select({ name: games.venueName })
        .from(games)
        .where(and(
          eq(games.competitionCode, COMPETITION_CODE),
          eq(games.seasonCode, seasonCode),
          eq(games.localClubCode, clubCode),
          sql`coalesce(${games.venueName}, '') <> ''`,
        ))
        .groupBy(games.venueName)
        .orderBy(desc(homeGames), asc(games.venueName))
        .limit(1),
    ),
  ]);
  const identity = identityRows[0];
  return {
    city: clubRows[0]?.city || null,
    website: clubRows[0]?.website || null,
    arena: arenaRows[0]?.name ?? null,
    firstSeasonCode: identity?.firstSeasonCode || null,
    lastSeasonCode: identity?.lastSeasonCode || null,
    seasonsPlayed: identity?.seasonsPlayed ?? null,
  };
}

// The positions a player registration can name, as the feed writes them.
export const PLAYER_POSITIONS = ["Guard", "Forward", "Center"] as const;
export type PlayerListFilters = { search?: string; clubCode?: string; position?: string };

export async function getPlayers(
  seasonCode: string,
  limit: number,
  offset: number,
  { search, clubCode, position }: PlayerListFilters = {},
): Promise<CountedPage<PlayerListEntry>> {
  const conditions = [playerScope(seasonCode)];
  if (search) {
    // The text is matched literally: `%` and `_` would otherwise be ILIKE wildcards (backslash is PostgreSQL's escape).
    const pattern = `%${search.replace(/[\\%_]/g, "\\$&")}%`;
    conditions.push(or(ilike(people.name, pattern), ilike(people.jerseyName, pattern))!);
  }
  // A club or a position matches a player registration of the season, so a player who changed clubs is under each club,
  // with the position that registration names.
  if (clubCode || position) {
    conditions.push(exists(db.select({ one: sql`1` }).from(registrations).where(and(
      eq(registrations.competitionCode, COMPETITION_CODE),
      eq(registrations.seasonCode, seasonCode),
      eq(registrations.personKey, people.personKey),
      eq(registrations.roleCode, PLAYER_ROLE_CODE),
      clubCode ? eq(registrations.clubCode, clubCode) : undefined,
      position ? eq(registrations.positionName, position) : undefined,
    ))));
  }
  const scope = and(...conditions);
  const [pageRows, countRows] = await Promise.all([
    catalogRead(() =>
      db.select(playerFields)
        .from(people)
        .where(scope)
        .orderBy(asc(people.name), asc(people.personKey))
        .limit(limit + 1)
        .offset(offset),
    ),
    catalogRead(() =>
      db.select({ count: sql<number>`count(*)::int` }).from(people).where(scope),
    ),
  ]);
  const players = pageRows.slice(0, limit);
  const [details, codes] = await Promise.all([
    getPlayerListDetails(seasonCode, players.map((player) => player.personKey)),
    getClubTvCodes(seasonCode),
  ]);
  return {
    items: players.map((player) => ({ ...player, ...listEntryDetails(details, player.personKey, codes) })),
    hasMore: pageRows.length > limit,
    total: countRows[0]?.count ?? 0,
  };
}

function listEntryDetails(details: Awaited<ReturnType<typeof getPlayerListDetails>>, personKey: string, codes: ClubTvCodes) {
  const registration = details.registrations.get(personKey);
  return {
    imageUrl: details.images.get(personKey) ?? null,
    clubCode: registration?.clubCode ?? null,
    clubName: registration?.clubName ?? null,
    crestUrl: registration?.crestUrl ?? null,
    clubTvCode: tvCodeOf(codes, registration?.clubCode ?? null),
    dorsal: registration?.dorsal ?? null,
    positionName: registration?.positionName ?? null,
  };
}

// Two small lookups for one page of players: each one's current registration (the active one, else the first by sort
// order) with its club, and a photo from the season statistics (the same picture in every phase and mode).
async function getPlayerListDetails(seasonCode: string, personKeys: string[]) {
  const registrationsByPerson = new Map<
    string,
    { clubCode: string | null; clubName: string | null; crestUrl: string | null; dorsal: string | null; positionName: string | null }
  >();
  if (personKeys.length === 0) return { registrations: registrationsByPerson, images: new Map<string, string>() };

  const [registrationRows, images] = await Promise.all([
    catalogRead(() =>
      db.select({
        personKey: registrations.personKey,
        active: registrations.active,
        clubCode: registrations.clubCode,
        clubName: clubs.name,
        crestUrl: clubs.crestUrl,
        dorsal: registrations.dorsal,
        positionName: registrations.positionName,
      })
        .from(registrations)
        .leftJoin(clubs, and(
          eq(clubs.competitionCode, registrations.competitionCode),
          eq(clubs.seasonCode, registrations.seasonCode),
          eq(clubs.clubCode, registrations.clubCode),
        ))
        .where(and(
          eq(registrations.competitionCode, COMPETITION_CODE),
          eq(registrations.seasonCode, seasonCode),
          eq(registrations.roleCode, PLAYER_ROLE_CODE),
          inArray(registrations.personKey, personKeys),
        ))
        .orderBy(asc(registrations.sortOrder), asc(registrations.registrationKey)),
    ),
    getPlayerImages(seasonCode, personKeys),
  ]);

  // Rows come in sort order, so the first one seen is the fallback and an active one replaces it.
  const activeSeen = new Set<string>();
  for (const { personKey, active, ...rest } of registrationRows) {
    if (!registrationsByPerson.has(personKey) || (active === true && !activeSeen.has(personKey))) {
      registrationsByPerson.set(personKey, rest);
    }
    if (active === true) activeSeen.add(personKey);
  }
  return { registrations: registrationsByPerson, images };
}

// The photo of each of these players (the season statistics are the only place the feed keeps one); a player who has not
// played has none. A season can hold several for one player, so the first by address is taken to show the same one everywhere.
export async function getPlayerImages(seasonCode: string, personKeys: string[]): Promise<Map<string, string>> {
  if (personKeys.length === 0) return new Map();
  const rows = await catalogRead(() =>
    db.select({
      personKey: seasonStatsTraditional.personKey,
      imageUrl: sql<string>`min(${seasonStatsTraditional.playerImageUrl})`,
    })
      .from(seasonStatsTraditional)
      .where(and(
        eq(seasonStatsTraditional.competitionCode, COMPETITION_CODE),
        eq(seasonStatsTraditional.seasonCode, seasonCode),
        inArray(seasonStatsTraditional.personKey, personKeys),
        sql`${seasonStatsTraditional.playerImageUrl} <> ''`,
      ))
      .groupBy(seasonStatsTraditional.personKey),
  );
  return new Map(rows.map((row) => [row.personKey, row.imageUrl]));
}

// Whether the person is a player this season (the same test getPlayer applies), without the profile.
export async function hasPlayer(seasonCode: string, personKey: string): Promise<boolean> {
  const rows = await catalogRead(() =>
    db.select({ personKey: people.personKey })
      .from(people)
      .where(and(playerScope(seasonCode), eq(people.personKey, personKey)))
      .limit(1),
  );
  return rows.length > 0;
}

export async function getPlayer(seasonCode: string, personKey: string): Promise<PlayerListEntry | null> {
  const rows = await catalogRead(() =>
    db.select(playerFields)
      .from(people)
      .where(and(playerScope(seasonCode), eq(people.personKey, personKey)))
      .limit(1),
  );
  const player = rows[0];
  if (!player) return null;
  const [details, codes] = await Promise.all([getPlayerListDetails(seasonCode, [personKey]), getClubTvCodes(seasonCode)]);
  return { ...player, ...listEntryDetails(details, personKey, codes) };
}

// The seasons among these in which the person is a player (the same test `getPlayer` applies to one season), in one query.
export async function getPlayerSeasonCodes(personKey: string, seasonCodes: string[]): Promise<string[]> {
  if (seasonCodes.length === 0) return [];
  const rows = await catalogRead(() =>
    db.selectDistinct({ seasonCode: people.seasonCode })
      .from(people)
      .where(and(
        eq(people.competitionCode, COMPETITION_CODE),
        inArray(people.seasonCode, seasonCodes),
        eq(people.personKey, personKey),
        or(eq(people.isReferee, false), isNull(people.isReferee)),
        exists(db.select({ one: sql`1` }).from(registrations).where(and(
          eq(registrations.competitionCode, COMPETITION_CODE),
          eq(registrations.seasonCode, people.seasonCode),
          eq(registrations.personKey, people.personKey),
          eq(registrations.roleCode, PLAYER_ROLE_CODE),
        ))),
      )),
  );
  return rows.map((row) => row.seasonCode);
}

export async function getTeamRoster(
  seasonCode: string,
  clubCode: string,
  limit: number,
  offset: number,
): Promise<Page<RosterEntry>> {
  const rows = await catalogRead(() =>
    db.select({ registration: registrationFields, player: playerFields })
      .from(registrations)
      .leftJoin(people, and(
        eq(people.competitionCode, registrations.competitionCode),
        eq(people.seasonCode, registrations.seasonCode),
        eq(people.personKey, registrations.personKey),
      ))
      .where(and(
        eq(registrations.competitionCode, COMPETITION_CODE),
        eq(registrations.seasonCode, seasonCode),
        eq(registrations.clubCode, clubCode),
        eq(registrations.roleCode, PLAYER_ROLE_CODE),
        or(eq(people.isReferee, false), isNull(people.isReferee)),
      ))
      .orderBy(asc(registrations.sortOrder), asc(registrations.registrationKey))
      .limit(limit + 1)
      .offset(offset),
  );
  return {
    items: rows.slice(0, limit).map((row) => ({ ...row.registration, player: row.player })),
    hasMore: rows.length > limit,
  };
}

// The feed's coaching roles in registrations: E is the head coach and A an assistant (its own spelling is "Assitant").
const HEAD_COACH_ROLE_CODE = "E";
const ASSISTANT_COACH_ROLE_CODE = "A";

export type Coach = {
  personKey: string;
  name: string | null;
  countryCode: string | null;
  roleCode: string;
};

// A club's current head coach and assistants, the head coach first, then the assistants by name. Staff have no photo or
// height in the data, only a name and a nationality.
export async function getTeamCoaches(seasonCode: string, clubCode: string): Promise<Coach[]> {
  const rows = await catalogRead(() =>
    db.select({
      personKey: registrations.personKey,
      roleCode: registrations.roleCode,
      name: people.name,
      countryCode: people.countryCode,
    })
      .from(registrations)
      .leftJoin(people, and(
        eq(people.competitionCode, registrations.competitionCode),
        eq(people.seasonCode, registrations.seasonCode),
        eq(people.personKey, registrations.personKey),
      ))
      .where(and(
        eq(registrations.competitionCode, COMPETITION_CODE),
        eq(registrations.seasonCode, seasonCode),
        eq(registrations.clubCode, clubCode),
        inArray(registrations.roleCode, [HEAD_COACH_ROLE_CODE, ASSISTANT_COACH_ROLE_CODE]),
        or(eq(registrations.active, true), isNull(registrations.active)),
      ))
      .orderBy(asc(registrations.roleCode), asc(people.name), asc(registrations.personKey)),
  );
  // "A" sorts before "E", so put the head coach first explicitly.
  return rows
    .filter((row): row is typeof row & { roleCode: string } => row.roleCode !== null)
    .sort((a, b) => Number(b.roleCode === HEAD_COACH_ROLE_CODE) - Number(a.roleCode === HEAD_COACH_ROLE_CODE));
}

const getAllSeasonClubTvCodes = remembered(async function getAllSeasonClubTvCodes(): Promise<Map<string, ClubTvCodes>> {
  const [clubRows, standingRows] = await Promise.all([
    catalogRead(() =>
      db.select({ seasonCode: clubs.seasonCode, clubCode: clubs.clubCode, abbreviatedName: clubs.abbreviatedName })
        .from(clubs)
        .where(eq(clubs.competitionCode, COMPETITION_CODE)),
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
          sql`btrim(${standings.clubTvCode}) <> ''`,
        ))
        .orderBy(standings.seasonCode, standings.clubCode, sql`(${standings.phaseCode} = 'RS') desc`, desc(standings.roundNumber)),
    ),
  ]);
  const fromStandings = new Map<string, Map<string, string>>();
  for (const row of standingRows) {
    if (!row.tvCode) continue;
    let map = fromStandings.get(row.seasonCode);
    if (!map) {
      map = new Map();
      fromStandings.set(row.seasonCode, map);
    }
    map.set(row.clubCode, row.tvCode.trim());
  }
  const result = new Map<string, ClubTvCodes>();
  const ensure = (seasonCode: string) => {
    let map = result.get(seasonCode);
    if (!map) {
      map = new Map();
      result.set(seasonCode, map);
    }
    return map;
  };
  for (const club of clubRows) {
    ensure(club.seasonCode).set(
      club.clubCode,
      fromStandings.get(club.seasonCode)?.get(club.clubCode) ?? (club.abbreviatedName?.trim() || club.clubCode),
    );
  }
  for (const [seasonCode, map] of fromStandings) {
    const codes = ensure(seasonCode);
    for (const [clubCode, tvCode] of map) codes.set(clubCode, tvCode);
  }
  return result;
}, 1);

// Club TV codes across multiple seasons, cached across career lookups (reusing single-season cache when only one is requested).
export async function getClubTvCodesForSeasons(seasonCodes: string[]): Promise<Map<string, ClubTvCodes>> {
  const unique = [...new Set(seasonCodes)];
  const result = new Map<string, ClubTvCodes>();
  if (unique.length === 0) return result;
  if (unique.length === 1) {
    result.set(unique[0], await getClubTvCodes(unique[0]));
    return result;
  }
  const all = await getAllSeasonClubTvCodes();
  for (const code of unique) result.set(code, all.get(code) ?? new Map());
  return result;
}

// One player's profile, registrations, and stats-position metadata across all given seasons in three parallel queries.
export async function getPlayerCareerIdentities(
  seasonCodes: string[],
  personKey: string,
  codesPromise: Promise<Map<string, ClubTvCodes>>,
): Promise<Map<string, { player: PlayerListEntry; registrations: PlayerRegistration[]; statsPositionName: string | null }>> {
  const result = new Map<string, { player: PlayerListEntry; registrations: PlayerRegistration[]; statsPositionName: string | null }>();
  if (seasonCodes.length === 0) return result;

  const [peopleRows, regRows, imageRows, codesBySeason] = await Promise.all([
    catalogRead(() =>
      db.select({ seasonCode: people.seasonCode, ...playerFields })
        .from(people)
        .where(and(
          eq(people.competitionCode, COMPETITION_CODE),
          inArray(people.seasonCode, seasonCodes),
          eq(people.personKey, personKey),
          or(eq(people.isReferee, false), isNull(people.isReferee)),
        )),
    ),
    catalogRead(() =>
      db.select({ seasonCode: registrations.seasonCode, registration: registrationFields, team: teamFields })
        .from(registrations)
        .leftJoin(clubs, and(
          eq(clubs.competitionCode, registrations.competitionCode),
          eq(clubs.seasonCode, registrations.seasonCode),
          eq(clubs.clubCode, registrations.clubCode),
        ))
        .where(and(
          eq(registrations.competitionCode, COMPETITION_CODE),
          inArray(registrations.seasonCode, seasonCodes),
          eq(registrations.personKey, personKey),
          eq(registrations.roleCode, PLAYER_ROLE_CODE),
        ))
        .orderBy(asc(registrations.seasonCode), asc(registrations.sortOrder), asc(registrations.registrationKey)),
    ),
    catalogRead(() =>
      db.selectDistinct({
        seasonCode: seasonStatsTraditional.seasonCode,
        imageUrl: seasonStatsTraditional.playerImageUrl,
      })
        .from(seasonStatsTraditional)
        .where(and(
          eq(seasonStatsTraditional.competitionCode, COMPETITION_CODE),
          inArray(seasonStatsTraditional.seasonCode, seasonCodes),
          eq(seasonStatsTraditional.personKey, personKey),
          sql`${seasonStatsTraditional.playerImageUrl} is not null`,
        )),
    ),
    codesPromise,
  ]);

  const regsBySeason = new Map<string, typeof regRows>();
  for (const row of regRows) {
    const list = regsBySeason.get(row.seasonCode);
    if (list) list.push(row);
    else regsBySeason.set(row.seasonCode, [row]);
  }
  const imageBySeason = new Map<string, string>();
  for (const row of imageRows) {
    if (row.imageUrl && !imageBySeason.has(row.seasonCode)) imageBySeason.set(row.seasonCode, row.imageUrl);
  }
  const activeRank = (value: boolean | null) => (value === true ? 2 : value === false ? 1 : 0);

  for (const { seasonCode, ...person } of peopleRows) {
    const seasonRegs = regsBySeason.get(seasonCode);
    if (!seasonRegs || seasonRegs.length === 0) continue;
    const codes = codesBySeason.get(seasonCode) ?? new Map();
    const current = seasonRegs.find((row) => row.registration.active === true) ?? seasonRegs[0];
    // Matches getSeasonStats's `order by active desc nulls last, sort_order, registration_key`.
    const statsPrimary = [...seasonRegs].sort((a, b) => activeRank(b.registration.active) - activeRank(a.registration.active))[0];
    const player: PlayerListEntry = {
      ...person,
      imageUrl: imageBySeason.get(seasonCode) ?? null,
      clubCode: current.registration.clubCode ?? null,
      clubName: current.team?.name ?? null,
      crestUrl: current.team?.crestUrl ?? null,
      clubTvCode: tvCodeOf(codes, current.registration.clubCode ?? null),
      dorsal: current.registration.dorsal ?? null,
      positionName: current.registration.positionName ?? null,
    };
    const seasonRegistrations: PlayerRegistration[] = seasonRegs.map((row) => ({
      ...row.registration,
      team: row.team ? withTvCode(row.team, codes) : null,
    }));
    result.set(seasonCode, {
      player,
      registrations: seasonRegistrations,
      statsPositionName: statsPrimary?.registration.positionName ?? null,
    });
  }
  return result;
}

export async function getPlayerRegistrations(
  seasonCode: string,
  personKey: string,
): Promise<PlayerRegistration[]> {
  const rows = await catalogRead(() =>
    db.select({ registration: registrationFields, team: teamFields })
      .from(registrations)
      .leftJoin(clubs, and(
        eq(clubs.competitionCode, registrations.competitionCode),
        eq(clubs.seasonCode, registrations.seasonCode),
        eq(clubs.clubCode, registrations.clubCode),
      ))
      .where(and(
        eq(registrations.competitionCode, COMPETITION_CODE),
        eq(registrations.seasonCode, seasonCode),
        eq(registrations.personKey, personKey),
        eq(registrations.roleCode, PLAYER_ROLE_CODE),
      ))
      .orderBy(asc(registrations.sortOrder), asc(registrations.registrationKey)),
  );
  const codes = await getClubTvCodes(seasonCode);
  return rows.map((row) => ({ ...row.registration, team: row.team ? withTvCode(row.team, codes) : null }));
}
