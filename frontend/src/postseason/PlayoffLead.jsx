import IconTrophy from "@tabler/icons-react/dist/esm/icons/IconTrophy.mjs";
import { useFixtureList } from "../live/useFixtureScores";
import { useConfirmedGames } from "../live/useLive";
import { inWindow } from "../live/gameDay";
import { useGameClock } from "../live/useGameClock";
import { gameKey } from "../live/scores";
import { useMatchupFixtures } from "./useMatchupFixtures";
import PostseasonGame from "./PostseasonGame";
import { clubScore } from "./bracketModel";

function seriesLabel(slot, game) {
  if (slot.winTarget <= 1) return slot.label;
  const [a, b] = slot.participants;
  const first = clubScore(slot, a.clubCode);
  const second = clubScore(slot, b.clubCode);
  const leader = first > second ? a : b;
  const status = first === second ? "Series tied" : leader.short + (slot.winnerClubCode ? " won" : " lead");
  return `Game ${slot.series.games.findIndex(row => row.gameCode === game.gameCode) + 1} · ${status} ${Math.max(first, second)}–${Math.min(first, second)}`;
}

// Only an actual scheduled game can receive a live score. The bracket itself counts series wins.
export default function PlayoffLead({ season, bracket, summary, returnContext, paused }) {
  const fixtures = useMatchupFixtures(season, bracket.champion ? [] : bracket.all);
  const confirmed = useConfirmedGames();
  const now = useGameClock(fixtures);
  const fixture = fixtures.find(row => confirmed.has(gameKey(season, row.gameCode))) ??
    fixtures.find(row => inWindow(row, now)) ?? fixtures.find(row => Date.parse(row.scheduledAt) > now);
  const { observe, ...scores } = useFixtureList(season, fixture ? [fixture] : [], "postseason", returnContext);
  const latest = !fixture && !bracket.champion && bracket.all.flatMap(slot =>
    (slot.series?.games ?? []).filter(game => game.localScore != null && game.roadScore != null && game.scheduledAt)
      .map(game => ({ slot, game }))).sort((a, b) => Date.parse(b.game.scheduledAt) - Date.parse(a.game.scheduledAt))[0];
  const slot = bracket.champion ? bracket.final : latest?.slot ??
    bracket.all.find(item => item.series?.games.some(row => row.gameCode === fixture?.gameCode));
  const last = bracket.champion ? slot.series.games.at(-1) : latest?.game;
  const sides = new Map(slot?.participants.map(side => [side.clubCode, side]));
  const game = last ? {
    ...last, played: true, localTeam: sides.get(last.localClubCode), roadTeam: sides.get(last.roadClubCode),
  } : fixture;
  if (!slot || !game?.localTeam || !game.roadTeam) return <p className="font-semibold">{summary.title}</p>;
  return (
    <section ref={paused ? null : observe} className="paper lead">
      <div className="result">
        <div>
          {bracket.champion ? <><IconTrophy size={22} /><b>{summary.title}</b></> : <b>{seriesLabel(slot, game)}</b>}
        </div>
        <PostseasonGame game={game} season={season} scores={scores} large />
      </div>
    </section>
  );
}
