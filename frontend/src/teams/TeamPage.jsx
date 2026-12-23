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
import { barFill, cardHover, listContainer, listItem } from "../lib/motion";
import Panel from "../lib/Panel";
import PageHeader from "../lib/PageHeader";
import { displayName, readableName } from "../lib/playerName";
import { codeFromSegment, teamPath, useCanonicalPath, playerPath } from "../lib/pagePaths";
import PanelHeader from "../lib/PanelHeader";
import RevealImage from "../lib/RevealImage";
import ShortLabel from "../lib/ShortLabel";
import { TabPanel, TabStrip } from "../lib/TabStrip";
import { useDocumentTitle } from "../lib/useDocumentTitle";
import { useMediaQuery } from "../lib/useMediaQuery";
import { usePhaseParam } from "../lib/usePhaseParam";
import { useSeasonFormat } from "../lib/useSeasonFormat";
import { cityName } from "./cityName";
import { classifyTeamGames } from "./teamSchedule";
import TeamAdvancedSection from "./TeamAdvancedSection";
import TeamGamesSection from "./TeamGamesSection";
import TeamLeagueProfile from "./TeamLeagueProfile";
import TeamQuickCompare from "./TeamQuickCompare";
import TeamRosterSection from "./TeamRosterSection";
import TeamShootingSection from "./TeamShootingSection";
import ForfeitStatsNote from "../lib/ForfeitStatsNote";
import TeamStatisticsSection from "./TeamStatisticsSection";
import { fetchTeamRosterStats } from "./teamRosterStats";
import TeamPageSkeleton, { SnapshotSkeleton, TeamLeadersSkeleton, TeamOverviewSkeleton } from "./TeamPageSkeleton";
import { groupLabel, isGroupedTable } from "../standings/standingsGroups";
import { advancedScopeForPhase, ordinal } from "./teamLeague";
import { PORTRAIT_WIDTH, sizedImageUrl } from "../lib/imageSize";
import ResultBadge from "../lib/ResultBadge";
import Crest from "../lib/Crest";
import { toNumber } from "../lib/number";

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

function NextGameChip({ seasonCode, nextGame, clubCode, active }) {
  const { observe, ...list } = useFixtureList(seasonCode, active ? [nextGame] : [], "team-chip");
  const fixture = useCompactScore(nextGame, seasonCode, active ? list : null, clubCode);
  const Control = fixture.eligible || fixture.official ? Link : "div";
  const { team, home } = opponent(nextGame, clubCode);
  return (
    <div ref={observe} className="next-chip ml-auto text-right max-sm:ml-0 max-sm:w-full max-sm:border-t max-sm:border-base-300 max-sm:pt-3 max-sm:text-center">
      <Control {...(Control === Link ? fixture.link : {})} className="block rounded-field">
        <span className="tag eyebrow block">{fixture.status ? "Game" : "Next game"}</span>
        <span className="val flex items-center justify-end gap-1.5 font-semibold max-sm:justify-center">
          <HomeAwayIcon home={home} className="h-4 w-4 text-base-content/60" />
          <span>
            {home ? "vs" : "@"} <OpponentName team={team} />
          </span>
        </span>
        <FixtureScore fixture={fixture} club={clubCode}>
          <span className="sub muted block text-sm">{formatDateTime(fixture.tip)}</span>
        </FixtureScore>
      </Control>
    </div>
  );
}

const FORM_LIST_LIMIT = 5;
const UPCOMING_LIMIT = 5;
// From xl form, fixtures and the comparison share one row, so the two lists show a few more games to match its height.
const WIDE_LIST_LIMIT = 8;
const WIDE_ONLY_CLASS = "max-xl:hidden";

function gameRoundLabel(game) {
  return game.roundName ?? (game.roundNumber ? `Round ${game.roundNumber}` : game.phaseName);
}

// One compact line that opens the game: round, opponent, then whatever ends the line (a result or a tip-off time). Below sm the
// opponent has the first line with the round under it, and the result or date takes the right-hand end of both.
function GameLinkRow({ seasonCode, game, clubCode, className = "", children, scores }) {
  const fixture = useCompactScore(game, seasonCode, scores, clubCode);
  const { team, home } = opponent(game, clubCode);
  return (
    // Rows grow a little to fill a stretched panel, never past 3.5rem.
    <li className={`flex flex-1 lg:max-h-14 ${className}`}>
      <Link
        {...fixture.link}
        className="flex w-full items-center gap-3 rounded-field border border-base-300 bg-base-200 px-3 py-2 text-sm transition-colors lg:py-1.5 hover:border-primary max-sm:grid max-sm:grid-cols-[minmax(0,1fr)_auto] max-sm:gap-y-0.5"
      >
        <span className="micro-label w-16 flex-none truncate max-sm:col-start-1 max-sm:row-start-2 max-sm:w-auto">
          {gameRoundLabel(game)}
        </span>
        <span className="flex min-w-0 flex-1 items-center gap-1.5 font-semibold max-sm:col-start-1 max-sm:row-start-1">
          <HomeAwayIcon home={home} className="h-4 w-4 text-base-content/60" />
          <span className="truncate">
            {home ? "vs" : "@"} <OpponentName team={team} />
          </span>
        </span>
        {children || scores ? (
          <span className="contents max-sm:col-start-2 max-sm:row-span-2 max-sm:row-start-1 max-sm:flex max-sm:items-center max-sm:gap-3">
            {scores ? (
              <FixtureScore fixture={fixture} club={clubCode}>
                <span className="muted flex-none text-xs tabular-nums sm:text-sm">{formatDateTime(fixture.tip)}</span>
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
    .filter((game) => game.played)
    .slice()
    .reverse()
    .slice(0, WIDE_LIST_LIMIT);

  return (
    <Panel as="section" className="flex flex-col p-4">
      <PanelHeader compact kicker="FORM" title="Recent form" />
      {recent.length === 0 ? (
        <EmptyText>No played games yet.</EmptyText>
      ) : (
        <ul className="flex flex-1 flex-col gap-2">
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
                className={index >= FORM_LIST_LIMIT ? WIDE_ONLY_CLASS : ""}
              >
                {hasScores ? (
                  <>
                    <span className={`micro-label w-8 flex-none ${won ? "text-success" : "text-error"}`}>
                      {won ? "Win" : "Loss"}
                    </span>
                    <span className="w-14 flex-none text-right font-semibold tabular-nums">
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
        <PanelHeader compact kicker="FIXTURES" title="Upcoming games" />
        <AsyncState status="error" message="Could not load the upcoming games." onRetry={schedule.retry} />
      </Panel>
    );
  }
  if (upcoming.length === 0) return null;

  return (
    <Panel as="section" className="flex flex-col p-4">
      <PanelHeader compact kicker="FIXTURES" title="Upcoming games" />
      <ul ref={observe} className="flex flex-1 flex-col gap-2">
        {upcoming.map((game, index) => (
          <GameLinkRow
            key={game.gameCode}
            seasonCode={seasonCode}
            game={game}
            clubCode={clubCode}
            className={index >= UPCOMING_LIMIT ? WIDE_ONLY_CLASS : ""}
            scores={scores}
          />
        ))}
      </ul>
    </Panel>
  );
}

function currentStreak(phaseGames, clubCode) {
  const played = phaseGames
    .filter((game) => game.played && game.localScore != null && game.roadScore != null)
    .slice()
    .sort((a, b) => new Date(b.scheduledAt) - new Date(a.scheduledAt));
  if (played.length === 0) return null;

  const wonGame = (game) => {
    const { home } = opponent(game, clubCode);
    return home ? game.localScore > game.roadScore : game.roadScore > game.localScore;
  };

  const first = wonGame(played[0]);
  let count = 0;
  for (const game of played) {
    if (wonGame(game) !== first) break;
    count += 1;
  }
  return { won: first, count };
}

const FORM_PILL_COUNT = 5;

// A horizontal bar filled to `share` (0-1) from the left, drawn with the shared bar-fill motion.
function ShareBar({ share, fillClass, trackClass }) {
  return (
    <div aria-hidden="true" className={`h-2.5 w-full overflow-hidden rounded-full ${trackClass}`}>
      <m.div
        className={`h-full origin-left rounded-full ${fillClass}`}
        style={{ width: `${Math.min(100, Math.max(0, share * 100))}%` }}
        {...barFill}
      />
    </div>
  );
}

function SnapshotFact({ label, value, className = "" }) {
  return (
    <div className={`flex flex-col ${className}`}>
      <span className="micro-label">{label}</span>
      <span className="font-semibold tabular-nums">{value}</span>
    </div>
  );
}

// The phase at a glance in one panel: the record as a win/loss bar with the last results and streak, points for and
// against as paired bars, and the remaining facts in a single row.
function TeamSnapshot({ standingsQuery, teamStatsQuery, clubCode, phaseGames, phaseUpcoming, stageName }) {
  if (standingsQuery.isPending) return <AsyncState status="loading" label="Loading the record" skeleton={<SnapshotSkeleton />} />;
  if (standingsQuery.isError) {
    return <AsyncState status="error" message="Could not load the record." onRetry={() => standingsQuery.refetch()} />;
  }
  const entry = standingsQuery.data.standings.find((row) => row.clubCode === clubCode);
  const basic = entry?.basic;
  // Grouped tables repeat positions, so the club's place is stated within its own group.
  const grouped = isGroupedTable(standingsQuery.data.standings);
  if (!basic || !basic.gamesPlayed) {
    return <EmptyText>{`No record yet for the ${stageName}.`}</EmptyText>;
  }

  const gp = basic.gamesPlayed;
  const winShare = (basic.gamesWon ?? 0) / gp;
  const streak = currentStreak(phaseGames, clubCode);
  const form = phaseGames
    .filter((game) => game.played && game.localScore != null && game.roadScore != null)
    .sort((a, b) => new Date(a.scheduledAt) - new Date(b.scheduledAt))
    .slice(-FORM_PILL_COUNT)
    .map((game) => gameResult(game, clubCode));
  // Only games still to be played count; while that is unknown the figure is too, not zero.
  const gamesRemaining = phaseUpcoming ? phaseUpcoming.length : "-";

  // Points per game from the team totals, which count overtime like the Statistics tab; the standings' points are
  // regulation time only.
  const totals = teamStatsQuery.data;
  const totalsGames = Number(totals?.gamesPlayed);
  const pointsFor = totalsGames && totals.own?.points != null ? Number(totals.own.points) / totalsGames : null;
  const pointsAgainst = totalsGames && totals.opponent?.points != null ? Number(totals.opponent.points) / totalsGames : null;
  const diff = pointsFor != null && pointsAgainst != null ? pointsFor - pointsAgainst : null;
  const scale = Math.max(pointsFor ?? 0, pointsAgainst ?? 0) || 1;
  const diffText = diff == null ? "-" : `${diff > 0 ? "+" : ""}${formatPerGame(diff)}`;

  return (
    <Panel as="section" aria-label="Phase snapshot" className="p-4 sm:p-5 lg:grid lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center lg:gap-8">
      <div className="grid gap-6 lg:grid-cols-2 lg:gap-8">
        <div>
          <div className="mb-2 flex items-end justify-between gap-3">
            <div className="flex items-baseline gap-3">
              <span className="stat-value text-3xl sm:text-4xl">
                {basic.gamesWon ?? "-"}-{basic.gamesLost ?? "-"}
              </span>
              <span className="muted text-sm">{basic.winPercentage != null ? `${basic.winPercentage}% wins` : "Record"}</span>
            </div>
            {streak ? (
              <ResultBadge won={streak.won} count={streak.count}>
                {" streak"}
              </ResultBadge>
            ) : null}
          </div>
          <ShareBar share={winShare} fillClass="bg-success" trackClass="bg-error/25" />
          <div className="mt-3 flex items-center gap-3">
            <span className="micro-label">Last {form.length}</span>
            <span className="form-track" role="img" aria-label={`Last results, oldest first: ${form.map((r) => (r === "win" ? "win" : "loss")).join(", ")}`}>
              {form.map((result, index) => (
                <ResultBadge key={index} won={result === "win"} className="w-6" />
              ))}
            </span>
          </div>
        </div>

        <div>
          <div className="mb-2 flex items-baseline justify-between gap-3">
            <span className="micro-label">Points per game</span>
            <span className={`stat-badge ${diff == null ? "stat-badge-neutral" : diff >= 0 ? "stat-badge-positive" : "stat-badge-negative"}`}>
              {diffText} diff
            </span>
          </div>
          <div className="flex flex-col gap-2">
            <div className="grid grid-cols-[4.5rem_1fr_3rem] items-center gap-3 text-sm">
              <span className="muted">Scored</span>
              <ShareBar share={(pointsFor ?? 0) / scale} fillClass="bg-primary" trackClass="bg-base-300" />
              <span className="text-right font-semibold tabular-nums">{formatPerGame(pointsFor)}</span>
            </div>
            <div className="grid grid-cols-[4.5rem_1fr_3rem] items-center gap-3 text-sm">
              <span className="muted">Allowed</span>
              <ShareBar share={(pointsAgainst ?? 0) / scale} fillClass="bg-base-content/50" trackClass="bg-base-300" />
              <span className="text-right font-semibold tabular-nums">{formatPerGame(pointsAgainst)}</span>
            </div>
          </div>
        </div>
      </div>

      <div className="mt-5 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-base-300 pt-4 sm:flex sm:flex-wrap sm:gap-x-8 lg:mt-0 lg:grid lg:grid-cols-3 lg:content-center lg:gap-x-6 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-6">
        <SnapshotFact
          className="max-sm:col-span-2"
          label={grouped ? "Group position" : "League position"}
          value={basic.position != null ? (grouped ? `${ordinal(basic.position)} in ${groupLabel(entry.groupName)}` : `${ordinal(basic.position)} of ${standingsQuery.data.standings.length}`) : "-"}
        />
        <SnapshotFact label="Home" value={basic.homeRecord ?? "-"} />
        <SnapshotFact label="Away" value={basic.awayRecord ?? "-"} />
        <SnapshotFact label="Played" value={gp} />
        <SnapshotFact label="Remaining" value={gamesRemaining} />
      </div>
    </Panel>
  );
}

const LEADER_CATEGORIES = [
  { key: "pointsScored", label: "Points per game" },
  { key: "totalRebounds", label: "Rebounds per game" },
  { key: "assists", label: "Assists per game" },
  { key: "pir", label: "PIR per game" },
];

function TeamLeaders({ seasonCode, rosterStatsQuery, stageName }) {
  // Below sm the four cards are one swipe row, so the row is a stop for keyboard users like Home's leader row.
  const isSwipeRow = useMediaQuery("not (min-width: 40rem)");
  if (rosterStatsQuery.isPending) return <AsyncState status="loading" label="Loading team leaders" skeleton={<TeamLeadersSkeleton />} />;
  if (rosterStatsQuery.isError) {
    return <AsyncState status="error" message="Could not load team leaders." onRetry={() => rosterStatsQuery.refetch()} />;
  }
  // A team's leaders are among players who meet the league's minimum games, not someone with two big games.
  const players = [...(rosterStatsQuery.data?.values() ?? [])].filter((player) => player.qualified !== false);
  if (players.length === 0) {
    return <EmptyText>{`No statistics recorded yet for the ${stageName}.`}</EmptyText>;
  }

  return (
    <m.div
      className="team-leaders-grid grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4"
      role="group"
      aria-label="Team leaders"
      tabIndex={isSwipeRow ? 0 : undefined}
      variants={listContainer}
      initial="hidden"
      animate="show"
    >
      {LEADER_CATEGORIES.map((category) => {
        const ranked = players
          .map((player) => ({ player, value: toNumber(player.traditional?.[category.key]) }))
          .filter((row) => row.value != null)
          .sort((a, b) => b.value - a.value);
        const leader = ranked[0];
        if (!leader) {
          return (
            <div key={category.key} className="kpi-chip">
              <div className="kpi-chip-body">
                <span className="label">{category.label}</span>
                <span className="muted">-</span>
              </div>
            </div>
          );
        }
        return (
          <MotionLink
            key={category.key}
            to={playerPath(seasonCode, leader.player.personKey, leader.player.playerName)}
            className="kpi-chip kpi-chip-link"
            variants={listItem}
            {...cardHover}
          >
            <div className="kpi-chip-body">
              <span className="label">{category.label}</span>
              <span className="name">{displayName(leader.player.playerName ?? leader.player.personKey)}</span>
              <span className="value">{formatPerGame(leader.value)}</span>
            </div>
            {leader.player.playerImageUrl ? (
              <RevealImage src={sizedImageUrl(leader.player.playerImageUrl, PORTRAIT_WIDTH)} effect="wipe" className="kpi-chip-image" />
            ) : null}
          </MotionLink>
        );
      })}
    </m.div>
  );
}

function OverviewSection({ seasonCode, clubCode, team, phaseCode, stageName, standingsQuery, teamStatsQuery, rosterStatsQuery, games, schedule }) {
  const nextGame = schedule.upcoming?.[0] ?? null;
  const nextOpponent = nextGame ? opponent(nextGame, clubCode).team : null;
  const phaseGames = games.filter((game) => game.phaseCode === phaseCode);
  const phaseUpcoming = schedule.upcoming?.filter((game) => game.phaseCode === phaseCode);

  // One league-wide fetch feeds both the league profile and the quick comparison.
  const scope = advancedScopeForPhase(phaseCode);
  const advancedQuery = useQuery({
    queryKey: ["advanced-standings-team-overview", seasonCode, scope],
    queryFn: () => getAdvancedStandings(seasonCode, { scope }),
    enabled: scope !== null,
  });

  return (
    <div className="flex flex-col gap-6 lg:gap-4">
      <TeamSnapshot standingsQuery={standingsQuery} teamStatsQuery={teamStatsQuery} clubCode={clubCode} phaseGames={phaseGames} phaseUpcoming={phaseUpcoming} stageName={stageName} />
      <ForfeitStatsNote seasonCode={seasonCode} phaseCode={phaseCode} clubCodes={[clubCode]} />
      <TeamLeaders seasonCode={seasonCode} rosterStatsQuery={rosterStatsQuery} stageName={stageName} />
      <TeamLeagueProfile advancedQuery={advancedQuery} clubCode={clubCode} team={team} stageName={stageName} />
      {/* Form and fixtures stacked beside the comparison from lg, and the three side by side from xl; the panels in the row share
          one height. */}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-2 lg:gap-4 xl:grid-cols-3">
        {/* At lg the two stacked panels grow evenly when the comparison beside them is the taller. */}
        <div className="flex flex-col gap-6 lg:gap-4 lg:*:flex-1 xl:contents">
          <RecentFormList seasonCode={seasonCode} games={games} clubCode={clubCode} />
          <UpcomingGamesList seasonCode={seasonCode} schedule={schedule} clubCode={clubCode} />
        </div>
        <TeamQuickCompare
          seasonCode={seasonCode}
          clubCode={clubCode}
          team={team}
          nextOpponent={nextOpponent}
          nextOpponentPending={!schedule.upcoming && !schedule.failed}
          standingsQuery={standingsQuery}
          advancedQuery={advancedQuery}
          stageName={stageName}
        />
      </div>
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

  const teamQuery = useQuery({
    queryKey: ["team", seasonCode, clubCode],
    queryFn: () => getTeam(seasonCode, clubCode),
    retry: false,
  });
  const team = teamQuery.data?.team;
  useCanonicalPath(team?.clubCode === clubCode ? teamPath(seasonCode, team) : null);
  useDocumentTitle(team ? (team.name ?? team.abbreviatedName ?? team.clubCode) : "Teams");

  const phasesQuery = useQuery({
    queryKey: ["phases", seasonCode],
    queryFn: () => getPhases(seasonCode),
    enabled: teamQuery.isSuccess,
  });
  const phases = phasesQuery.data?.phases ?? [];
  const [phaseCode, setPhaseCode] = usePhaseParam(phases);

  const standingsQuery = useQuery({
    queryKey: ["standings", seasonCode, phaseCode],
    queryFn: () => getSeasonStandings(seasonCode, phaseCode),
    enabled: teamQuery.isSuccess && Boolean(phaseCode),
  });

  const rosterQuery = useQuery({
    queryKey: ["team-roster", seasonCode, clubCode],
    queryFn: () => getTeamRoster(seasonCode, clubCode, { limit: ROSTER_LIMIT }),
    enabled: teamQuery.isSuccess,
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
    enabled: teamQuery.isSuccess && Boolean(phaseCode) && (section === "roster" || section === "overview"),
  });

  const gamesQuery = useQuery({
    queryKey: ["team-games", seasonCode, clubCode],
    queryFn: () => getTeamGames(seasonCode, clubCode, { limit: GAMES_LIMIT, order: "asc" }),
    enabled: teamQuery.isSuccess,
  });

  const teamStatsSummaryQuery = useQuery({
    queryKey: ["team-stats-summary", seasonCode, clubCode, phaseCode],
    queryFn: () => getTeamStatsSummary(seasonCode, clubCode, phaseCode),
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
  const stageName = phases.find((phase) => phase.code === phaseCode)?.name ?? phaseCode;
  // A stage the club has no games in: every stage-driven tab says so in one sentence instead of showing empty panels.
  const absentText =
    gamesQuery.isSuccess && phaseCode && games.length > 0 && !games.some((game) => game.phaseCode === phaseCode)
      ? absentFromStageText({ clubName, phases, phaseCode, games, seasonCode, status: formatQuery.data?.status })
      : null;

  return (
    <div>
      <BackLink to={`/${seasonCode}/teams`} label="Teams" />
      <PageHeader
        kicker="CLUB"
        centred
        compact
        title={fullName}
        media=<Crest url={team?.crestUrl} header eager className="h-16 w-16 flex-none max-sm:h-24 max-sm:w-24 lg:h-12 lg:w-12" />
        description={
          <>
            {/* The short name only when it says something the title does not ("Crvena Zvezda" under its sponsor name). */}
            {team.abbreviatedName && team.abbreviatedName !== fullName ? <p className="muted">{team.abbreviatedName}</p> : null}
            <ClubFacts club={teamQuery.data?.club} countryCode={team.countryCode} />
          </>
        }
      >
        {schedule.upcoming?.[0] && (
          <NextGameChip seasonCode={seasonCode} nextGame={schedule.upcoming[0]} clubCode={clubCode} active={section === "overview"} />
        )}
      </PageHeader>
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
        {SEASON_WIDE_SECTIONS.includes(section) ? null : (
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
        {absentText && !SEASON_WIDE_SECTIONS.includes(section) ? (
          <EmptyText>{absentText}</EmptyText>
        ) : section === "overview" ? (
          gamesQuery.isPending ? (
            <AsyncState status="loading" label="Loading this team's games" skeleton={<TeamOverviewSkeleton />} />
          ) : gamesQuery.isError ? (
            <AsyncState status="error" message="Could not load this team's games." onRetry={() => gamesQuery.refetch()} />
          ) : (
            <OverviewSection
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
            clubCode={clubCode}
            phaseCode={phaseCode}
          />
        )}
      </TabPanel>
    </div>
  );
}
