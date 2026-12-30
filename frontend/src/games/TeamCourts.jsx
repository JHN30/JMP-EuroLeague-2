import { useId } from "react";
import Crest from "../lib/Crest";
import { formatCount, formatDecimal, formatMissing, formatPercentage } from "../lib/format";
import HeaderTip from "../lib/HeaderTip";
import HeatmapLegend from "../lib/HeatmapLegend";
import ShootingCourt from "../lib/ShootingCourt";
import ShootingLegend from "../lib/ShootingLegend";
import { countWithoutLocation, isThreePointer } from "../lib/shotZones";
import { displayName } from "../lib/playerName";
import { paintPoints, shootingPercentage, shortTeamName, teamName } from "./gameUtils";

const isMade = (shot) => shot.actionCode.endsWith("M");
const attempts = (count) => `${formatCount(count)} ${count === 1 ? "attempt" : "attempts"}`;

function Rate({ label, note, made, attempted, missing = null }) {
  const known = missing === null;
  return (
    <div>
      <dt>
        <span className="micro-label">{label}</span>
        {note ? <span className="court-stat-note">{note}</span> : null}
      </dt>
      <dd>
        <span className="stat-value">{known ? formatPercentage(shootingPercentage(made, attempted)) : formatMissing(null)}</span>
        <span className="court-stat-count">
          {!known ? missing : Number(attempted) > 0 ? `${formatCount(made)}-${formatCount(attempted)}` : "No attempts"}
        </span>
      </dd>
    </div>
  );
}

const READY = { status: "ready" };

// Why a side's court is empty, or null when there is something to draw.
function emptyReason({ hasData, shots, markers, unlocated, mode }) {
  if (!hasData) return "No shot data recorded for this side.";
  if (shots.length === 0) return "No attempts match these filters.";
  if (mode === "map" && markers.length === 0) return "No markers match this result.";
  if (unlocated === (mode === "map" ? markers : shots).length) return "These attempts have no recorded location.";
  return null;
}

function TeamCourt({ team, teams, state, shots, markers, hasData, mode, freeThrows, freeThrowsTip, freeThrowsNote, freeThrowsStatus, playerList, scale, perGame, picker }) {
  const headingId = useId();
  const made = shots.filter(isMade);
  const threes = shots.filter(isThreePointer);
  const madeThrees = threes.filter(isMade).length;
  const effectiveFg = shots.length === 0 ? null : ((made.length + 0.5 * madeThrees) / shots.length) * 100;
  const paint = paintPoints(shots, team?.clubCode);
  const drawn = mode === "map" ? markers : shots;
  const unlocated = countWithoutLocation(drawn);
  const located = drawn.length - unlocated;
  const ready = state.status === "ready";
  const empty = ready ? emptyReason({ hasData, shots, markers, unlocated, mode }) : null;
  const shotsMissing = ready ? null : { loading: "Loading", error: "Unavailable" }[state.status];
  const freeThrowsMissing = freeThrows ? null : { loading: "Loading", error: "Unavailable", ready: "Not recorded" }[freeThrowsStatus];

  return (
    <section className="team-court" aria-labelledby={headingId}>
      <div className="team-court-head">
        <div className={`flex min-w-0 items-center gap-2${picker ? " court-picker" : ""}`}>
          {picker ? null : <Crest url={team?.crestUrl} className="size-7 flex-none" animate={false} />}
          <h3 id={headingId} className={picker ? "sr-only" : "font-semibold wrap-anywhere"}>
            <span aria-hidden="true">{shortTeamName(team)}</span>
            <span className="sr-only">{teamName(team)}</span>
          </h3>
          {picker}
        </div>
        <dl className="court-extra">
          <div>
            <dt>
              <HeaderTip tip="Effective field-goal percentage: a made three counts as one and a half makes">eFG%</HeaderTip>
            </dt>
            <dd>{formatPercentage(effectiveFg)}</dd>
          </div>
          <div>
            <dt>
              <HeaderTip tip="Points from made shots in the restricted area and the paint">{perGame ? "Paint pts/game" : "Paint pts"}</HeaderTip>
            </dt>
            <dd>{perGame && paint !== null ? formatDecimal(paint * scale, 1) : formatCount(paint)}</dd>
          </div>
        </dl>
      </div>
      {playerList ? (
        <div className="court-player">
          <select
            aria-label={`${shortTeamName(team)} player`}
            className="select select-bordered select-sm touch-target"
            value={playerList.value}
            onChange={(event) => playerList.onChange(event.target.value)}
          >
            <option value="all">All players</option>
            {playerList.players.map(([code, player]) => (
              <option key={code} value={code}>
                {displayName(player.name)}
              </option>
            ))}
          </select>
        </div>
      ) : null}
      <dl className="court-stats">
        <Rate label="2PT" made={made.length - madeThrees} attempted={shots.length - threes.length} missing={shotsMissing} />
        <Rate label="3PT" made={madeThrees} attempted={threes.length} missing={shotsMissing} />
        {freeThrowsNote ? (
          <Rate
            label={<HeaderTip tip={freeThrowsTip}>FT</HeaderTip>}
            note={freeThrowsNote}
            made={freeThrows?.made}
            attempted={freeThrows?.attempted}
            missing={freeThrowsMissing}
          />
        ) : null}
      </dl>
      <div className="relative">
        <ShootingCourt
          shots={drawn}
          teams={teams}
          mode={mode === "map" ? "markers" : "heatmap"}
          maxWidth="100%"
          compactBelow={340}
          ariaLabel={
            mode === "map"
              ? `Shot chart, ${teamName(team)}: ${formatCount(located)} ${located === 1 ? "marker" : "markers"} plotted`
              : `Shooting zones, ${teamName(team)}: ${attempts(located)} with a location`
          }
        />
        {empty ? <p className="team-court-empty">{empty}</p> : null}
        {state.status === "loading" ? <p role="status" className="team-court-empty">{state.message}</p> : null}
        {state.status === "error" ? (
          <div role="alert" className="team-court-empty">
            <p>{state.message}</p>
            <button type="button" className="btn btn-sm touch-target mt-2" onClick={state.retry}>
              Retry
            </button>
          </div>
        ) : null}
      </div>
      <p className="muted text-center text-xs">
        {unlocated > 0 && !empty ? `${attempts(unlocated)} without a recorded location ${unlocated === 1 ? "isn't" : "aren't"} drawn.` : null}
      </p>
    </section>
  );
}

// The two sides' courts under one legend. `shots` are the ones the rates count and `markers` the ones the shot map
// draws: the result filter only thins the markers. `freeThrows(index)` is a side's box-score total and `freeThrowsState`
// ({ status, retrying, retry }) says where that request stands, so a failed one leaves both courts in place.
// `freeThrowsNote` names what they cover, since no filter reaches them; without it they are left out. `countScale` multiplies
// each side's paint points, `roadState` says where the road side's shots stand, and a side's `sidePickers` stands where its name
// would. `playerLists`, one per side, adds a choice of player over each court.
export default function TeamCourts({ teams, allShots, shots, markers, mode, context, result, freeThrows, freeThrowsTip, freeThrowsNote, freeThrowsState, playerLists = null, countScale, roadState, sidePickers }) {
  const perGame = countScale.some((scale) => scale !== 1);
  const ofTeam = (list, team) => list.filter((shot) => shot.clubCode === team?.clubCode);
  return (
    <div className="team-shooting-courts panel">
      <div className="court-key">
        {mode === "map" ? <ShootingLegend teams={teams} /> : <HeatmapLegend />}
        {mode === "map" && result !== "all" && context === "all" ? <p className="muted">Percentages and tables still count makes and misses.</p> : null}
        {context !== "all" ? <p className="muted">Play context is recorded on made shots only, so misses are left out and FG% reads 100%.</p> : null}
        {freeThrowsState.status === "error" ? (
          <div role="alert" className="flex flex-wrap items-center gap-2">
            <span>Could not load free throws.</span>
            <button
              type="button"
              className="btn btn-sm touch-target"
              aria-disabled={freeThrowsState.retrying || undefined}
              onClick={() => {
                if (!freeThrowsState.retrying) freeThrowsState.retry();
              }}
            >
              {freeThrowsState.retrying ? "Retrying" : "Retry"}
            </button>
          </div>
        ) : null}
      </div>
      <div className={`team-courts${playerLists ? " has-players" : ""}`}>
        {teams.map((team, index) => (
          <TeamCourt
            key={team?.clubCode ?? index}
            team={team}
            teams={teams}
            state={index === 1 ? roadState : READY}
            shots={ofTeam(shots, team)}
            markers={ofTeam(markers, team)}
            hasData={ofTeam(allShots, team).length > 0}
            mode={mode}
            freeThrows={freeThrows(index)}
            freeThrowsTip={freeThrowsTip}
            freeThrowsNote={freeThrowsNote}
            freeThrowsStatus={freeThrowsState.status}
            playerList={playerLists?.[index]}
            scale={countScale[index]}
            perGame={perGame}
            picker={sidePickers[index]}
          />
        ))}
      </div>
    </div>
  );
}
