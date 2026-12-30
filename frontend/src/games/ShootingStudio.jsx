import "./shooting.css";
import { useRef, useState } from "react";
import EmptyText from "../lib/EmptyText";
import { formatPeriod } from "../lib/format";
import { TabPanel } from "../lib/TabStrip";
import { stickyBottomOf } from "../standings/raceSizing";
import { periodNumberForMinute } from "./gameUtils";
import { PLAY_CONTEXT_FILTERS, RESULT_FILTERS, SHOT_TYPE_FILTERS } from "./shootingControls";
import { PlayContextComparison, PlayerShooting, ShootingByQuarter } from "./ShootingTables";
import TeamCourts from "./TeamCourts";
import TeamShootingControls from "./TeamShootingControls";
import ZoneComparison from "./ZoneComparison";

const FT_TIP = "Free throws come from the box score: the whole game, for the team or the chosen player. The period, shot and play-context filters don't apply to them";

// The Shooting tab of the game, team and player pages: one control bar, two level courts and the tables under them (shooting.css).
// The result filter only picks the markers, so every rate still counts makes and misses.
// - `freeThrows(teamIndex)` returns a side's { made, attempted } (or null) in place of the box score's, with `freeThrowsTip` and
//   `freeThrowsNote` saying where they come from and what they cover, and `freeThrowsState` ({ status, retrying, retry }) where
//   their request stands. Without a note (the player page, whose shots come without free throws) the courts leave them out.
// - `playerFilters` adds each team's own choice of player over its court; `playerTableTeams` lists the sides (0 home, 1 away)
//   that get a player table.
// - `countScale` multiplies each side's paint points and play-context counts (the player page shows them per game).
// - `roadState` ({ status, message, retry }) is where the road side's shots stand when they load after the local side's: until
//   they are "ready" its court says so and its figures are dashes, and the rest of the studio keeps working.
// - `sidePickers` replaces a side's name over its court; `initialPresentation` is the presentation it opens on.
export default function ShootingStudio({
  shots,
  localTeam,
  roadTeam,
  boxScore,
  freeThrows = null,
  freeThrowsTip = FT_TIP,
  playerFilters: hasPlayerFilters = false,
  playerTableTeams = [0, 1],
  initialPresentation = "map",
  countScale = [1, 1],
  title,
  subtitle = null,
  freeThrowsNote = null,
  freeThrowsState = { status: "ready" },
  roadState = { status: "ready" },
  sidePickers = [null, null],
  emptyText = "Shot data isn't available for this game yet.",
}) {
  const [presentationMode, setPresentationMode] = useState(initialPresentation);
  // One player filter per team, home first: each one narrows only its own team's court and tables.
  const [playerFilters, setPlayerFilters] = useState(["all", "all"]);
  const [shotTypeFilter, setShotTypeFilter] = useState("all");
  const [periodFilter, setPeriodFilter] = useState("all");
  const [resultFilter, setResultFilter] = useState("all");
  const [contextFilter, setContextFilter] = useState("all");
  const [quarterPlaying, setQuarterPlaying] = useState(false);
  const barRef = useRef(null);

  if (shots.length === 0) {
    return <EmptyText>{emptyText}</EmptyText>;
  }

  function changeFilter(setter) {
    return (value) => {
      setQuarterPlaying(false);
      setter(value);
    };
  }

  const players = [...new Map(shots.map((shot) => [shot.personCode, { name: shot.playerName, clubCode: shot.clubCode }])).entries()].filter(
    ([code]) => code,
  );
  const teams = [localTeam, roadTeam];
  // The players in two lists, one per team, each with its own choice (back to everyone when that player isn't there).
  const playerGroups = teams.map((team, index) => {
    const teamPlayers = players.filter(([, player]) => player.clubCode === team?.clubCode);
    const filter = teamPlayers.some(([code]) => code === playerFilters[index]) ? playerFilters[index] : "all";
    return { team, players: teamPlayers, filter };
  });
  const playerFilterFor = (clubCode) => playerGroups.find(({ team }) => team?.clubCode === clubCode)?.filter ?? "all";
  const playerTest = (shot) => {
    const filter = playerFilterFor(shot.clubCode);
    return filter === "all" || shot.personCode === filter;
  };
  function changePlayerFilter(index, code) {
    changeFilter(setPlayerFilters)((current) => current.map((filter, other) => (other === index ? code : filter)));
  }

  // The chosen period stays among them when a side's new shots have none in it (an overtime only the last rival played), so
  // the filter that empties the courts can be seen and undone.
  const periodNumbers = [
    ...new Set([...shots.map((shot) => periodNumberForMinute(shot.minute)), ...(periodFilter === "all" ? [] : [Number(periodFilter)])]),
  ].sort((a, b) => a - b);
  const periodOptions = ["all", ...periodNumbers.map(String)];
  // Shot type and result only make sense on the shot map: a heatmap of misses is all 0% and of makes all 100%, and the
  // zones already separate twos from threes. Their selects are hidden on the zones, so they must not filter there either.
  const showsShotFilters = presentationMode === "map";
  const shotTypeTest = showsShotFilters ? SHOT_TYPE_FILTERS.find((filter) => filter.key === shotTypeFilter)?.test ?? (() => true) : () => true;
  const resultTest = showsShotFilters ? RESULT_FILTERS.find((filter) => filter.key === resultFilter)?.test ?? (() => true) : () => true;
  const contextTest = PLAY_CONTEXT_FILTERS.find((filter) => filter.key === contextFilter)?.test ?? (() => true);

  // The tables under the zones: the filters, but never the result (a table of makes is all 100%) and never their own
  // dimension, so the quarter table shows every quarter, the play-context table every context and the player table everyone.
  const tableShots = ({ player = true, period = true, context = true }) =>
    shots.filter((shot) => {
      if (player && !playerTest(shot)) return false;
      if (!shotTypeTest(shot)) return false;
      if (period && periodFilter !== "all" && String(periodNumberForMinute(shot.minute)) !== periodFilter) return false;
      if (context && !contextTest(shot)) return false;
      return true;
    });

  // Free throws for the court header, from the box score: the team's chosen player's, else the team's.
  const freeThrowsFor = (team) => {
    const side = team === localTeam ? "local" : "road";
    const filter = playerFilterFor(team?.clubCode);
    if (freeThrows) return freeThrows(side === "local" ? 0 : 1);
    const row =
      filter === "all"
        ? boxScore?.teamStats.find((stat) => stat.side === side && stat.statsKind === "total")
        : boxScore?.playerStats.find((stat) => stat.side === side && stat.personKey === filter);
    if (filter !== "all" && !row) return { made: 0, attempted: 0 };
    return row?.freeThrowsAttempted == null ? null : { made: row.freeThrowsMade, attempted: row.freeThrowsAttempted };
  };

  // A name in the player table picks that player in its team's list and brings the courts into view, below the control
  // bar where it sticks.
  function selectPlayer(teamIndex, code) {
    changePlayerFilter(teamIndex, code);
    const courts = document.getElementById("shooting-presentation-panel");
    const bar = barRef.current;
    if (courts && bar) courts.style.scrollMarginTop = getComputedStyle(bar).position === "sticky" ? `${stickyBottomOf(bar) + 16}px` : "";
    if (courts) courts.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
  }

  const rateShots = tableShots({});
  const labelOf = (filters, key) => (key === "all" ? null : filters.find((filter) => filter.key === key)?.label);
  const clearFilters = () => {
    setQuarterPlaying(false);
    setPeriodFilter("all");
    setContextFilter("all");
    setShotTypeFilter("all");
    setResultFilter("all");
    setPlayerFilters(["all", "all"]);
  };
  return (
    <div className="team-shooting">
      <div className="team-shooting-title">
        <h2 className="panel-title">{title}</h2>
        {subtitle ? <p className="muted text-sm">{subtitle}</p> : null}
      </div>
      <TeamShootingControls
        mode={presentationMode}
        onModeChange={changeFilter(setPresentationMode)}
        periodOptions={periodOptions.filter((option) => option !== "0")}
        period={periodFilter}
        onPeriodChange={setPeriodFilter}
        playing={quarterPlaying}
        onPlayingChange={setQuarterPlaying}
        context={contextFilter}
        onContextChange={changeFilter(setContextFilter)}
        shotType={shotTypeFilter}
        onShotTypeChange={changeFilter(setShotTypeFilter)}
        result={resultFilter}
        onResultChange={changeFilter(setResultFilter)}
        onClear={clearFilters}
        playerChosen={playerGroups.some(({ filter }) => filter !== "all")}
        barRef={barRef}
      />
      <div className="team-shooting-results">
        <TabPanel id="shooting-presentation-panel" focusKey={presentationMode} scroll={false}>
          <TeamCourts
            teams={teams}
            allShots={shots}
            shots={rateShots}
            markers={rateShots.filter(resultTest)}
            mode={presentationMode}
            context={contextFilter}
            result={resultFilter}
            freeThrows={(index) => freeThrowsFor(teams[index])}
            freeThrowsTip={freeThrowsTip}
            freeThrowsNote={freeThrowsNote}
            freeThrowsState={freeThrowsState}
            countScale={countScale}
            roadState={roadState}
            sidePickers={sidePickers}
            playerLists={
              hasPlayerFilters
                ? playerGroups.map(({ players: teamPlayers, filter }, index) => ({
                    players: teamPlayers,
                    value: filter,
                    onChange: (code) => changePlayerFilter(index, code),
                  }))
                : null
            }
          />
        </TabPanel>
        <ZoneComparison localTeam={localTeam} roadTeam={roadTeam} shots={rateShots} />
        <div className="team-shooting-pair">
          <ShootingByQuarter
            shots={tableShots({ period: false })}
            localTeam={localTeam}
            roadTeam={roadTeam}
            ignoredFilter={periodFilter === "all" ? null : formatPeriod(Number(periodFilter))}
          />
          <PlayContextComparison
            shots={tableShots({ context: false })}
            localTeam={localTeam}
            roadTeam={roadTeam}
            ignoredFilter={labelOf(PLAY_CONTEXT_FILTERS, contextFilter)}
            countScale={countScale}
            roadReady={roadState.status === "ready"}
          />
        </div>
        {playerTableTeams.length > 0 ? (
          <PlayerShooting
            shots={tableShots({ player: false })}
            localTeam={localTeam}
            roadTeam={roadTeam}
            activePlayers={playerGroups.map(({ filter }) => filter)}
            onSelectPlayer={hasPlayerFilters ? selectPlayer : null}
            teamIndexes={playerTableTeams}
          />
        ) : null}
      </div>
    </div>
  );
}
