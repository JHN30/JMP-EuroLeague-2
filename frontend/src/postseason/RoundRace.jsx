import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { getSeasonGames } from "../lib/api";
import { formatDayHeading, localDayKey } from "../lib/format";
import { gameKey } from "../live/scores";
import { inWindow, published, unavailable } from "../live/gameDay";
import { useConfirmedGames, useKnownResults } from "../live/useLive";
import { useGameClock } from "../live/useGameClock";
import { useFixtureList } from "../live/useFixtureScores";
import { QualificationRace } from "./RacePanel";
import PostseasonGame from "./PostseasonGame";

function FullRound({ games, feature, render }) {
  const days = new Map();
  for (const game of games) {
    const day = localDayKey(game.scheduledAt);
    if (!days.has(day)) days.set(day, []);
    days.get(day).push(game);
  }
  return (
    <div className="schedule">
      {[...days].map(([day, items]) => (
        <div className="game-day" key={day}>
          <div className="day-label">
            <strong>{formatDayHeading(items[0].scheduledAt)}</strong>
            <span>{items.length}{day === localDayKey(feature.scheduledAt) ? " more" : ""} {items.length === 1 ? "game" : "games"}</span>
          </div>
          {items.map(game => <div className="schedule-row" key={game.gameCode}>{render(game)}</div>)}
        </div>
      ))}
    </div>
  );
}

function RoundGames({ season, remaining, clubs, movers, all, toggle, returnContext }) {
  const { nextRound: round, nextGames } = remaining;
  // The scheduled endpoint drops results during the round. Add back only published
  // games from this round, never infer a live fixture from standings or seeds.
  const results = useQuery({
    queryKey: ["postseason-round", season, round],
    queryFn: () => getSeasonGames(season, { phase: "RS", round, order: "asc", limit: 100 }),
    enabled: round != null && nextGames.length * 2 < clubs.size,
  });
  const resolve = useKnownResults(season);
  const confirmed = useConfirmedGames();
  const byCode = new Map(nextGames.map(game => [game.gameCode, game]));
  for (const game of results.data?.games ?? []) {
    if (game.roundNumber === round && published(game) && game.localTeam?.clubCode && game.roadTeam?.clubCode) byCode.set(game.gameCode, game);
  }
  const games = [...byCode.values()].map(resolve).sort((a, b) => Date.parse(a.scheduledAt) - Date.parse(b.scheduledAt));
  const now = useGameClock(games);
  const active = game => confirmed.has(gameKey(season, game.gameCode)) && !published(game) && !unavailable(game);
  const current = game => active(game) || inWindow(game, now);
  const feature = games.find(active) ?? games.find(current) ?? games.find(game => Date.parse(game.scheduledAt) > now && !unavailable(game)) ?? games.at(-1);
  const others = games.filter(game => game !== feature);
  const labels = new Map(movers.map(game => [game.gameCode, game.line]));
  const inProgress = others.filter(current);
  const keyGames = inProgress.length >= 3 ? inProgress : others.filter(game => current(game) || labels.has(game.gameCode));
  if (!keyGames.length) keyGames.push(...others.slice(0, 3));
  const rows = all ? others : keyGames;
  const { observe, ...scores } = useFixtureList(season, feature ? [feature, ...rows] : [], "race", returnContext);
  const render = game => <PostseasonGame game={game} season={season} scores={scores} clubs={clubs} featured={game === feature} grouped={all && game !== feature} />;
  if (!feature) return null;
  return (
    <div ref={observe} role="list" aria-label="Games that move the bracket">
      <section className="paper lead" role="listitem" aria-label="Featured game">{render(feature)}</section>
      {others.length > 0 && (
        <section className="paper round-list" role="listitem">
          <div className="heading">
            <h2>Round {round}</h2>
            {others.length > keyGames.length && (
              <div className="ps-choice" role="group" aria-label="Round games">
                <button aria-pressed={!all} onClick={() => toggle(false)}>Key games</button>
                <button aria-pressed={all} onClick={() => toggle(true)}>All {games.length}</button>
              </div>
            )}
          </div>
          {all ? <FullRound games={rows} feature={feature} render={render} /> : rows.map(game => (
            <div className="fixture" key={game.gameCode}>
              {labels.has(game.gameCode) && <small>{labels.get(game.gameCode)}</small>}
              {render(game)}
            </div>
          ))}
        </section>
      )}
      {results.isError && <p className="muted text-sm">Completed games are unavailable. <Link className="link" to={`/${season}/games`}>View games</Link></p>}
    </div>
  );
}

export default function RoundRace({ season, remaining, standings, teams, movers, race, bracket, options, change, returnContext }) {
  const info = new Map(teams.map(team => [team.clubCode, team]));
  const clubs = new Map(standings.map(entry => [entry.clubCode, { ...entry, team: info.get(entry.clubCode) }]));
  return (
    <div className="split board">
      <RoundGames season={season} remaining={remaining} clubs={clubs} movers={movers} all={!!options.games}
        toggle={games => change({ games })} returnContext={returnContext} />
      <QualificationRace season={season} clubs={clubs} race={race} directSeeds={bracket.directSeeds}
        playInLast={bracket.playInLast} all={!!options.clubs} toggle={() => change({ clubs: !options.clubs })} />
    </div>
  );
}
