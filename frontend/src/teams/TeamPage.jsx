import { lazy, Suspense } from "react";
import { useSectionPreload } from "../lib/useSectionPreload";
import { SkeletonShooting } from "../lib/Skeleton";
import "./teamProfile.css";
import { FixtureRound, FixtureTime } from "./FixtureMeta";
import { useProfileSection } from "../lib/useProfileTabs";
import { useQuery } from "@tanstack/react-query";
import { m } from "motion/react";
import { useCompactScore, useFixtureList } from "../live/useFixtureScores";
import FixtureScore from "../live/FixtureScore";
import { Link, useParams } from "react-router";
import {
  getAdvancedStandings,
  getPhases,
  getSeasonStandings,
  getTeam,
  getTeamGames,
  getTeamCoaches,
  getTeamRoster,
  getTeamStatsSummary,
} from "../lib/api";
import { teamCode } from "../games/gameUtils";
import AsyncState from "../lib/AsyncState";
import BackLink from "../lib/BackLink";
import EmptyText from "../lib/EmptyText";
import CompetitionContext from "../lib/CompetitionContext";
import { formatDateTime, formatPerGame, formatSeasonLabel } from "../lib/format";
import HomeAwayIcon from "../lib/HomeAwayIcon";
import { listContainer, listItem } from "../lib/motion";
import Panel from "../lib/Panel";
import PlayerPortrait from "../lib/PlayerPortrait";
import { displayName, readableName } from "../lib/playerName";
import { codeFromSegment, teamPath, useCanonicalPath, playerPath, gamePath } from "../lib/pagePaths";
import PanelHeader from "../lib/PanelHeader";
import { isEntityKey, retryProfileRead } from "../lib/profileReads";
import ShortLabel from "../lib/ShortLabel";
import { TabPanel, TabStrip } from "../lib/TabStrip";
import { useDocumentTitle } from "../lib/useDocumentTitle";
import { usePhaseParam } from "../lib/usePhaseParam";
import { useSeasonFormat } from "../lib/useSeasonFormat";
import { cityName } from "./cityName";
import { classifyTeamGames } from "./teamSchedule";
import TeamGamesSection from "./TeamGamesSection";
import TeamLeagueProfile from "./TeamLeagueProfile";
import TeamQuickCompare from "./TeamQuickCompare";
import ForfeitStatsNote from "../lib/ForfeitStatsNote";
import TeamStatisticsSection from "./TeamStatisticsSection";
import { fetchTeamRosterStats } from "./teamRosterStats";
import TeamPageSkeleton, { SnapshotSkeleton, TeamAdvancedSkeleton, TeamLeadersSkeleton, TeamOverviewSkeleton, TeamRosterSkeleton } from "./TeamPageSkeleton";
import { groupLabel, isGroupedTable } from "../standings/standingsGroups";
import { advancedScopeForPhase, ordinal } from "./teamLeague";
import ResultBadge from "../lib/ResultBadge";
import Crest from "../lib/Crest";
import { toNumber } from "../lib/number";

const loadSection = {
  advanced: () => import("./TeamAdvancedSection"),
  roster: () => import("./TeamRosterSection"),
  shooting: () => import("./TeamShootingSection"),
};
const TeamAdvancedSection = lazy(loadSection.advanced);
const TeamRosterSection = lazy(loadSection.roster);
const TeamShootingSection = lazy(loadSection.shooting);

const MotionLink = m.create(Link);

const ROSTER_LIMIT = 100;
const GAMES_LIMIT = 100;

function teamLabel(team) {
  return team?.abbreviatedName ?? team?.name ?? "TBD";
}

// The opponent's name: its TV code below sm, where there is little room, and the abbreviated name from sm.
function OpponentName({ team }) {
  return <ShortLabel short={teamCode(team)} full={teamLabel(team)} />;
}

function opponent(game, clubCode) {
  const home = game.localTeam?.clubCode === clubCode;
  return { team: home ? game.roadTeam : game.localTeam, home };
}

// A website the header can link to: only an http or https address, shown by its host without "www.".
function websiteHost(website) {
  try {
    const url = new URL(website);
    return url.protocol === "http:" || url.protocol === "https:" ? url.hostname.replace(/^www\./, "") : null;
  } catch {
    return null;
  }
}

// Where the club plays and how long it has been in the EuroLeague, in one muted line under the name. A fact the feed leaves
// empty is left out, and with none there is no line.
function ClubFacts({ club, countryCode }) {
  const host = club?.website ? websiteHost(club.website) : null;
  const history = club?.seasonsPlayed && club.firstSeasonCode
    ? club.seasonsPlayed === 1
      ? `1 EuroLeague season (${formatSeasonLabel(club.firstSeasonCode)})`
      : `${club.seasonsPlayed} EuroLeague seasons since ${formatSeasonLabel(club.firstSeasonCode)}`
    : null;
  const facts = [
    cityName(club?.city),
    countryCode ?? null,
    club?.arena ? readableName(club.arena) : null,
    host ? (
      <a href={club.website} target="_blank" rel="noopener noreferrer" className="link link-hover">
        {host}
      </a>
    ) : null,
    history,
  ].filter(Boolean);
  if (facts.length === 0) return null;
  return (
    <p className="muted mt-1 text-sm wrap-break-word">
      {facts.map((fact, index) => (
        <span key={index}>
          {index > 0 ? " · " : null}
          {fact}
        </span>
      ))}
    </p>
  );
}

function NextGameChip({ seasonCode, nextGame, clubCode }) {
  const { team, home } = opponent(nextGame, clubCode);
  return (
    <div className="next-chip ml-auto text-right max-sm:ml-0 max-sm:w-full max-sm:border-t max-sm:border-base-300 max-sm:pt-3 max-sm:text-center">
      <Link to={gamePath(seasonCode, nextGame)} className="block rounded-field">
        <span className="tag eyebrow block">Next game</span>
        <span className="val flex items-center justify-end gap-1.5 font-semibold max-sm:justify-center">
          <HomeAwayIcon home={home} className="h-4 w-4 text-base-content/60" />
          <span>
            {home ? "vs" : "@"} <OpponentName team={team} />
          </span>
        </span>
        <span className="sub muted block text-sm">{formatDateTime(nextGame.scheduledAt)}</span>
      </Link>
    </div>
  );
}

const LIST_LIMIT = 5;
// Wider screens show more of the schedule.
const WIDE_LIST_LIMIT = 8;
const WIDE_ONLY_CLASS = "max-xl:hidden";

function GameLinkRow({ seasonCode, game, clubCode, className = "", children, scores }) {
  const fixture = useCompactScore(game, seasonCode, scores, clubCode);
  const { team, home } = opponent(game, clubCode);
  return (
    <li className={className}>
      <Link {...fixture.link} className="profile-fixture flex items-center rounded-field text-sm transition-colors hover:bg-base-200">
        <FixtureRound game={game} />
        {game.played && game.scheduledAt && <span className="sr-only">{formatDateTime(game.scheduledAt)}</span>}
        <span className="fixture-opponent flex min-w-0 flex-1 items-center gap-1.5 font-semibold">
          <HomeAwayIcon home={home} className="h-4 w-4 shrink-0 text-base-content/60" />
          <span className="wrap-anywhere">{home ? "vs" : "@"} <OpponentName team={team} /></span>
        </span>
        {children || scores ? (
          <span className="contents">
            {scores ? (
              <FixtureScore fixture={fixture} club={clubCode}>
                <FixtureTime tip={fixture.tip} />
              </FixtureScore>
            ) : children}
          </span>
        ) : null}
      </Link>
    </li>
  );
}

function RecentFormList({ seasonCode, games, clubCode }) {
  const recent = games
    .filter((game) => game.played && game.status !== "cancelled")
    .slice()
    .reverse()
    .slice(0, WIDE_LIST_LIMIT);

  return (
    <Panel as="section" className="flex flex-col p-4">
      <PanelHeader compact title="Recent form" trailing={<span className="muted text-xs">All stages</span>} />
      {recent.length === 0 ? (
        <EmptyText>No played games yet.</EmptyText>
      ) : (
        <ul className="profile-list flex flex-1 flex-col divide-y divide-base-300">
          {recent.map((game, index) => {
            const { home } = opponent(game, clubCode);
            const hasScores = game.localScore != null && game.roadScore != null;
            const clubScore = home ? game.localScore : game.roadScore;
            const opponentScore = home ? game.roadScore : game.localScore;
            const won = hasScores && clubScore > opponentScore;
            return (
              <GameLinkRow
                key={game.gameCode}
                seasonCode={seasonCode}
                game={game}
                clubCode={clubCode}
                className={index >= LIST_LIMIT ? WIDE_ONLY_CLASS : ""}
              >
                {hasScores ? (
                  <>
                    <span className={`micro-label flex-none ${won ? "text-success" : "text-error"}`}>
                      {won ? "Win" : "Loss"}
                    </span>
                    <span className="fixture-result">
                      {clubScore}-{opponentScore}
                    </span>
                  </>
                ) : null}
              </GameLinkRow>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

// The games still to be played, season-wide and in date order; cancelled and never-played games are not among them.
function UpcomingGamesList({ seasonCode, schedule, clubCode }) {
  const upcoming = schedule.upcoming?.slice(0, WIDE_LIST_LIMIT) ?? [];
  const { observe, ...scores } = useFixtureList(seasonCode, upcoming, "team-upcoming");
  if (!schedule.upcoming) {
    if (!schedule.failed) return null;
    return (
      <Panel as="section" className="flex flex-col p-4">
        <PanelHeader compact title="Upcoming games" />
        <AsyncState status="error" message="Could not load the upcoming games." onRetry={schedule.retry} />
      </Panel>
    );
  }
  if (upcoming.length === 0) return null;

  return (
    <Panel as="section" className="flex flex-col p-4">
      <PanelHeader compact title="Upcoming games" trailing={<span className="muted text-xs">All stages</span>} />
      <ul ref={observe} className="profile-list flex flex-1 flex-col divide-y divide-base-300">
        {upcoming.map((game, index) => (
          <GameLinkRow
            key={game.gameCode}
            seasonCode={seasonCode}
            game={game}
            clubCode={clubCode}
            className={index >= LIST_LIMIT ? WIDE_ONLY_CLASS : ""}
            scores={scores}
          />
        ))}
      </ul>
    </Panel>
  );
}

function StageForm({ games, clubCode, openGames }) {
  const results = games.map((game) => gameResult(game, clubCode)).filter(Boolean).reverse();
  if (!results.length) return null;
  const last = results[0];
  const end = results.findIndex((result) => result !== last);
  const form = results.slice(0, 5).reverse();

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 max-md:w-full md:flex-col md:items-end">
      <div className="flex items-center gap-2">
        <span className="muted text-sm">Last {form.length}</span>
        <ResultBadge won={last === "win"} count={end < 0 ? results.length : end}> streak</ResultBadge>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="form-track" role="img" aria-label={`Last results, oldest first: ${form.join(", ")}`}>
          {form.map((result, index) => <ResultBadge key={index} won={result === "win"} className="w-6" />)}
        </span>
        <button type="button" className="panel-link min-h-11 sm:hidden" onClick={openGames}>Games <span aria-hidden="true">→</span></button>
      </div>
    </div>
  );
}

function SnapshotFact({ label, value, className = "" }) {
  return (
    <div className="min-w-0">
      <span className="muted block text-sm font-semibold">{label}</span>
      <span className={`stat-value text-2xl lg:text-3xl ${className}`}>{value}</span>
    </div>
  );
}

// A knockout stage can have published results without a standings table.
// Walkovers count for the record. Never use awarded scores for scoring averages.
function recordFromGames(games, clubCode) {
  const played = games.filter((game) => game.played && game.status !== "cancelled");
  if (!played.length) return null;
  let gamesWon = 0;
  for (const game of played) {
    const home = game.localTeam?.clubCode;
    const away = game.roadTeam?.clubCode;
    if (!home || !away || home === away || (home !== clubCode && away !== clubCode)) return null;
    if (!Number.isFinite(game.localScore) || !Number.isFinite(game.roadScore) || game.localScore === game.roadScore) return null;
    if (gameResult(game, clubCode) === "win") gamesWon++;
  }
  return { gamesPlayed: played.length, gamesWon, gamesLost: played.length - gamesWon };
}

function TeamSnapshot({ standingsQuery, teamStatsQuery, clubCode, phaseGames, phaseUpcoming, stageName }) {
  if (standingsQuery.isPending) return <AsyncState status="loading" label="Loading the record" skeleton={<SnapshotSkeleton />} />;
  if (standingsQuery.isError) {
    return <AsyncState status="error" message="Could not load the record." onRetry={() => standingsQuery.refetch()} />;
  }
  const entry = standingsQuery.data.standings.find((row) => row.clubCode === clubCode);
  const basic = entry?.basic?.gamesPlayed ? entry.basic : recordFromGames(phaseGames, clubCode);
  // Grouped tables repeat positions, so the club's place is stated within its own group.
  const grouped = isGroupedTable(standingsQuery.data.standings);
  if (!basic || !basic.gamesPlayed) {
    return <EmptyText>{phaseGames.some((game) => game.played)
      ? `Record unavailable for the ${stageName}.`
      : `No record yet for the ${stageName}.`}</EmptyText>;
  }

  // Only games still to be played count; while that is unknown the figure is too, not zero.
  const gamesRemaining = phaseUpcoming ? phaseUpcoming.length : "-";

  // Points per game from the team totals, which count overtime like the Statistics tab; the standings' points are
  // regulation time only.
  const totals = teamStatsQuery.data;
  const totalsGames = Number(totals?.gamesPlayed);
  const pointsFor = totalsGames && totals.own?.points != null ? Number(totals.own.points) / totalsGames : null;
  const pointsAgainst = totalsGames && totals.opponent?.points != null ? Number(totals.opponent.points) / totalsGames : null;
  const diff = pointsFor != null && pointsAgainst != null ? pointsFor - pointsAgainst : null;
  const diffText = diff == null ? null : `${diff > 0 ? "+" : ""}${formatPerGame(diff)}`;

  return (
    <section aria-label="Phase snapshot">
      <div className="profile-facts">
        {basic.position != null && (
          <SnapshotFact
            label={grouped ? "Group" : "Standing"}
            value={grouped ? `${ordinal(basic.position)} in ${groupLabel(entry.groupName)}` : ordinal(basic.position)}
          />
        )}
        <SnapshotFact label="Record" value={`${basic.gamesWon ?? "-"}-${basic.gamesLost ?? "-"}`} />
        {basic.homeRecord != null && <SnapshotFact label="Home" value={basic.homeRecord} />}
        {basic.awayRecord != null && <SnapshotFact label="Away" value={basic.awayRecord} />}
        {teamStatsQuery.isPending ? (
          <div className="col-span-full"><AsyncState status="loading" label="Loading points per game" inline /></div>
        ) : teamStatsQuery.isError ? (
          <div className="col-span-full"><AsyncState status="error" compact message="Could not load scoring averages." onRetry={() => teamStatsQuery.refetch()} /></div>
        ) : pointsFor == null && pointsAgainst == null ? (
          <div className="col-span-full"><EmptyText>Scoring averages unavailable.</EmptyText></div>
        ) : (
          <>
            <SnapshotFact label="Scored" value={formatPerGame(pointsFor)} />
            <SnapshotFact label="Allowed" value={formatPerGame(pointsAgainst)} />
            {diff != null && <SnapshotFact label="Margin" value={diffText} className={diff > 0 ? "text-success" : diff < 0 ? "text-error" : ""} />}
          </>
        )}
        {basic.winPercentage != null && <SnapshotFact label="Win %" value={`${basic.winPercentage}%`} />}
      </div>
      <div className="muted mt-3 flex flex-wrap items-center gap-x-4 text-sm">
        <span><span>Played</span> <span>{basic.gamesPlayed}</span></span>
        <span><span>Remaining</span> <span>{gamesRemaining}</span></span>
        <span className="sm:ml-auto">Scoring per game</span>
      </div>
    </section>
  );
}

const LEADER_CATEGORIES = [
  { key: "pointsScored", short: "PTS", label: "Points" },
  { key: "totalRebounds", short: "REB", label: "Rebounds" },
  { key: "assists", short: "AST", label: "Assists" },
  { key: "pir", short: "PIR", label: "Performance index rating" },
];

function TeamLeaders({ seasonCode, rosterStatsQuery, stageName, openRoster }) {
  if (rosterStatsQuery.isPending) return <AsyncState status="loading" label="Loading team leaders" skeleton={<TeamLeadersSkeleton />} />;
  if (rosterStatsQuery.isError) {
    return <AsyncState status="error" message="Could not load team leaders." onRetry={() => rosterStatsQuery.refetch()} />;
  }

  // Compute highs before grouping so shared first places survive and missing values never win.
  const players = [...rosterStatsQuery.data.values()]
    .filter((player) => player.qualified !== false)
    .map((player) => ({
      player,
      values: LEADER_CATEGORIES.map(({ key }) => toNumber(player.traditional?.[key])),
    }));
  const highs = LEADER_CATEGORIES.map((_, i) => Math.max(...players.map(({ values }) => values[i] ?? -Infinity)));
  const leaders = players
    .map(({ player, values }) => ({ player, values, wins: values.filter((value, i) => value === highs[i]).length }))
    .filter(({ wins }) => wins > 0)
    .sort((a, b) => b.wins - a.wins);

  return (
    <Panel as="section" className="flex min-w-0 flex-col p-4">
      <PanelHeader compact title="Team leaders" trailing={
        <button type="button" className="panel-link min-h-8 text-primary" onClick={openRoster}>Roster <span aria-hidden="true">→</span></button>
      } />
      {!leaders.length ? (
        <EmptyText>{`No qualified leaders yet for the ${stageName}.`}</EmptyText>
      ) : (
        <>
          <m.div role="group" aria-label="Team leaders" className="flex flex-1 flex-col divide-y divide-base-300"
            variants={listContainer} initial="hidden" animate="show">
            {leaders.map(({ player, values }) => {
              const games = toNumber(player.traditional.gamesPlayed);
              return (
                <MotionLink
                  key={player.personKey}
                  to={playerPath(seasonCode, player.personKey, player.playerName)}
                  variants={listItem}
                  className="profile-leader group flex-1 rounded-field transition-colors hover:bg-base-200"
                >
                  <div className="flex items-center gap-3">
                    <PlayerPortrait imageUrl={player.playerImageUrl} className="size-14 rounded-full lg:size-18" sizes="72px" />
                    <div className="min-w-0 wrap-anywhere">
                      <strong className="block text-lg leading-tight">{displayName(player.playerName ?? player.personKey)}</strong>
                      <span className="muted text-sm">
                        {[player.positionName, games != null && `${games} ${games === 1 ? "game" : "games"}`].filter(Boolean).join(" · ")}
                      </span>
                    </div>
                    <span aria-hidden="true" className="muted ml-auto text-xl group-hover:text-primary">›</span>
                  </div>
                  <div className="grid grid-cols-4 text-center">
                    {LEADER_CATEGORIES.map(({ key, short, label }, i) => (
                      <span key={key} className={values[i] === highs[i] ? "text-primary" : ""}>
                        <span className="muted block text-xs font-bold" title={label}>{short}</span>
                        <span className="stat-value block text-2xl lg:text-3xl">{values[i] == null ? "—" : formatPerGame(values[i])}</span>
                        {values[i] === highs[i] && <span className="block text-xs font-bold">1st<span className="sr-only"> on team</span></span>}
                      </span>
                    ))}
                  </div>
                </MotionLink>
              );
            })}
          </m.div>
          <p className="muted border-t border-base-300 pt-3 text-sm">Per game · Qualified players · {stageName}</p>
        </>
      )}
    </Panel>
  );
}

function FeaturedGame({ game, clubCode, seasonCode, next = false }) {
  const { observe, ...list } = useFixtureList(seasonCode, next ? [game] : [], "team-chip");
  const fixture = useCompactScore(game, seasonCode, next ? list : null, clubCode);
  const { team, home } = opponent(game, clubCode);
  const result = gameResult(game, clubCode);
  return (
    <div ref={observe} className={next ? "next-chip" : undefined}>
      <Link {...fixture.link} className="profile-highlight flex h-full items-center gap-3 rounded-box border border-base-300 bg-base-100 p-3 transition-colors hover:border-primary sm:p-4">
        <div className="min-w-0 flex-1">
          <div className="muted mb-1 text-sm font-semibold">
            {next ? (fixture.status ? "Game" : "Next game") : "Last result"} · <FixtureRound game={game} />
          </div>
          <div className="flex items-center gap-2 font-bold sm:text-lg">
            <Crest url={team?.crestUrl} className="size-8 flex-none sm:size-10" animate={false} />
            <span className="wrap-anywhere">{home ? "vs" : "@"} {teamLabel(team)}</span>
          </div>
        </div>
        {next ? (
          <FixtureScore fixture={fixture} club={clubCode}>
            <FixtureTime tip={fixture.tip} />
          </FixtureScore>
        ) : (
          <div className="text-right">
            {game.scheduledAt && <time className="muted text-sm" dateTime={game.scheduledAt}>{new Date(game.scheduledAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })}</time>}
            {result && (
              <div className="flex items-center justify-end gap-2">
                <ResultBadge won={result === "win"} />
                <strong className="stat-value whitespace-nowrap text-2xl sm:text-3xl">
                  {home ? game.localScore : game.roadScore}–{home ? game.roadScore : game.localScore}
                </strong>
              </div>
            )}
          </div>
        )}
        <span className="muted hidden text-xl sm:block" aria-hidden="true">›</span>
      </Link>
    </div>
  );
}

function OverviewSection({ setSection, phaseGames, seasonCode, clubCode, team, phaseCode, stageName, standingsQuery, teamStatsQuery, rosterStatsQuery, games, schedule }) {
  const nextGame = schedule.upcoming?.[0] ?? null;
  const nextOpponent = nextGame ? opponent(nextGame, clubCode).team : null;
  const phaseUpcoming = schedule.upcoming?.filter((game) => game.phaseCode === phaseCode);

  // One league-wide fetch feeds both the league profile and the quick comparison.
  const scope = advancedScopeForPhase(phaseCode);
  const rankingScope = scope === "PS" ? "Postseason" : stageName;
  const advancedQuery = useQuery({
    queryKey: ["advanced-standings-team-overview", seasonCode, scope],
    queryFn: () => getAdvancedStandings(seasonCode, { scope }),
    enabled: scope !== null,
  });

  const lastGame = games.findLast((game) => game.played && game.status !== "cancelled");
  return (
    <div className="flex flex-col gap-4">
      <TeamSnapshot standingsQuery={standingsQuery} teamStatsQuery={teamStatsQuery} clubCode={clubCode} phaseGames={phaseGames} phaseUpcoming={phaseUpcoming} stageName={stageName} />
      <ForfeitStatsNote seasonCode={seasonCode} phaseCode={phaseCode} clubCodes={[clubCode]} />
      {(lastGame || nextGame) && (
        <div className="profile-panels grid gap-3 md:grid-cols-2 lg:gap-4">
          {lastGame && <FeaturedGame game={lastGame} seasonCode={seasonCode} clubCode={clubCode} />}
          {nextGame && <FeaturedGame next game={nextGame} seasonCode={seasonCode} clubCode={clubCode} />}
        </div>
      )}
      <div className="profile-panels grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(22rem,1fr)]">
        <TeamLeaders seasonCode={seasonCode} rosterStatsQuery={rosterStatsQuery} stageName={stageName} openRoster={() => setSection("roster")} />
        {scope && (
          <TeamQuickCompare
            seasonCode={seasonCode}
            clubCode={clubCode}
            team={team}
            nextOpponent={nextOpponent}
            nextOpponentPending={!schedule.upcoming && !schedule.failed}
            standingsQuery={standingsQuery}
            advancedQuery={advancedQuery}
            stageName={rankingScope}
          />
        )}
      </div>
      <div className="profile-panels grid gap-4 md:grid-cols-2">
        <RecentFormList seasonCode={seasonCode} games={games} clubCode={clubCode} />
        <UpcomingGamesList seasonCode={seasonCode} schedule={schedule} clubCode={clubCode} />
      </div>
      {scope && <TeamLeagueProfile advancedQuery={advancedQuery} clubCode={clubCode} team={team} stageName={rankingScope} />}
    </div>
  );
}

function gameResult(game, clubCode) {
  if (!game.played || game.localScore == null || game.roadScore == null) return null;
  const { home } = opponent(game, clubCode);
  return (home ? game.localScore > game.roadScore : game.roadScore > game.localScore) ? "win" : "loss";
}

// Why the club has no games in the chosen stage. Every club plays the season's first stage; a later one is reached only by
// qualifying, so the sentence says whether the club went past it, missed it in a finished season, or may still reach it.
function absentFromStageText({ clubName, phases, phaseCode, games, seasonCode, status }) {
  const order = phases.map((phase) => phase.code);
  const stage = phases.find((phase) => phase.code === phaseCode)?.name ?? phaseCode;
  const season = formatSeasonLabel(seasonCode);
  if (order.indexOf(phaseCode) === 0) return `${clubName} has no ${stage} games yet.`;
  const laterStage = games.some((game) => order.indexOf(game.phaseCode) > order.indexOf(phaseCode));
  if (laterStage) return `${clubName} didn't play in the ${stage} in ${season}.`;
  if (status === "completed") return `${clubName} didn't qualify for the ${stage} in ${season}.`;
  return `${clubName} hasn't played in the ${stage} yet. Only the clubs that qualify play in it.`;
}

function TeamSectionLoading({ section }) {
  if (section === "shooting") return <AsyncState status="loading" label="Loading shot chart" skeleton={<SkeletonShooting />} />;
  if (section === "roster") return <AsyncState status="loading" label="Loading roster" skeleton={<TeamRosterSkeleton />} />;
  return <AsyncState status="loading" label="Loading advanced statistics" skeleton={<TeamAdvancedSkeleton />} />;
}

// The tabs without a stage choice: the roster is the season's squad, and the advanced tab has its own scopes.
const SEASON_WIDE_SECTIONS = ["roster", "advanced"];

const SECTIONS = [
  { key: "overview", label: "Overview" },
  { key: "statistics", label: "Statistics" },
  { key: "roster", label: "Roster" },
  { key: "shooting", label: "Shooting" },
  { key: "advanced", label: "Advanced" },
  { key: "games", label: "Games" },
];

export default function TeamPage() {
  const { seasonCode, clubCode: teamSegment } = useParams();
  const clubCode = codeFromSegment(teamSegment);
  const [section, setSection] = useProfileSection(SECTIONS);
  useSectionPreload(loadSection[section]);

  const teamQuery = useQuery({
    queryKey: ["team", seasonCode, clubCode],
    queryFn: () => getTeam(seasonCode, clubCode),
    retry: false,
  });
  const team = teamQuery.data?.team;
  useCanonicalPath(team?.clubCode === clubCode ? teamPath(seasonCode, team) : null);
  useDocumentTitle(team ? (team.name ?? team.abbreviatedName ?? team.clubCode) : "Teams");

  // Phases and games need only the address, so they start with the team. A failed team stops them, and its retry starts them again.
  const readable = isEntityKey(clubCode) && !teamQuery.isError;
  const phasesQuery = useQuery({
    queryKey: ["phases", seasonCode],
    queryFn: () => getPhases(seasonCode),
    retry: false,
    enabled: readable,
  });
  // Phases that arrive before the team wait for it, so an unknown team's address is never corrected.
  const phases = (teamQuery.isSuccess && phasesQuery.data?.phases) || [];
  const [phaseCode, setPhaseCode] = usePhaseParam(phases);

  const standingsQuery = useQuery({
    queryKey: ["standings", seasonCode, phaseCode],
    queryFn: () => getSeasonStandings(seasonCode, phaseCode),
    enabled: teamQuery.isSuccess && Boolean(phaseCode),
  });

  const rosterQuery = useQuery({
    queryKey: ["team-roster", seasonCode, clubCode],
    queryFn: () => getTeamRoster(seasonCode, clubCode, { limit: ROSTER_LIMIT }),
    enabled: teamQuery.isSuccess && section === "roster",
  });

  const coachesQuery = useQuery({
    queryKey: ["team-coaches", seasonCode, clubCode],
    queryFn: () => getTeamCoaches(seasonCode, clubCode),
    enabled: teamQuery.isSuccess && section === "roster",
  });

  // The Roster tab's numbers are the whole season's; the Overview's team leaders are the chosen stage's.
  const rosterStatsPhase = section === "roster" ? "all" : phaseCode;
  const rosterStatsQuery = useQuery({
    queryKey: ["team-roster-stats", seasonCode, rosterStatsPhase, clubCode],
    queryFn: () => fetchTeamRosterStats(seasonCode, rosterStatsPhase, clubCode),
    enabled: teamQuery.isSuccess && (section === "roster" || (section === "overview" && Boolean(phaseCode))),
  });

  const gamesQuery = useQuery({
    queryKey: ["team-games", seasonCode, clubCode],
    queryFn: () => getTeamGames(seasonCode, clubCode, { limit: GAMES_LIMIT, order: "asc" }),
    retry: retryProfileRead,
    enabled: readable,
  });

  const teamStatsSummaryQuery = useQuery({
    queryKey: ["team-stats-summary", seasonCode, clubCode, phaseCode],
    queryFn: () => getTeamStatsSummary(seasonCode, clubCode, phaseCode),
    retry: false,
    enabled: teamQuery.isSuccess && Boolean(phaseCode) && (section === "statistics" || section === "overview" || section === "shooting"),
  });

  const formatQuery = useSeasonFormat(seasonCode);

  if (teamQuery.isLoading) return <AsyncState status="loading" label="Loading the team" skeleton={<TeamPageSkeleton />} />;

  if (teamQuery.isError) {
    const notFound = teamQuery.error?.response?.status === 404;
    return (
      <div>
        <BackLink to={`/${seasonCode}/teams`} label="Teams" />
        {notFound ? (
          <EmptyText>Team not found.</EmptyText>
        ) : (
          <AsyncState status="error" message="Could not load this team." onRetry={() => teamQuery.refetch()} />
        )}
      </div>
    );
  }

  const games = gamesQuery.data?.games ?? [];
  // Every next-game view and the Games tab's archive read one sorting of the history. A cancelled season owes no games, so
  // what is still to come waits for the season's status; if that request fails, the views offer to ask for it again.
  const seasonCancelled = formatQuery.data ? formatQuery.data.status === "cancelled" : null;
  const schedule = {
    ...classifyTeamGames(gamesQuery.data?.games, seasonCancelled),
    failed: formatQuery.isError,
    retry: () => formatQuery.refetch(),
  };
  const clubName = team.abbreviatedName ?? team.name ?? team.clubCode;
  const fullName = team.name ?? team.abbreviatedName ?? team.clubCode;
  const phaseGames = games.filter((game) => game.phaseCode === phaseCode && game.status !== "cancelled");
  const crestSize = "size-14 flex-none sm:size-18";
  const stageName = phases.find((phase) => phase.code === phaseCode)?.name ?? phaseCode;
  // A stage the club has no games in: every stage-driven tab says so in one sentence instead of showing empty panels.
  const absentText =
    gamesQuery.isSuccess && phaseCode && games.length > 0 && !games.some((game) => game.phaseCode === phaseCode)
      ? absentFromStageText({ clubName, phases, phaseCode, games, seasonCode, status: formatQuery.data?.status })
      : null;

  return (
    <div className="team-profile">
      <BackLink to={`/${seasonCode}/teams`} label="Teams" />
      <section className="profile-heading mb-4 flex flex-wrap items-center gap-x-4 gap-y-2">
        <Crest
          url={team.crestUrl}
          header
          eager
          className={crestSize}
          fallback={<span aria-hidden="true" className={`${crestSize} grid place-items-center rounded-full bg-base-300 font-bold`}>{team.tvCode || clubCode}</span>}
        />
        <div className="min-w-0 flex-1">
          <div className="muted text-sm font-semibold">
            {formatSeasonLabel(seasonCode)}
            {!SEASON_WIDE_SECTIONS.includes(section) && stageName && ` · ${stageName}`}
            {section === "overview" && phaseCode === "RS" && standingsQuery.data?.round != null && ` · Round ${standingsQuery.data.round}`}
          </div>
          <h1 className="page-title wrap-anywhere lg:text-5xl">{fullName}</h1>
          {team.abbreviatedName && team.abbreviatedName !== fullName && <p className="muted">{team.abbreviatedName}</p>}
          <ClubFacts club={teamQuery.data?.club} countryCode={team.countryCode} />
        </div>
        {section === "overview" ? (
          <StageForm games={phaseGames} clubCode={clubCode} openGames={() => setSection("games")} />
        ) : section !== "games" && schedule.upcoming?.[0] && (
          <NextGameChip seasonCode={seasonCode} nextGame={schedule.upcoming[0]} clubCode={clubCode} />
        )}
      </section>
      <CompetitionContext seasonCode={seasonCode} phaseCode={phaseCode} roundNumber={standingsQuery.data?.round} clubCode={clubCode} />

      {/* From lg the stage choice sits at the end of the section tabs' row instead of on a row of its own. */}
      <div className="lg:mb-5 lg:flex lg:flex-wrap lg:items-end lg:justify-between lg:gap-x-8 lg:gap-y-2">
        <TabStrip
          ariaLabel="Section"
          level={1}
          scrolling
          panelId="team-panel"
          activeKey={section}
          onChange={setSection}
          className={`w-fit ${SEASON_WIDE_SECTIONS.includes(section) ? "mb-6" : "mb-4"} lg:mb-0`}
          tabs={SECTIONS}
        />
        {SEASON_WIDE_SECTIONS.includes(section) || phases.length < 2 ? null : (
          <TabStrip
            ariaLabel="Phase"
            level={2}
            scrolling
            panelId="team-panel"
            activeKey={phaseCode}
            onChange={setPhaseCode}
            className="mb-6 w-fit lg:mb-0"
            tabs={phases.map((phase) => ({ key: phase.code, label: phase.name ?? phase.code }))}
          />
        )}
      </div>

      <TabPanel id="team-panel" focusKey={`${phaseCode}-${section}`} scroll={false}>
        <Suspense key={section} fallback={<TeamSectionLoading section={section} />}>
          {!phaseCode && !SEASON_WIDE_SECTIONS.includes(section) ? (
            phasesQuery.isPending ? (
              <AsyncState status="loading" label="Loading competition stages" compact />
            ) : (
              <AsyncState status="error" message="Could not load competition stages." onRetry={() => phasesQuery.refetch()} />
            )
          ) : absentText && !SEASON_WIDE_SECTIONS.includes(section) ? (
            <EmptyText>{absentText}</EmptyText>
          ) : section === "overview" ? (
            gamesQuery.isPending ? (
              <AsyncState status="loading" label="Loading this team's games" skeleton={<TeamOverviewSkeleton />} />
            ) : gamesQuery.isError ? (
              <AsyncState status="error" message="Could not load this team's games." onRetry={() => gamesQuery.refetch()} />
            ) : (
              <OverviewSection
                setSection={setSection}
                phaseGames={phaseGames}
                seasonCode={seasonCode}
                clubCode={clubCode}
                team={team}
                phaseCode={phaseCode}
                stageName={stageName}
                standingsQuery={standingsQuery}
                teamStatsQuery={teamStatsSummaryQuery}
                rosterStatsQuery={rosterStatsQuery}
                games={games}
                schedule={schedule}
              />
            )
          ) : section === "statistics" ? (
            <TeamStatisticsSection
              seasonCode={seasonCode}
              phaseCode={phaseCode}
              stageName={stageName}
              clubCode={clubCode}
              team={team}
              teamStatsSummaryQuery={teamStatsSummaryQuery}
            />
          ) : section === "shooting" && gamesQuery.isPending ? (
            <AsyncState status="loading" label="Loading this team's games" compact />
          ) : section === "shooting" && gamesQuery.isError ? (
            <AsyncState status="error" message="Could not load this team's games." onRetry={() => gamesQuery.refetch()} />
          ) : section === "shooting" ? (
            <TeamShootingSection
              key={`${seasonCode}-${clubCode}-${phaseCode}`}
              seasonCode={seasonCode}
              phaseCode={phaseCode}
              stageName={stageName}
              team={team}
              games={games}
              teamStatsSummaryQuery={teamStatsSummaryQuery}
            />
          ) : section === "advanced" ? (
            <TeamAdvancedSection
              key={`${seasonCode}-${clubCode}`}
              seasonCode={seasonCode}
              clubCode={clubCode}
            />
          ) : section === "roster" ? (
            <TeamRosterSection
              rosterQuery={rosterQuery}
              rosterStatsQuery={rosterStatsQuery}
              coachesQuery={coachesQuery}
              seasonCode={seasonCode}
              clubCode={clubCode}
            />
          ) : (
            <TeamGamesSection
              key={`${seasonCode}-${clubCode}-${phaseCode}`}
              gamesQuery={gamesQuery}
              schedule={schedule}
              seasonCode={seasonCode}
              team={team}
              phaseCode={phaseCode}
              stageName={stageName}
            />
          )}
        </Suspense>
      </TabPanel>
    </div>
  );
}
