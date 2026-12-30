import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useParams } from "react-router";
import { getRounds, getSeasonHighs } from "../lib/api";
import { shortTeamName } from "../games/gameUtils";
import { isForfeit } from "../lib/forfeit";
import { ordinal } from "../teams/teamLeague";
import Crest from "../lib/Crest";
import { Silhouette } from "../lib/PlayerPortrait";
import RevealImage from "../lib/RevealImage";
import { PORTRAIT_WIDTH, sizedImageUrl } from "../lib/imageSize";
import { gamePath } from "../lib/pagePaths";
import { displayName } from "../lib/playerName";
import { stageRoundLabel } from "../lib/seasonFormat";
import { useSeasonFormat } from "../lib/useSeasonFormat";
import { WidgetPanel } from "./Dashboard";
import Headshot from "./Headshot";
import { HighlightRowsSkeleton } from "./HomeSkeleton";
import { homeStandingsOptions, recentGamesOptions, upcomingGamesOptions, raceOptions } from "./homeQueries";

const HIGHS = [
  { metric: "pointsScored", label: "Points" },
  { metric: "totalRebounds", label: "Rebounds" },
  { metric: "assists", label: "Assists" },
];

// The newest finished round: the latest played game's round, unless the next scheduled game is in that same round (it is still
// under way), then the round before it in the same phase. Null when there is none (nothing played, or the first round under way).
function finishedRound(latest, next) {
  if (!latest?.phaseCode || latest.roundNumber == null) return null;
  const underWay = next?.phaseCode === latest.phaseCode && next?.roundNumber === latest.roundNumber;
  const roundNumber = underWay ? latest.roundNumber - 1 : latest.roundNumber;
  return roundNumber >= 1 ? { phaseCode: latest.phaseCode, roundNumber } : null;
}

// Only tell a story when both snapshots and the winning result are available for the same round.
// The ten latest games can span several rounds, especially in the middle of a game week.
function RoundMovement({ seasonCode, games, rounds, roundNumber }) {
  const before = rounds?.find(entry => entry.round === roundNumber - 1)?.standings;
  const after = rounds?.find(entry => entry.round === roundNumber)?.standings;
  if (!before || !after || new Set(after.map(team => team.groupName)).size !== 1) return null;

  let move = null;
  for (const team of after) {
    const prior = before.find(entry => entry.clubCode === team.clubCode && entry.groupName === team.groupName);
    if (!prior?.position || !team.position || prior.position <= team.position) continue;
    const gain = prior.position - team.position;
    if (!move || gain > move.gain) move = { team, prior, gain };
  }
  if (!move) return null;
  const { team, prior } = move;
  const game = games.find(g => g.phaseCode === "RS" && g.roundNumber === roundNumber &&
    [g.localTeam?.clubCode, g.roadTeam?.clubCode].includes(team.clubCode));
  if (!game || isForfeit(game) || game.localScore == null || game.roadScore == null) return null;
  const home = game.localTeam?.clubCode === team.clubCode;
  const [winner, opponent, scored, allowed] = home
    ? [game.localTeam, game.roadTeam, game.localScore, game.roadScore]
    : [game.roadTeam, game.localTeam, game.roadScore, game.localScore];
  if (!opponent || scored <= allowed) return null;
  const tied = after.filter(entry => entry.gamesWon === team.gamesWon && entry.gamesLost === team.gamesLost);
  return (
    <div className="mb-4">
      <h3 className="text-base leading-tight font-bold sm:text-lg">
        {shortTeamName(winner)} climbed from {ordinal(prior.position)} to {ordinal(team.position)}
      </h3>
      <p className="mt-1 text-sm">
        <Link className="link link-hover font-semibold" to={gamePath(seasonCode, game)}>
          {scored}-{allowed} win over {shortTeamName(opponent)} &rarr;
        </Link>
      </p>
      {tied.length > 1 && team.gamesWon != null && team.gamesLost != null && (
        <Link className="link link-hover muted mt-1 inline-block text-xs" to={`/${seasonCode}/standings?phase=RS`}>
          {tied.length} teams finished the round at {team.gamesWon}-{team.gamesLost}. View standings &rarr;
        </Link>
      )}
    </div>
  );
}

// The round's best player: their photo, or the club's crest when the photo is missing or fails, or a silhouette without either.
function StandoutImage({ imageUrl, crestUrl }) {
  const [failedUrl, setFailedUrl] = useState(null);
  if (imageUrl && failedUrl !== imageUrl) {
    return <RevealImage src={sizedImageUrl(imageUrl, PORTRAIT_WIDTH)} className="h-16 w-12 shrink-0 object-contain sm:h-20 sm:w-16" onError={() => setFailedUrl(imageUrl)} />;
  }
  return (
    <Crest
      url={crestUrl}
      className="size-10 shrink-0 sm:size-12"
      fallback={<span className="relative h-16 w-12 shrink-0 sm:h-20 sm:w-16"><Silhouette /></span>}
    />
  );
}

function RoundHigh({ seasonCode, record, label, games, crestUrl, featured = false }) {
  if (record?.value == null) return null;
  const game = games.find(entry => entry.gameCode === record.gameCode);
  const team = [game?.localTeam, game?.roadTeam].find(entry => entry?.clubCode === record.clubCode);
  const opponent = team && (team === game.localTeam ? game.roadTeam : game.localTeam);
  const name = displayName(record.playerName ?? record.personKey);
  const to = `${gamePath(seasonCode, game ?? record)}?tab=box-score`;
  const club = team ? shortTeamName(team) : record.clubName ?? record.clubCode;
  const against = opponent ? shortTeamName(opponent) : record.opponentTvCode;
  if (featured) {
    return (
      <Link to={to} data-testid="round-standout" className="group mb-2 flex items-center gap-3 rounded-field border-l-3 border-primary bg-base-200 p-3 sm:gap-4">
        <StandoutImage imageUrl={record.playerImageUrl} crestUrl={team?.crestUrl ?? crestUrl} />
        <div className="min-w-0 flex-1">
          <p className="round-high-label text-xs font-bold text-(--primary-text)">Highest Performance Index Rating</p>
          <p className="mt-1 text-lg leading-tight font-bold wrap-anywhere">{name}</p>
          <p className="muted mt-1 text-xs">{club}{against && ` vs ${against}`}</p>
        </div>
        <div className="shrink-0 text-right">
          <p className="font-display text-3xl font-bold"><span className="round-value">{Number(record.value)}</span> PIR</p>
          <span className="text-xs font-semibold group-hover:underline">Box score &rarr;</span>
        </div>
      </Link>
    );
  }
  return (
    <Link to={to} className="group grid flex-1 grid-cols-[4.5rem_1fr_auto_auto] items-center gap-2 border-b border-base-300 py-2 text-sm last:border-0 sm:grid-cols-[5rem_1fr_auto_5rem]">
      <span className="muted text-xs font-semibold">{label}</span>
      <span className="flex min-w-0 items-center gap-2">
        <Headshot imageUrl={record.playerImageUrl} />
        <span className="min-w-0 font-semibold wrap-anywhere group-hover:underline">
          {name}
          <span className="muted ml-1 text-xs font-normal">{record.clubTvCode ?? record.clubCode}</span>
        </span>
      </span>
      <span className="round-value font-display text-xl font-bold tabular-nums">{Number(record.value)}</span>
      <span className="muted text-right text-xs"><span className="max-sm:sr-only">Box score</span> &rarr;</span>
    </Link>
  );
}

export default function RoundInReview() {
  const { seasonCode } = useParams();
  const playedQuery = useQuery(recentGamesOptions(seasonCode));
  const nextQuery = useQuery(upcomingGamesOptions(seasonCode));
  const games = playedQuery.data?.games ?? [];
  const round = playedQuery.isSuccess && nextQuery.isSuccess ? finishedRound(games[0], nextQuery.data.games?.[0]) : null;
  const race = useQuery(raceOptions(seasonCode, "RS"));
  // Every club's crest, from the standings Home already loads: the round's best game can be older than the latest ten.
  const standingsQuery = useQuery(homeStandingsOptions(seasonCode, "RS"));

  const highsQuery = useQuery({
    queryKey: ["season-highs", seasonCode, round?.phaseCode, round?.roundNumber],
    queryFn: () => getSeasonHighs(seasonCode, { phase: round.phaseCode, round: round.roundNumber }),
    enabled: round != null,
  });
  // The round's own name ("Round 14", "Game 2"), from the phase's rounds (the request the Games page and Home's header make).
  const roundsQuery = useQuery({
    queryKey: ["rounds", seasonCode, round?.phaseCode],
    queryFn: () => getRounds(seasonCode, round.phaseCode),
    enabled: round != null,
  });
  const format = useSeasonFormat(seasonCode).data;

  if (playedQuery.isError || nextQuery.isError || (playedQuery.isSuccess && nextQuery.isSuccess && !round)) return null;

  const stage = format?.stages.find((entry) => entry.code === round?.phaseCode) ?? null;
  const roundName = roundsQuery.data?.rounds?.find((entry) => entry.number === round?.roundNumber)?.name ?? (round ? `Round ${round.roundNumber}` : "");
  const records = new Map((highsQuery.data?.cards ?? []).map((entry) => [entry.metric, entry.record]));

  const pir = records.get("pir");
  const pirCrestUrl = standingsQuery.data?.standings?.find((entry) => entry.clubCode === pir?.clubCode)?.crestUrl;
  return (
    <WidgetPanel
      compact
      title="Round in review"
      trailing={round && <span className="muted text-sm font-semibold">{stageRoundLabel(stage, roundName)}</span>}
      isLoading={playedQuery.isLoading || nextQuery.isLoading || highsQuery.isLoading}
      isError={highsQuery.isError}
      onRetry={() => highsQuery.refetch()}
      isEmpty={highsQuery.isSuccess && !pir && HIGHS.every(card => !records.get(card.metric))}
      emptyMessage="No box scores for this round yet."
      skeleton={<HighlightRowsSkeleton />}
    >
      <div role="group" aria-label="Round in review" className="flex flex-1 flex-col">
        {round?.phaseCode === "RS" && (
          <RoundMovement seasonCode={seasonCode} games={games} rounds={race.data?.rounds} roundNumber={round.roundNumber} />
        )}
        <RoundHigh featured seasonCode={seasonCode} games={games} record={pir} crestUrl={pirCrestUrl} />
        {HIGHS.map(({ metric, label }) => (
          <RoundHigh key={metric} label={label} seasonCode={seasonCode} games={games} record={records.get(metric)} />
        ))}
      </div>
    </WidgetPanel>
  );
}
