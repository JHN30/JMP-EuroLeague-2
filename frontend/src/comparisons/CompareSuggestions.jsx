import { useQuery } from "@tanstack/react-query";
import CompareRound from "./CompareRound";
import { UpcomingGamesSkeleton } from "./CompareSkeleton";
import { Avatar } from "../leaders/LeaderParts";
import { fetchQualifiedPool } from "../leaders/leaderData";
import { DEFAULT_SHARE, GAME_SHARES, gamesNeeded } from "../leaders/leaderDefs";
import AsyncState from "../lib/AsyncState";
import { formatDecimal } from "../lib/format";
import Panel from "../lib/Panel";
import { displayName } from "../lib/playerName";
import { useUpcomingRound } from "./useUpcomingRound";

// The leaders the suggested pairs are made of: the top two per game in each.
const PAIR_STATS = [
  { key: "pointsScored", label: "Points" },
  { key: "pir", label: "PIR" },
  { key: "totalRebounds", label: "Rebounds" },
  { key: "assists", label: "Assists" },
];

const statOf = (player, key) => {
  if (player.traditional?.[key] == null) return null;
  const value = Number(player.traditional[key]);
  return Number.isFinite(value) ? value : null;
};
const gamesOf = (player) => statOf(player, "gamesPlayed") ?? 0;
const bestFirst = (players, key) => players.filter((player) => statOf(player, key) !== null).sort((a, b) => statOf(b, key) - statOf(a, key));
const asEntity = (player) => ({ id: player.personKey, label: displayName(player.playerName) });

// The season's regular-season players, per game, kept from half of the games played so far (the most any player has), as the Leaders cards
// rank them.
function useRankedPlayers(seasonCode) {
  const query = useQuery({
    queryKey: ["compare-suggestions", seasonCode],
    queryFn: () => fetchQualifiedPool(seasonCode, "RS", "perGame", 1),
    staleTime: 5 * 60 * 1000,
  });
  const all = query.data ?? [];
  const gamesSoFar = all.reduce((most, player) => Math.max(most, gamesOf(player)), 0);
  const minGames = gamesNeeded(gamesSoFar, GAME_SHARES.find((entry) => entry.key === DEFAULT_SHARE));
  return { query, minGames, players: all.filter((player) => gamesOf(player) >= minGames) };
}

function PlayerLine({ player, value }) {
  const club = (player.clubTvCodes ?? player.clubCode)?.replaceAll(";", "/");
  return (
    <span className="leader-line flex min-w-0 items-center gap-2">
      <Avatar imageUrl={player.playerImageUrl} size="h-8 w-8 flex-none" />
      <span className="min-w-0 flex-1 wrap-anywhere text-sm font-semibold">
        {displayName(player.playerName)}
        {club ? <span className="muted ms-1.5 text-xs font-normal">{club}</span> : null}
      </span>
      <span className="flex-none font-bold tabular-nums">{formatDecimal(value, 1)}</span>
    </span>
  );
}

// One suggested pair: the stat's top two, as one button that opens their comparison.
function PairCard({ stat, first, second, onPick }) {
  const names = `${displayName(first.playerName)} and ${displayName(second.playerName)}`;
  return (
    <li className="min-w-0">
      <button type="button" aria-label={`Compare ${names}, the top two in ${stat.label.toLowerCase()} per game`} onClick={() => onPick(asEntity(first), asEntity(second))} className="panel h-full w-full cursor-pointer p-3 text-left transition-colors hover:border-primary">
        <span className="mb-3 flex flex-wrap justify-between gap-1 text-sm font-bold text-primary">
          {stat.label} per game <span aria-hidden="true">→</span>
        </span>
        <span className="flex flex-col gap-1.5">
          <PlayerLine player={first} value={statOf(first, stat.key)} />
          <PlayerLine player={second} value={statOf(second, stat.key)} />
        </span>
      </button>
    </li>
  );
}

// Starting points below the pickers: the best player of each side in every game of the coming round, then the top
// two of the season in a few stats. A pick hands both players up.
export default function CompareSuggestions({ seasonCode, onPick }) {
  const { query, minGames, players } = useRankedPlayers(seasonCode);
  const round = useUpcomingRound(seasonCode);

  if (query.isPending) return <AsyncState status="loading" label="Loading suggested pairs" skeleton={<UpcomingGamesSkeleton />} />;
  if (query.isError) {
    return (
      <Panel className="p-4">
        <AsyncState status="error" message="Could not load suggested pairs." inline onRetry={() => query.refetch()} />
      </Panel>
    );
  }

  const pairs = PAIR_STATS.map((stat) => ({ stat, top: bestFirst(players, stat.key) })).filter((pair) => pair.top.length >= 2);
  const bestOf = new Map();
  for (const player of bestFirst(players, "pir")) {
    if (player.clubCode && !bestOf.has(player.clubCode)) {
      bestOf.set(player.clubCode, { ...asEntity(player), pir: statOf(player, "pir"), image: player.playerImageUrl });
    }
  }
  const matchups = round.games.filter(game => bestOf.has(game.localTeam?.clubCode) && bestOf.has(game.roadTeam?.clubCode));

  return (
    <div className="flex flex-col gap-6">
      {round.nextQuery.isLoading || round.gamesQuery.isLoading ? (
        <AsyncState status="loading" label="Loading player matchups" skeleton={<UpcomingGamesSkeleton />} />
      ) : round.nextQuery.isError || round.gamesQuery.isError ? (
        <AsyncState status="error" inline message="Could not load player matchups." onRetry={() => round.nextQuery.isError ? round.nextQuery.refetch() : round.gamesQuery.refetch()} />
      ) : matchups.length > 0 ? (
        <CompareRound games={matchups} seasonCode={seasonCode} players={bestOf} minGames={minGames} onPick={onPick} />
      ) : null}
      {pairs.length > 0 ? (
        <section className="compare-leaders" aria-label="Suggested pairs">
          <h2 className="panel-title mb-3">League leaders</h2>
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {pairs.map(({ stat, top }) => (
              <PairCard key={stat.key} stat={stat} first={top[0]} second={top[1]} onPick={onPick} />
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
