import { Link } from "react-router";
import IconChevronRight from "@tabler/icons-react/dist/esm/icons/IconChevronRight.mjs";
import Crest from "../lib/Crest";
import { formatShortDate, formatTimeOfDay } from "../lib/format";
import { useCompactScore } from "../live/useFixtureScores";

function Club({ team, standing }) {
  return (
    <span className="team">
      <Crest url={team.crestUrl} animate={false} keepSlot className="logo" />
      <b>
        {team.abbreviatedName ?? team.short ?? team.name ?? team.clubCode}
        {standing && <small>#{standing.position} · {standing.gamesWon}–{standing.gamesLost}</small>}
      </b>
    </span>
  );
}

// Keep the game and Compare as separate links. Only the game subscribes to a visible score.
export default function PostseasonGame({ game, season, scores, clubs, featured = false, grouped = false, large = false }) {
  const fixture = useCompactScore(game, season, scores);
  const { points, status, tip, link } = fixture;
  const home = game.localTeam.clubCode;
  const away = game.roadTeam.clubCode;
  const live = status?.startsWith("Live");
  const compare = "/" + season + "/compare?view=teams&teamA=" + encodeURIComponent(home) + "&teamB=" + encodeURIComponent(away) + "&game=" + game.gameCode;
  const team = (code, fallback) => <Club team={clubs?.get(code)?.team ?? fallback} standing={featured && clubs?.get(code)?.basic} />;
  const displayTime = !status || status === "Pregame";
  const label = status === "Final" && !grouped ? "Final · " + formatShortDate(tip) : status ?? (grouped ? null : formatShortDate(tip));
  return (
    <>
      <div className={"event" + (large || featured ? " large" : "") + (live ? " scoring" : "")}>
        <Link {...link} className="event-body">
          {team(home, game.localTeam)}
          <span className="numbers">
            {label && <small className={live ? "playing" : ""}>{label}</small>}
            <strong key={points?.join("-")}>{points ? points.join(" - ") : displayTime ? formatTimeOfDay(tip) : null}</strong>
          </span>
          {team(away, game.roadTeam)}
        </Link>
        {!featured && <Link className="compare-link" to={compare}>Compare<span className="sr-only"> {home} and {away}</span><IconChevronRight size={16} /></Link>}
      </div>
      {featured && (
        <div className="lead-bottom">
          <Link to={link.to} state={link.state} onClick={link.onClick} className="action">
            {displayTime ? "Game preview" : "Game details"} <IconChevronRight size={16} />
          </Link>
          <Link className="action" to={compare}>Compare teams <IconChevronRight size={16} /></Link>
        </div>
      )}
    </>
  );
}
