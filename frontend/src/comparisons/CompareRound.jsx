import { Link } from "react-router";
import { shortTeamName, teamCode } from "../games/gameUtils";
import { Avatar } from "../leaders/LeaderParts";
import Crest from "../lib/Crest";
import { formatDecimal, formatShortDate, formatTimeOfDay, localDayKey } from "../lib/format";
import { gameRoundLabel } from "../lib/phaseSummary";
import { inWindow, published, unavailable } from "../live/gameDay";
import { confirmedInRound } from "../live/fixtureStatus";
import { useConfirmedGames } from "../live/useLive";
import { useCompactScore, useFixtureList } from "../live/useFixtureScores";
import { FormCell } from "../standings/standingsCells";

function Club({ team, standing, featured }) {
  const { basic, form = [] } = standing ?? {};
  const recent = featured ? [...form].sort((a, b) => a.resultOrdinal - b.resultOrdinal).slice(-5) : [];
  return (
    <span className="matchup-side">
      <Crest url={team?.crestUrl} keepSlot className="matchup-image" />
      <span className="min-w-0">
        <strong>{shortTeamName(team)}</strong>
        {basic && (
          <span className="matchup-meta muted">
            <span>{featured && basic.position ? `#${basic.position} · ` : ""}{basic.gamesWon}–{basic.gamesLost}</span>
            {recent.length > 0 && <span className="compact-form"><FormCell form={recent} /></span>}
          </span>
        )}
      </span>
    </span>
  );
}

function Player({ team, player }) {
  return (
    <span className="matchup-side">
      <Avatar imageUrl={player.image} size="matchup-image" />
      <span className="min-w-0">
        <strong>{player.label}</strong>
        <span className="matchup-meta muted">{teamCode(team)} · {formatDecimal(player.pir, 1)} PIR</span>
      </span>
    </span>
  );
}

function MatchTime({ fixture, players, featured }) {
  const { status, points, tip } = fixture;
  const live = status?.startsWith("Live");
  const situation = live ? status.slice(4).replace(/^ · /, "") : status;
  const final = status?.startsWith("Final") && status !== "Finalizing";
  return (
    <span className="matchup-time">
      {live && <span className="matchup-live">Live</span>}
      {players && points && <span className="muted text-xs">Team score</span>}
      {points ? (
        <span className="matchup-score">
          <span className={final && points[0] > points[1] ? "matchup-winner" : ""}>{points[0]}</span>
          <span className="muted">-</span>
          <span className={final && points[1] > points[0] ? "matchup-winner" : ""}>{points[1]}</span>
        </span>
      ) : !status && <span className="matchup-tip">{players ? "VS" : formatTimeOfDay(tip)}</span>}
      {situation && <span>{situation}</span>}
      {!status && (players || featured) && <span className="muted">{players ? formatTimeOfDay(tip) : formatShortDate(tip)}</span>}
    </span>
  );
}

function Matchup({ game, featured, seasonCode, scores, standings, players, onPick }) {
  const fixture = useCompactScore(game, seasonCode, scores);
  const { link, points, status, tip } = fixture;
  const tracking = fixture.open || fixture.view?.phase === "final" || (scores.season && !game.played && fixture.official);
  const home = game.localTeam;
  const away = game.roadTeam;
  const comparable = Boolean(home?.clubCode && away?.clubCode && home.clubCode !== away.clubCode);
  const left = players?.get(home?.clubCode);
  const right = players?.get(away?.clubCode);
  const pairing = players ? `${left.label} and ${right.label}` : `${shortTeamName(home)} and ${shortTeamName(away)}`;
  const score = points ? `${points[0]} - ${points[1]}` : "";
  const result = [score, status ?? formatTimeOfDay(tip)].filter(Boolean).join(" ");
  const description = `${shortTeamName(home)} vs ${shortTeamName(away)} ${result}`;
  return (
    <li className={featured ? "matchup matchup-feature" : "matchup matchup-row"}>
      <button
        type="button"
        className="matchup-pick"
        disabled={!comparable}
        aria-label={`Compare ${pairing}. ${players ? description : result}`}
        onClick={() => players ? onPick(left, right) : onPick(game)}
      >
        <span className="matchup-pair">
          {players ? <Player team={home} player={left} /> : <Club team={home} standing={standings.get(home?.clubCode)} featured={featured} />}
          <MatchTime fixture={fixture} players={players} featured={featured} />
          {players ? <Player team={away} player={right} /> : <Club team={away} standing={standings.get(away?.clubCode)} featured={featured} />}
        </span>
        <span className="matchup-action"><span>{players ? "Compare players" : "Compare"}</span> <span aria-hidden="true">→</span></span>
      </button>
      <Link {...(tracking ? link : { to: link.to })} className="matchup-game">
        {featured ? "Game details" : "Game"} <span aria-hidden="true">↗</span>
        <span className="sr-only"> for {description}</span>
      </Link>
    </li>
  );
}

// Keep every game in the live collection window visible, even before the first
// score arrives. Only a confirmed score can earn the live label.
export default function CompareRound({ games, seasonCode, standings, players, minGames, onPick }) {
  const { observe, ...scores } = useFixtureList(seasonCode, games, "compare-round");
  const confirmed = useConfirmedGames();
  const round = games.map(scores.resolve);
  const active = scores.season ? round.filter(game => inWindow(game, scores.now)) : [];
  const upcoming = round.filter(game => !published(game) && !unavailable(game));
  const featured = active.length ? active : (upcoming.length ? upcoming : round).slice(0, 2);
  const live = confirmedInRound(confirmed, scores.season, active);
  const title = live && live === active.length ? "Live now" : active.length ? "Game day" : upcoming.length ? "First up" : "Round results";
  const days = new Map();
  for (const game of round) {
    if (featured.includes(game)) continue;
    const day = localDayKey(game.scheduledAt);
    if (!days.has(day)) days.set(day, []);
    days.get(day).push(game);
  }
  const renderMatch = (game, isFeatured) => (
    <Matchup key={game.gameCode} game={game} featured={isFeatured} seasonCode={seasonCode} scores={scores} standings={standings} players={players} onPick={onPick} />
  );

  return (
    <section aria-label={players ? "Star matchups" : gameRoundLabel(round[0])}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="panel-title text-2xl">{players ? "Player matchups" : title}</h2>
        <span className="muted text-sm font-semibold">
          {gameRoundLabel(round[0])} · {round.length} {round.length === 1 ? "game" : "games"}
        </span>
      </div>
      {players && (
        <p className="muted mb-4 text-sm">
          Each club’s highest Performance Index Rating (PIR) per game · At least {minGames} {minGames === 1 ? "appearance" : "appearances"}
        </p>
      )}
      {/* Reattach the visibility observer when games move between lists. */}
      <div ref={observe} key={featured.map(game => game.gameCode).join(",")}>
        <ul className="matchup-grid">{featured.map(game => renderMatch(game, true))}</ul>
        {days.size > 0 && (
          <div className="matchup-grid mt-5 items-start">
            {Array.from(days, ([day, fixtures]) => (
              <section key={day} className="panel min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-base-300 px-4 py-3">
                  <h3 className="font-bold">{formatShortDate(fixtures[0].scheduledAt)}</h3>
                  <span className="muted text-sm">{fixtures.length} {fixtures.length === 1 ? "game" : "games"}</span>
                </div>
                <ul className="divide-y divide-base-300">{fixtures.map(game => renderMatch(game, false))}</ul>
              </section>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
