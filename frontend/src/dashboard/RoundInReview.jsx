import { useQuery } from "@tanstack/react-query";
import { m } from "motion/react";
import { Link, useParams } from "react-router";
import { getRounds, getSeasonGames, getSeasonHighs } from "../lib/api";
import LeaderPhoto from "../lib/LeaderPhoto";
import { cardHover, listContainer, listItem } from "../lib/motion";
import { gamePath } from "../lib/pagePaths";
import { displayName } from "../lib/playerName";
import { stageRoundLabel } from "../lib/seasonFormat";
import { useSeasonFormat } from "../lib/useSeasonFormat";
import { WidgetPanel } from "./Dashboard";
import { PlayerCardsSkeleton } from "./HomeSkeleton";

const MotionLink = m.create(Link);

// Player of the round first (the round's best PIR), then the familiar box-score stats.
const CARDS = [
  { metric: "pir", label: "Player of the round", unit: "PIR", featured: true },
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

function ReviewCard({ seasonCode, card, record }) {
  if (!record) {
    return (
      <div className="kpi-chip">
        <div className="kpi-chip-body">
          <span className="label">{card.label}</span>
          <span className="muted mt-1 text-sm">Not available.</span>
        </div>
      </div>
    );
  }
  const value = Number(record.value);
  return (
    <MotionLink
      to={gamePath(seasonCode, { gameCode: record.gameCode })}
      className={`kpi-chip kpi-chip-link${card.featured ? " kpi-chip-featured" : ""}`}
      data-testid={card.featured ? "player-of-the-round" : undefined}
      variants={listItem}
      {...cardHover}
    >
      <div className="kpi-chip-body">
        <span className="label">{card.label}</span>
        <span className="name">{displayName(record.playerName ?? record.personKey)}</span>
        <span className="club">{record.clubName ?? record.clubCode}</span>
        <span className="value">{Number.isFinite(value) ? value : "–"}</span>
        <span className="muted text-xs">{[card.unit, record.opponentTvCode && `vs ${record.opponentTvCode}`].filter(Boolean).join(" · ")}</span>
      </div>
      <LeaderPhoto imageUrl={record.playerImageUrl} />
    </MotionLink>
  );
}

// The newest finished round's best single games: Player of the round by PIR, then points, rebounds and assists. Each card opens
// the game. Nothing until a round is finished.
export default function RoundInReview() {
  const { seasonCode } = useParams();
  // The requests Latest scores and Upcoming games already make, so the round costs no extra games request.
  const playedQuery = useQuery({
    queryKey: ["games", seasonCode, "played", "desc", "cards"],
    queryFn: () => getSeasonGames(seasonCode, { status: "played", order: "desc", limit: 10, cards: true }),
  });
  const nextQuery = useQuery({
    queryKey: ["games", seasonCode, "scheduled", "asc"],
    queryFn: () => getSeasonGames(seasonCode, { status: "scheduled", order: "asc", limit: 10 }),
  });
  const round = playedQuery.isSuccess && nextQuery.isSuccess ? finishedRound(playedQuery.data.games?.[0], nextQuery.data.games?.[0]) : null;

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

  return (
    <WidgetPanel
      kicker={round ? stageRoundLabel(stage, roundName).toUpperCase() : "ROUND"}
      compact
      title="Round in review"
      isLoading={playedQuery.isLoading || nextQuery.isLoading || highsQuery.isLoading}
      isError={highsQuery.isError}
      onRetry={() => highsQuery.refetch()}
      isEmpty={highsQuery.isSuccess && CARDS.every((card) => !records.get(card.metric))}
      emptyMessage="No box scores for this round yet."
      skeleton={<PlayerCardsSkeleton labels={CARDS.map((card) => card.label)} />}
    >
      <m.div className="leaders-row home-chips" role="group" aria-label="Round in review" variants={listContainer} initial="hidden" animate="show">
        {CARDS.map((card) => <ReviewCard key={card.metric} seasonCode={seasonCode} card={card} record={records.get(card.metric)} />)}
      </m.div>
    </WidgetPanel>
  );
}
