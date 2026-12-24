import { IconStarFilled } from "@tabler/icons-react";
import { m } from "motion/react";
import { Link } from "react-router";
import { shortTeamName } from "../games/gameUtils";
import Crest from "../lib/Crest";
import { isForfeit } from "../lib/forfeit";
import { formatDate, formatTimeOfDay } from "../lib/format";
import { cardHover, listItem } from "../lib/motion";
import { useFixtureScore } from "../live/useFixtureScores";
import { ordinal } from "../teams/teamLeague";
import FormBars from "./FormBars";

const MotionLink = m.create(Link);

function FaceOffTeam({ team, entry, showPosition }) {
  const position = showPosition ? entry?.basic?.position : null;
  return (
    <div className="face-off-team">
      <Crest url={team?.crestUrl} className="size-11" keepSlot animate={false} />
      <strong>{shortTeamName(team)}</strong>
      {entry?.basic && (
        <span className="face-off-record">
          {position != null && `${ordinal(position)} · `}{entry.basic.gamesWon}-{entry.basic.gamesLost}
        </span>
      )}
      <FormBars entry={entry} letters />
    </div>
  );
}

function FaceOffCenter({ points, status, tip }) {
  if (points) {
    return (
      <span className="face-off-center" role="img" aria-label={`Score ${points[0]} to ${points[1]}`}>
        <span className="score">{points[0]}</span> : <span className="score">{points[1]}</span>
      </span>
    );
  }
  if (status) return <span className="face-off-center" aria-hidden="true">vs</span>;
  return <time className="face-off-center" dateTime={tip ?? undefined}>{formatTimeOfDay(tip)}</time>;
}

export default function UpcomingCard({ game, scores, expanded, standingByClubCode, seasonCode, featuredReason, showPosition, round, footer, className }) {
  const { view, tip, link, status } = useFixtureScore(game, seasonCode, scores, expanded);
  const label = game.played ? (isForfeit(game) ? "Forfeit" : "Final") : status;
  const points = game.played ? [game.localScore ?? "-", game.roadScore ?? "-"] : status && view?.score;
  const side = team => <FaceOffTeam team={team} entry={standingByClubCode.get(team?.clubCode)} showPosition={showPosition} />;
  return (
    <MotionLink {...link} className={`match-card face-off ${featuredReason ? "match-card-featured" : ""} ${className}`}
      data-testid={featuredReason ? "game-of-the-round" : undefined} variants={listItem} {...cardHover}
    >
      <div className="match-card-head">
        {!(featuredReason && label) && <span>{round && `${round} · `}{formatDate(tip)}</span>}
        {featuredReason && (
          <span className="match-card-featured-label" title={`Game of the round: ${featuredReason}`}>
            <IconStarFilled size={13} aria-hidden="true" />
            <span aria-hidden="true">Top game</span>
            <span className="sr-only">Game of the round: {featuredReason}</span>
          </span>
        )}
        {label && <span className={label.startsWith("Live") ? "face-off-live" : "font-bold"}>{label}</span>}
      </div>
      <div className="face-off-pair">
        {side(game.localTeam)}
        <FaceOffCenter points={points} status={label} tip={tip} />
        {side(game.roadTeam)}
      </div>
      {footer}
    </MotionLink>
  );
}
