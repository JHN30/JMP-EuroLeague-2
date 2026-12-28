import { useRef } from "react";
import { Link } from "react-router";
import { formatShortDate, formatSignedDecimal, formatSignedDiff, formatTimeOfDay } from "../lib/format";
import Panel from "../lib/Panel";
import ResultBadge from "../lib/ResultBadge";
import { useCompactScore } from "../live/useFixtureScores";
import { ClubCrest, StageRound } from "./FixtureMeta";
import { describeGame, opponentName, shortRound, summarizeResults } from "./teamGames";

const TONES = { win: "text-success", loss: "text-error" };
const OUTCOMES = { win: "Win", loss: "Loss", tie: "Tie" };
const RECENT_GAMES = 5;

// A step through a sequence. At its end the button stays focusable, so a keyboard user is not thrown back to the top of the page.
export function StepButton({ label, back = false, disabled, onClick }) {
  return (
    <button type="button" className="games-step touch-target" aria-label={label} aria-disabled={disabled} onClick={disabled ? undefined : onClick}>
      <span aria-hidden="true">{back ? "‹" : "›"}</span>
    </button>
  );
}

// The heading, the large figure and the line under it for the featured game. A live or provisional score is never given an outcome.
function featuredState(entry, fixture, isNext) {
  const { game, played, forfeit, score, outcome, margin } = entry;
  if (played) {
    const detail = [OUTCOMES[outcome], margin === null ? null : formatSignedDiff(margin)].filter(Boolean).join(" ");
    return {
      title: forfeit ? "Forfeit" : score ? "Final" : "Result pending",
      figure: score ?? "–",
      detail: detail || "Score unavailable",
      tone: TONES[outcome],
      action: score && !forfeit ? "Box score" : "Game details",
    };
  }
  if (game.status === "postponed") return { title: "Postponed", figure: "TBD", detail: "New date to be confirmed", action: "Game details" };
  if (fixture.status) {
    const live = fixture.status.startsWith("Live");
    return {
      title: live ? "Live" : "Game day",
      figure: fixture.points ? fixture.points.join("-") : formatTimeOfDay(fixture.tip),
      detail: live ? fixture.status.replace(/^Live · /, "") : fixture.status,
      tone: live ? "text-success" : undefined,
      action: live ? "Live game" : "Game details",
    };
  }
  return {
    title: isNext ? "Next game" : "Upcoming",
    figure: formatTimeOfDay(fixture.tip),
    detail: fixture.tip ? "Local time" : "Date to be confirmed",
    action: "Game preview",
  };
}

function Side({ team, home }) {
  return (
    <div className="featured-side">
      <ClubCrest team={team} header className="size-16 sm:size-20" />
      <strong>{opponentName(team)}</strong>
      <span className="muted text-sm">{home ? "Home" : "Away"}</span>
    </div>
  );
}

// `scores` is the live list that observes this game's link and score; `link` carries the return placement.
export function FeaturedGame({ entry, team, seasonCode, scores, link, isNext, meeting, reset, earlier, later, onChoose, scoreRef }) {
  const headingRef = useRef(null);
  const fixture = useCompactScore(entry.game, seasonCode, scores, team.clubCode);
  const { title, figure, detail, tone, action } = featuredState(entry, fixture, isNext);
  const { game, opponent, home } = entry;
  const spoken = `${opponentName(home ? team : opponent)} vs ${opponentName(home ? opponent : team)}`;

  return (
    <Panel as="section" aria-label="Featured game" className="featured-game p-4">
      <div className="games-head">
        <h2 ref={headingRef} tabIndex={-1} className={`panel-title outline-none ${title === "Live" ? "text-success" : ""}`}>{title}</h2>
        <div className="flex flex-wrap items-center gap-2">
          {reset ? (
            <button
              type="button"
              className="games-action touch-target"
              onClick={() => {
                onChoose(null);
                // The button goes away with the choice it undoes.
                headingRef.current?.focus({ preventScroll: true });
              }}
            >
              {reset}
            </button>
          ) : null}
          <StepButton back label="Earlier game" disabled={!earlier} onClick={() => onChoose(earlier.code)} />
          <StepButton label="Later game" disabled={!later} onClick={() => onChoose(later.code)} />
        </div>
      </div>
      <div ref={scoreRef} data-score-jump={entry.code} className="featured-duel">
        <p className="featured-when">
          <StageRound game={game} /> · {fixture.tip ? formatShortDate(fixture.tip) : "Date TBD"}
        </p>
        <Side team={team} home={home} />
        <div className="featured-score">
          <strong className="stat-value">
            {entry.score || fixture.points ? <span className="sr-only">{opponentName(team)} first, score </span> : null}
            {figure}
          </strong>
          <span className={`text-sm font-semibold ${tone ?? "muted"}`}>{detail}</span>
        </div>
        <Side team={opponent} home={!home} />
      </div>
      <div className="featured-foot">
        {meeting ? (
          <button type="button" className="games-action touch-target text-left" onClick={() => onChoose(meeting.entry.code)}>
            <span>
              <span className="font-medium">{meeting.label} · {shortRound(meeting.entry.game)}</span>{" "}
              <span className={`whitespace-nowrap ${TONES[meeting.entry.outcome] ?? ""}`}>
                {meeting.entry.score ?? (meeting.entry.game.status === "postponed" ? "Postponed" : formatShortDate(meeting.entry.game.scheduledAt))}
              </span>
            </span>
          </button>
        ) : null}
        <Link {...fixture.link} {...link} className="games-action touch-target ml-auto text-primary">
          {action} <span className="sr-only">for {spoken}</span> <span aria-hidden="true">→</span>
        </Link>
      </div>
    </Panel>
  );
}

// The latest results as buttons, oldest first. Each one shows its game in the featured panel.
export function RecentResults({ results, featuredCode, onChoose }) {
  const recent = results.slice(-RECENT_GAMES);
  const { record, average } = summarizeResults(recent);
  const facts = [record, average === null ? null : `${formatSignedDecimal(average)} average margin`].filter(Boolean);
  return (
    <Panel as="section" className="flex flex-col p-4">
      <div className="games-head">
        <h2 className="panel-title">{recent.length === RECENT_GAMES ? "Last five" : "Recent results"}</h2>
        <p className="muted text-sm font-semibold tabular-nums">{facts.join(" · ")}</p>
      </div>
      <ul className="recent-games" style={{ "--count": recent.length }}>
        {recent.map((entry) => (
          <li key={entry.code}>
            <button
              type="button"
              aria-label={`Show ${describeGame(entry)}`}
              aria-pressed={entry.code === featuredCode}
              onClick={(event) => onChoose(entry.code, event.currentTarget)}
            >
              <span className="muted text-xs font-semibold">{shortRound(entry.game)}</span>
              <ClubCrest team={entry.opponent} className="size-8 sm:size-9" />
              <ResultBadge won={entry.outcome === "win" ? true : entry.outcome === "loss" ? false : null} />
              <span className="stat-value text-lg whitespace-nowrap">{entry.score ?? "–"}</span>
              {entry.forfeit ? <span className="text-xs">Forfeit</span> : null}
            </button>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
