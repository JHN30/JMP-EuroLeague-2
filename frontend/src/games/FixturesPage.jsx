import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import IconChevronLeft from "@tabler/icons-react/dist/esm/icons/IconChevronLeft.mjs";
import IconChevronRight from "@tabler/icons-react/dist/esm/icons/IconChevronRight.mjs";
import { useParams } from "react-router";
import { useLiveSearchParams } from "../lib/useLiveSearchParams";
import { getPhases, getRounds, getSeasonGames, getSeasonStandings } from "../lib/api";
import AsyncState from "../lib/AsyncState";
import GamesSkeleton, { FixturesSkeleton } from "./GamesSkeleton";
import EmptyText from "../lib/EmptyText";
import CompetitionContext from "../lib/CompetitionContext";
import LabelledSelect from "../lib/LabelledSelect";
import { useDocumentTitle } from "../lib/useDocumentTitle";
import { formatSeasonLabel } from "../lib/format";
import { usePhaseParam } from "../lib/usePhaseParam";
import { useSeasonFormat } from "../lib/useSeasonFormat";
import { TabPanel, TabStrip } from "../lib/TabStrip";
import { groupedStageCodes } from "../lib/seasonFormat";
import { groupLabel, groupStandings, selectedGroup } from "../standings/standingsGroups";
import { ELIMINATION_STAGES, eliminationStageOf } from "../postseason/eliminationBracket";
import "./games.css";
import RoundBoard from "./RoundBoard";

// A round never holds more than a handful of games; this is the API's page cap.
const ROUND_GAME_LIMIT = 100;

export default function FixturesPage() {
  useDocumentTitle("Games");
  const { seasonCode } = useParams();
  const [searchParams, setSearchParams] = useLiveSearchParams();

  const phasesQuery = useQuery({
    queryKey: ["phases", seasonCode],
    queryFn: () => getPhases(seasonCode),
  });
  const phases = phasesQuery.data?.phases ?? [];
  const [phaseCode] = usePhaseParam(phases);

  // The original elimination tournament's knockout is browsed by stage: the source's round numbers ("Game 1" to "Game 8") mix its stages.
  const formatQuery = useSeasonFormat(seasonCode);
  const stageMode = formatQuery.data?.family === "eliminationSeries" && phaseCode === "PO";
  const roundsQuery = useQuery({
    queryKey: ["rounds", seasonCode, phaseCode],
    queryFn: () => getRounds(seasonCode, phaseCode),
    enabled: Boolean(phaseCode) && !stageMode && !formatQuery.isLoading,
  });
  const rounds = roundsQuery.data?.rounds ?? [];

  // With no round in the URL, open on the round that has the next game to play, or the last round once the phase is over.
  const nextGameQuery = useQuery({
    queryKey: ["fixtures-next", seasonCode, phaseCode],
    queryFn: () => getSeasonGames(seasonCode, { phase: phaseCode, status: "scheduled", order: "asc", limit: 1 }),
    enabled: Boolean(phaseCode) && !stageMode && !formatQuery.isLoading,
  });
  const nextRound = nextGameQuery.data?.games[0]?.roundNumber;
  const defaultRound = nextGameQuery.isSuccess ? nextRound ?? rounds.at(-1)?.number ?? null : null;

  const requestedRound = Number(searchParams.get("round"));
  const explicitRound = rounds.some((round) => round.number === requestedRound);
  const selectedRound = explicitRound ? requestedRound : defaultRound;
  const selectedIndex = rounds.findIndex((round) => round.number === selectedRound);

  const gamesQuery = useQuery({
    queryKey: ["fixtures", seasonCode, phaseCode, selectedRound, "cards"],
    queryFn: () => getSeasonGames(seasonCode, { phase: phaseCode, round: selectedRound, limit: ROUND_GAME_LIMIT, order: "asc", cards: true }),
    enabled: Boolean(phaseCode) && !stageMode && selectedRound !== null && !roundsQuery.isError,
  });
  // A grouped table stage (the regular season and Top 16 of E2012-E2015) shows each club's record in that stage and a group
  // filter. Knockout stages have no league record.
  const format = formatQuery.data ?? null;
  const stageGamesQuery = useQuery({
    queryKey: ["fixtures-stages", seasonCode, phaseCode, "cards"],
    queryFn: () => getSeasonGames(seasonCode, { phase: phaseCode, limit: ROUND_GAME_LIMIT, order: "asc", cards: true }),
    enabled: stageMode,
  });
  const stageGames = stageGamesQuery.data?.games ?? [];
  const stages = [
    ...ELIMINATION_STAGES.map((stage, index) => ({ key: stage.id, name: stage.name, games: stageGames.filter((game) => eliminationStageOf(game.groupName) === index) })),
    { key: "other", name: "Other games", games: stageGames.filter((game) => eliminationStageOf(game.groupName) === -1) },
  ].filter((stage) => stage.games.length > 0);
  // With no stage in the URL, open on the first stage that still has a game to play, or the last stage once the knockout is over.
  const requestedStage = searchParams.get("stage");
  const defaultStage = stages.find((stage) => stage.games.some((game) => !game.played))?.key ?? stages.at(-1)?.key ?? null;
  const selectedStage = stages.some((stage) => stage.key === requestedStage) ? requestedStage : defaultStage;
  const groupedStages = groupedStageCodes(format);
  const groupedPhase = groupedStages.has(phaseCode);
  const recordPhaseCode = groupedPhase ? phaseCode : "RS";
  const standingsQuery = useQuery({
    queryKey: ["standings", seasonCode, recordPhaseCode],
    queryFn: () => getSeasonStandings(seasonCode, recordPhaseCode),
    enabled: phaseCode === "RS" || groupedPhase,
  });
  // The record under each club is its record as it stands now (final once the season is over), the same on every round, as on
  // the league's own site; how the season unfolded round by round is on the Standings race view. The query is the dashboard's.
  const standingByClubCode = new Map(
    phaseCode === "RS" || groupedPhase ? (standingsQuery.data?.standings ?? []).map((entry) => [entry.clubCode, entry]) : [],
  );
  const groups = groupedPhase ? groupStandings(standingsQuery.data?.standings ?? []).filter((group) => group.name !== null) : [];
  const groupName = groups.length > 1 ? selectedGroup(searchParams, groups) : null;
  // An empty upcoming schedule alone does not establish completion.
  const seasonOver = format
    ? format.status === "completed" || format.status === "cancelled"
    : false;

  // A group that is not in this phase's table is dropped from the address once the table has loaded.
  useEffect(() => {
    if (!format || !standingsQuery.isSuccess || !searchParams.has("group") || groupName !== null) return;
    setSearchParams((params) => {
      const next = new URLSearchParams(params);
      next.delete("group");
      return next;
    }, { replace: true });
  }, [format, standingsQuery.isSuccess, searchParams, groupName, setSearchParams]);

  const allGames = stageMode ? (stages.find((stage) => stage.key === selectedStage)?.games ?? []) : (gamesQuery.data?.games ?? []);
  const games = groupName === null ? allGames : allGames.filter((game) => game.groupName === groupLabel(groupName));

  const requestedGroup = groupedPhase && searchParams.has("group");
  const selectionError = !stageMode && !explicitRound && nextGameQuery.isError;
  const error = stageMode ? stageGamesQuery.isError : roundsQuery.isError || gamesQuery.isError || selectionError;
  const resolving = formatQuery.isLoading || (stageMode ? stageGamesQuery.isLoading :
    roundsQuery.isLoading || (!explicitRound && nextGameQuery.isLoading) || gamesQuery.isLoading);
  const record = groupedPhase
    ? (format.stages.find(stage => stage.code === phaseCode)?.name ?? "stage") + " group"
    : "regular-season";
  const note = !standingByClubCode.size ? null : format?.status === "cancelled"
    ? "Records at suspension." : (seasonOver ? "Final " : "Current ") + record + " records.";

  function selectRound(number) {
    setSearchParams((params) => {
      const next = new URLSearchParams(params);
      next.delete("show");
      next.set("round", String(number));
      return next;
    });
  }

  // The previous or next round, from the round in the live address (a click before the strip re-renders steps on from it), or from the
  // round on screen when the address has none of this phase's rounds.
  function stepRound(step) {
    setSearchParams((params) => {
      const liveIndex = rounds.findIndex((round) => round.number === Number(params.get("round")));
      const target = rounds[(liveIndex === -1 ? selectedIndex : liveIndex) + step];
      if (!target) return params;
      const next = new URLSearchParams(params);
      next.delete("show");
      next.set("round", String(target.number));
      return next;
    });
  }

  function selectStage(key) {
    setSearchParams((params) => {
      const next = new URLSearchParams(params);
      next.delete("show");
      next.set("stage", key);
      return next;
    });
  }

  function handlePhaseChange(code) {
    setSearchParams((params) => {
      const next = new URLSearchParams(params);
      next.delete("show");
      if (code) next.set("phase", code); else next.delete("phase");
      next.delete("round");
      next.delete("stage");
      next.delete("group");
      return next;
    });
  }

  function selectGroup(name) {
    setSearchParams((params) => {
      const next = new URLSearchParams(params);
      next.delete("show");
      if (name) next.set("group", name); else next.delete("group");
      return next;
    });
  }

  if (phasesQuery.isLoading) return <AsyncState status="loading" label="Loading phases" skeleton={<GamesSkeleton />} />;
  if (phasesQuery.isError) {
    return <AsyncState status="error" message="Could not load phases." onRetry={() => phasesQuery.refetch()} />;
  }

  const Panel = phases.length > 1 || stageMode ? TabPanel : "div";
  const panelProps = Panel === TabPanel ? { focusKey: phaseCode + "-" + selectedStage, scroll: false } : {};
  return (
    <div className="games-page">
      <div className="games-heading">
        <div className="games-title">
          <h1>Games</h1>
          <span>{formatSeasonLabel(seasonCode)}{phases.length === 1 && " · " + (phases[0].name || phaseCode)}</span>
        </div>
        {!stageMode && rounds.length > 0 && <div className="games-steps">
          {nextRound != null && nextRound !== selectedRound && (
            <button type="button" onClick={() => selectRound(nextRound)}>Next games</button>
          )}
          <div className="games-round">
            <button type="button" aria-label="Previous round" disabled={selectedIndex <= 0} onClick={() => stepRound(-1)}>
              <IconChevronLeft size={19} aria-hidden />
            </button>
            <select className="select round-picker" aria-label="Round" value={selectedRound ?? ""} onChange={event => selectRound(Number(event.target.value))}>
              {selectedRound == null && <option value="" disabled>Choose round</option>}
              {rounds.map(round => <option key={round.number} value={round.number}>{round.name ?? "Round " + round.number}</option>)}
            </select>
            <button type="button" aria-label="Next round" disabled={selectedIndex < 0 || selectedIndex >= rounds.length - 1} onClick={() => stepRound(1)}>
              <IconChevronRight size={19} aria-hidden />
            </button>
          </div>
        </div>}
      </div>
      <CompetitionContext seasonCode={seasonCode} phaseCode={phaseCode} roundNumber={stageMode ? null : selectedRound} />
      {formatQuery.isError && <p className="mb-3 text-sm" role="status">
        Live scores and competition rules are unavailable. Retry above to restore them.
      </p>}
      {phases.length > 1 && <TabStrip ariaLabel="Phase" level={1} panelId="fixtures-panel"
        activeKey={phaseCode} onChange={handlePhaseChange} className="mb-2 w-fit"
        tabs={phases.map(phase => ({ key: phase.code, label: phase.name ?? phase.code }))} />}

      {stageMode && stages.length > 0 ? (
        <TabStrip
          ariaLabel="Stage"
          panelId="fixtures-panel"
          activeKey={selectedStage}
          onChange={selectStage}
          className="mb-2 w-fit max-w-full sm:mb-6"
          tabs={stages.map((stage) => ({ key: stage.key, label: `${stage.name} (${stage.games.length})` }))}
        />
      ) : null}

      {groups.length > 1 ? (
        <div className="mb-3 sm:mb-4">
          <LabelledSelect label="Group" value={groupName ?? ""} onChange={(event) => selectGroup(event.target.value)} className="min-w-0">
            <option value="">All groups</option>
            {groups.map((group) => <option key={group.name} value={group.name}>{groupLabel(group.name)}</option>)}
          </LabelledSelect>
        </div>
      ) : null}

      {(phaseCode === "RS" || groupedPhase) && standingsQuery.isError &&
        <AsyncState compact status="error" onRetry={() => standingsQuery.refetch()}
          message={groupedPhase ? "Group selections and records are unavailable." : "Team records are unavailable."} />}
      <Panel id="fixtures-panel" {...panelProps}>
        {resolving || (requestedGroup && standingsQuery.isLoading) ? (
          <AsyncState status="loading" label="Loading games" skeleton={<FixturesSkeleton />} />
        ) : error ? (
          <AsyncState status="error" message={selectionError ? "Could not find the next game. Choose a round or retry." : "Could not load games."}
            onRetry={() => {
              if (stageMode) stageGamesQuery.refetch();
              else if (roundsQuery.isError) roundsQuery.refetch();
              else if (selectionError) nextGameQuery.refetch();
              else gamesQuery.refetch();
            }} />
        ) : searchParams.has("group") && (formatQuery.isError || (groupedPhase && standingsQuery.isError)) ? (
          <EmptyText>Retry to see the requested group.</EmptyText>
        ) : games.length === 0 ? (
          <EmptyText>{stageMode ? "No games in this stage yet." : "No games in this round yet."}</EmptyText>
        ) : (
          <RoundBoard key={[seasonCode, phaseCode, selectedStage, selectedRound, groupName].join(":")}
            games={games} season={seasonCode} format={format} standings={standingByClubCode}
            group={groupName} groupedPhase={groupedPhase} stageMode={stageMode} note={note} />
        )}
      </Panel>
    </div>
  );
}
