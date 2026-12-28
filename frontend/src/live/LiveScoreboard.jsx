import { useId, useRef } from "react";
import { IconArrowsVertical, IconInfoCircle, IconMaximize, IconMinimize } from "@tabler/icons-react";
import { Link } from "react-router";
import Crest from "../lib/Crest";
import { formatDate } from "../lib/format";
import { teamPath } from "../lib/pagePaths";
import { ScoreGain } from "./components/ScoreGain";
import { gameSituation } from "./fixtureStatus";
import { describe, playerName } from "./lib/events";
import { gameStatus } from "./lib/moments";
import { PENALTY_FOULS, periodColumns, periodFouls, periodPlayed, timeoutLimit, timeoutsLeft } from "./lib/quarters";
import { currentRun, lastScoringPlay, RUN_POINTS, settledBox } from "./lib/scoring";
import { gameCodes, tvCode } from "./lib/teams";
import PinnedScore from "./PinnedScore";
import "./dashboard.css";

export function FeedNotice({ notes }) {
  return notes.length > 0 && <p role="status" className="feed-notice text-xs text-warning">{notes.join(" ")}</p>;
}

function PeriodTerms({ period }) {
  const id = useId();
  return (
    <>
      <button type="button" className="terms-trigger" popoverTarget={id} aria-label="Explain TOT, FLS and TOUT">
        <IconInfoCircle size={16} aria-hidden />
      </button>
      <div id={id} popover="auto" role="note" className="terms">
        <dl>
          <dt>TOT</dt>
          <dd>Total points.</dd>
          <dt>FLS</dt>
          <dd>
            Team fouls this quarter. Overtime adds to the fourth quarter. From {PENALTY_FOULS}, highlighted, the club is in
            the penalty and further fouls give free throws.
          </dd>
          <dt>TOUT</dt>
          <dd>Timeouts left out of those allowed: 2 in the first half, 3 in the second and 1 in each overtime.
            {period === "Q4" && " At most 2 can be used in the last two minutes."}</dd>
        </dl>
        <p>A dash means the figure is not confirmed yet.</p>
      </div>
    </>
  );
}

function Periods({ game, codes, synced }) {
  const { box, period } = settledBox(game);
  if (!box || box.length !== 2) return null;
  const columns = periodColumns(box);
  const teams = [game.sides?.homeCode, game.sides?.awayCode];
  const plays = game.data.playbyplay?.plays;
  const counted = synced && game.period && teams.every(Boolean);
  const fouls = counted && periodFouls(plays, teams, game.period);
  const left = counted && timeoutsLeft(plays, teams, game.period, game.clock);
  return (
    <div className="periods">
      <div className="period-table">
        <PeriodTerms period={game.period} />
        <table aria-label="Score by period">
          <thead>
            <tr>
              <th scope="col">
                <span className="sr-only">Team</span>
              </th>
              {columns.map(c => (
                <th scope="col" key={c.key}>
                  {c.label}
                </th>
              ))}
              <th scope="col" aria-label="Total points" title="Total points">TOT</th>
              <th scope="col" aria-label="Team fouls" title="Team fouls">
                FLS
              </th>
              <th scope="col" aria-label="Timeouts left" title="Timeouts left">
                TOUT
              </th>
            </tr>
          </thead>
          <tbody>
            {codes.map((code, i) => (
              <tr key={i}>
                <th scope="row" className={i ? "cyan" : "orange"}>
                  {code}
                </th>
                {columns.map(c => (
                  <td key={c.key}>{periodPlayed(box, c.key, c.n, period) ? (box[i].quarters[c.key] ?? "–") : "–"}</td>
                ))}
                <td>
                  <b>{game.score[i]}</b>
                </td>
                <td>
                  {counted && fouls[i] >= PENALTY_FOULS ? (
                    <span className="penalty" title="In the penalty">{fouls[i]}<span className="sr-only"> in the penalty</span></span>
                  ) : counted ? fouls[i] : "–"}
                </td>
                <td>{counted ? `${left[i]}/${timeoutLimit(game.period)}` : "–"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// Shown under the full score on a stacked dashboard, where the play feed starts further down the page.
function LatestBasket({ game, last, synced }) {
  if (!last?.player || game.partial || game.playsLate) return null;
  return (
    <p className="last-basket">
      {synced ? (
        <>
          <b>{tvCode(game.sides, last.team)} {playerName(last.player)}</b> · {describe(last).title} · <span className="whitespace-nowrap">{last.period} {last.clock}</span>
        </>
      ) : "Latest basket updating"}
    </p>
  );
}

// The score of a game in play. The Dashboard shows it in full. `compact` is the header over the other seven views, whose
// panels carry their own notes, so there `notes` only reach the pinned bar.
export function LiveScoreboard({ game, fixture, season, plays, title, views, back, notes, compact, fit, expand, focused, small }) {
  const board = useRef(null);
  const codes = gameCodes(game);
  const teams = [fixture.localTeam, fixture.roadTeam];
  const round = fixture.roundName || (fixture.roundNumber != null ? `Round ${fixture.roundNumber}` : "");
  const last = lastScoringPlay(plays);
  const synced = !game.partial && !game.playsLate && last?.score.every((value, i) => value === game.score[i]);
  const run = synced && currentRun(plays);
  const status = synced && gameStatus(game.phase, game.data.header, plays);
  function team(i) {
    const club = teams[i];
    const name = club?.abbreviatedName || club?.name || codes[i];
    const body = (
      <>
        <Crest
          header
          eager
          animate={false}
          url={club?.crestUrl}
          fallback={
            <b aria-hidden="true" className="crest-code">
              {codes[i]}
            </b>
          }
        />
        <span>{i ? "Away" : "Home"}</span>
        <b>{name}</b>
        <ScoreGain key={game.key} score={game.score} side={i} />
      </>
    );
    return club?.clubCode ? <Link className="club" to={teamPath(season, club)}>{body}</Link> : <div className="club">{body}</div>;
  }
  return (
    <>
      <PinnedScore board={board} game={fixture} view={game} replay={game.mode === "playback"} warning={notes.join(" ")}
        title={title} wide={compact} />
      <section ref={board} className="panel scoreboard" aria-label="Game scoreboard" tabIndex={-1}>
        <h1 className="sr-only">
          {codes[0]} vs {codes[1]}
        </h1>
        <div className="score-head">
          {compact && back}
          <h2>{title}</h2>
          <strong>{game.mode === "playback" ? "Replay" : "Live"}</strong>
          {status && <b className={"state-" + status.tone}>{status.label}</b>}
          <span>{round}{fixture.scheduledAt && <span className="date">{round && " · "}{formatDate(fixture.scheduledAt)}</span>}</span>
          <div className="views">{views}</div>
          {!compact && document.fullscreenEnabled && (
            <button type="button" className="maximize" aria-label={focused ? "Exit focus view" : "Focus view"} onClick={expand}>
              {focused ? <IconMinimize size={18} /> : <IconMaximize size={18} />}
            </button>
          )}
        </div>
        <div className="matchup">
          {team(0)}
          <div className="scoreline">
            <strong aria-live="polite" aria-atomic="true" className={Math.max(...game.score) > 99 ? "three-digits" : undefined}>
              {game.score[0]}
              <i>–</i>
              {game.score[1]}
            </strong>
            <div>{gameSituation(game)}</div>
            {!compact && run?.points >= RUN_POINTS && (
              <b className={run.side ? "cyan" : "orange"}>
                {codes[run.side]} {run.points}–0 run
              </b>
            )}
          </div>
          {team(1)}
        </div>
        <Periods game={game} codes={codes} synced={synced} />
        {!compact && <FeedNotice notes={notes} />}
        {small && <LatestBasket game={game} last={last} synced={synced} />}
        {!compact && (
          <div className="arena">
            {back}
            <span>{game.data.header?.venue}</span>
            {!focused && (
              <button type="button" onClick={fit}>
                <IconArrowsVertical size={16} aria-hidden /> Fit window
              </button>
            )}
          </div>
        )}
      </section>
    </>
  );
}
