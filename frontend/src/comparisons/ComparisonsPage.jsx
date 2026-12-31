import { lazy, Suspense, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { m, useReducedMotion } from "motion/react";
import { useLocation, useParams, useSearchParams } from "react-router";
import { useAnalysisTab } from "../lib/useAnalysisTab";
import AsyncState from "../lib/AsyncState";
import LabelledSelect from "../lib/LabelledSelect";
import { formatSeasonLabel } from "../lib/format";
import "./compareLanding.css";
import { EASE_OUT } from "../lib/motion";
import ShortLabel from "../lib/ShortLabel";
import PageHeader from "../lib/PageHeader";
import { useDocumentTitle } from "../lib/useDocumentTitle";
import { useDebouncedValue } from "../lib/useDebouncedValue";
import { usePhaseParam } from "../lib/usePhaseParam";
import { TabPanel, TabStrip } from "../lib/TabStrip";
import BackLink from "../lib/BackLink";
import { gamePath } from "../lib/pagePaths";
import CompareFixtures, { ComparisonContext } from "./CompareFixtures";
import Panel from "../lib/Panel";
import PlayerPairHeader from "./PlayerPairHeader";
import usePlayerRows from "./usePlayerRows";
import { SkeletonBlock } from "../lib/Skeleton";
import CompareSkeleton, { ComparisonStatsSkeleton, PlayerOverviewSkeleton, RostersSkeleton, TeamOverviewSkeleton, TrendsSkeleton } from "./CompareSkeleton";
import CompareSuggestions from "./CompareSuggestions";
import PickerPanel, { PickerImage, PickerOption } from "./PickerPanel";
import TeamPairHeader from "./TeamPairHeader";
import {
  getGame,
  getLeaderStats,
  getPhases,
  getPlayer,
  getSeasonPlayers,
  getSeasonTeams,
} from "../lib/api";

const CompareRosters = lazy(() => import("./CompareRosters"));
const ComparePlayerStats = lazy(() => import("./ComparePlayerStats"));
const CompareTeamOverview = lazy(() => import("./CompareTeamOverview"));
const CompareTeamStats = lazy(() => import("./CompareTeamStats"));
const CompareTeamTrends = lazy(() => import("./CompareTeamTrends"));
const ComparePlayerTrends = lazy(() => import("./ComparePlayerTrends"));

const loadPlayerOverview = () => import("./ComparePlayerOverview");
const ComparePlayerOverview = lazy(loadPlayerOverview);
const PlayerOverviewHeader = lazy(async () => ({ default: (await loadPlayerOverview()).PlayerOverviewHeader }));

function PlayerStatsHeader({ title, seasonCode, phaseCode, entityA, entityB }) {
  const [rowA, rowB] = usePlayerRows(seasonCode, phaseCode, entityA, entityB);
  return (
    <Panel className="overview-players mb-4 p-4">
      <h1 className="sr-only">{title}</h1>
      <PlayerPairHeader compact seasonCode={seasonCode} entityA={entityA} entityB={entityB} rowA={rowA} rowB={rowB} />
    </Panel>
  );
}

function ComparisonLoading({ section, view }) {
  if (section === "rosters") return <AsyncState status="loading" label="Loading rosters" skeleton={<RostersSkeleton />} />;
  if (section === "trends") return <AsyncState status="loading" label="Loading trends" skeleton={<TrendsSkeleton />} />;
  if (section === "statistics") return <AsyncState status="loading" label="Loading comparison statistics" skeleton={<ComparisonStatsSkeleton />} />;
  return <AsyncState status="loading" label="Loading comparison overview" skeleton={view === "teams" ? <TeamOverviewSkeleton /> : <PlayerOverviewSkeleton />} />;
}

// How long the letters typed into an open team list count as one search before a new key starts over.
const TYPE_AHEAD_MS = 500;

// A select-only combobox: the button names the chosen club and opens an animated list of every club but the one picked on the
// other side. Focus stays on the button; the arrow keys move through the list, letters jump to a club, Enter chooses.
function TeamPicker({ label, allTeams, teamsPending, selected, excludeId, onSelect }) {
  const baseId = useId();
  const labelId = `${baseId}-label`;
  const listId = `${baseId}-list`;
  const optionId = (index) => `${baseId}-option-${index}`;
  const rootRef = useRef(null);
  const buttonRef = useRef(null);
  const typeAhead = useRef({ text: "", at: 0 });
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  const options = [
    { key: "", name: "Select a team", team: null },
    ...allTeams.filter((team) => team.clubCode !== excludeId).map((team) => ({ key: team.clubCode, name: team.name ?? team.clubCode, team })),
  ];
  const selectedIndex = Math.max(0, options.findIndex((option) => option.key === (selected?.id ?? "")));
  const chosen = allTeams.find((team) => team.clubCode === selected?.id) ?? null;

  useEffect(() => {
    if (!open) return undefined;
    const closeOutside = (event) => {
      if (!rootRef.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, [open]);

  function openList() {
    setActive(selectedIndex);
    setOpen(true);
  }

  function choose(index) {
    const option = options[index];
    onSelect(option.team ? { id: option.key, label: option.name } : null);
    setOpen(false);
    buttonRef.current?.focus();
  }

  // Letters typed close together search together; one letter pressed again moves on to the next club with that letter.
  function jumpTo(key) {
    const now = Date.now();
    const text = now - typeAhead.current.at < TYPE_AHEAD_MS ? typeAhead.current.text + key.toLowerCase() : key.toLowerCase();
    typeAhead.current = { text, at: now };
    const from = text.length === 1 ? active + 1 : active;
    const order = [...options.keys()].slice(1);
    const next = [...order.filter((index) => index >= from), ...order.filter((index) => index < from)].find((index) =>
      options[index].name.toLowerCase().startsWith(text),
    );
    if (next !== undefined) setActive(next);
  }

  function handleKeyDown(event) {
    if (!open) {
      if (["Enter", " ", "ArrowDown", "ArrowUp"].includes(event.key)) {
        event.preventDefault();
        openList();
      }
      return;
    }
    const last = options.length - 1;
    if (event.key === "ArrowDown") setActive((index) => Math.min(index + 1, last));
    else if (event.key === "ArrowUp") setActive((index) => Math.max(index - 1, 0));
    else if (event.key === "Home") setActive(0);
    else if (event.key === "End") setActive(last);
    else if (event.key === "Enter" || event.key === " ") choose(active);
    else if (event.key === "Escape") setOpen(false);
    else if (event.key === "Tab") {
      setOpen(false);
      return;
    } else if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) jumpTo(event.key);
    else return;
    event.preventDefault();
  }

  return (
    <div ref={rootRef} className="relative">
      <span id={labelId} className="sr-only">
        {label}
      </span>
      <button
        ref={buttonRef}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-labelledby={labelId}
        aria-activedescendant={open ? optionId(active) : undefined}
        disabled={teamsPending}
        onClick={() => (open ? setOpen(false) : openList())}
        onKeyDown={handleKeyDown}
        className="input h-12 w-full text-base cursor-pointer gap-2 text-left"
      >
        {chosen ? <PickerImage src={chosen.crestUrl} className="h-5 w-5" /> : null}
        <span className={`min-w-0 flex-1 truncate ${chosen ? "font-semibold" : "muted"}`}>
          {chosen ? <ShortLabel short={chosen.tvCode ?? chosen.clubCode} full={chosen.name ?? chosen.clubCode} /> : <><span className="sr-only">Select a team · </span>{label}</>}
        </span>
        <m.span aria-hidden="true" animate={{ rotate: open ? 180 : 0 }} transition={{ duration: 0.18, ease: EASE_OUT }} className="muted flex-none text-xs">
          ▾
        </m.span>
      </button>
      <PickerPanel open={open} listId={listId} label={label}>
        {options.map((option, index) => (
          <PickerOption
            key={option.key || "none"}
            id={optionId(index)}
            active={index === active}
            selected={index === selectedIndex}
            onHover={() => setActive(index)}
            onChoose={() => choose(index)}
          >
            {option.team ? <PickerImage src={option.team.crestUrl} /> : <span aria-hidden="true" className="h-6 w-6 flex-none" />}
            <span className={`min-w-0 flex-1 wrap-break-word ${option.team ? "" : "muted"}`}>{option.name}</span>
          </PickerOption>
        ))}
      </PickerPanel>
    </div>
  );
}

// A player search. Clicking into the box already offers the league's top scorers; typing narrows it to the names that match, once the
// typing pauses. The box is an editable combobox: the arrow keys move through the list and Enter chooses.
function PlayerPicker({ seasonCode, label, selected, excludeId, onSelect, playerId, lookup }) {
  const baseId = useId();
  const listId = `${baseId}-list`;
  const optionId = (index) => `${baseId}-option-${index}`;
  const input = useRef(null);
  const changing = useRef(false);
  useLayoutEffect(() => {
    if (changing.current && !selected) {
      changing.current = false;
      input.current?.focus();
    }
  }, [selected]);

  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const typed = search.trim();
  const debounced = useDebouncedValue(typed);
  // A disabled observer still holds its query. Leave the old key on blur or while typing
  // so React Query aborts the search only when the last picker stops using it.
  const term = open && typed === debounced ? debounced : "";

  const searchQuery = useQuery({
    queryKey: ["player-picker-search", seasonCode, term],
    queryFn: ({ signal }) => getSeasonPlayers(seasonCode, { search: term, limit: 8, signal }),
    enabled: Boolean(term),
    retry: false,
  });
  const suggestionQuery = useQuery({
    queryKey: ["player-picker-top", seasonCode],
    queryFn: () => getLeaderStats(seasonCode, { phase: "RS", mode: "perGame", sort: "pointsScored", order: "desc", limit: 9 }),
    enabled: open && !typed,
    retry: false,
  });

  const choose = (personKey, name) => {
    onSelect({ id: personKey, label: name ?? personKey });
    if (!excludeId) {
      const fields = input.current.closest(".compare-pickers").querySelectorAll("input");
      Array.from(fields).find((field) => field !== input.current)?.focus();
    }
    setSearch("");
    setOpen(false);
  };

  if (selected) {
    return (
      <div>
        <span className="sr-only">{label}</span>
        <div className="input h-auto min-h-12 w-full flex-wrap justify-between gap-1 py-1">
          <span className="min-w-0 flex-1 wrap-anywhere font-semibold">{selected.label}</span>
          <button
            type="button"
            className="btn btn-ghost btn-sm text-primary"
            onClick={() => {
              changing.current = true;
              onSelect(null);
              setSearch("");
            }}
          >
            Change
          </button>
        </div>
      </div>
    );
  }

  const isSearchResult = typed.length > 0;
  const rows = isSearchResult
    ? (searchQuery.data?.players ?? []).map((player) => ({
        key: player.personKey,
        name: player.name,
        photo: player.imageUrl,
        crest: player.crestUrl,
        sub: player.clubName,
        subShort: player.clubTvCode ?? player.clubCode,
      }))
    : (suggestionQuery.data?.players ?? []).map((player) => ({
        key: player.personKey,
        name: player.playerName,
        photo: player.playerImageUrl,
        crest: player.clubImageUrl,
        sub: player.clubName,
        subShort: (player.clubTvCodes ?? player.clubCode)?.replaceAll(";", "/"),
      }));
  // Do not let Enter or a pointer commit a previous search during the debounce.
  const query = isSearchResult ? searchQuery : suggestionQuery;
  const waiting = (isSearchResult && typed !== debounced) || query.isPending;
  const failed = !waiting && query.isError && !query.data;
  const visible = waiting || failed ? [] : rows.filter((row) => row.key !== excludeId).slice(0, 8);
  const showList = open && !failed && (isSearchResult || waiting || visible.length > 0);
  const unresolved = playerId && lookup.isFetched;
  const missing = lookup.error?.response?.status === 404 || lookup.isSuccess;
  const current = Math.min(active, visible.length - 1);
  const note = waiting ? (isSearchResult ? "Searching..." : "Loading...") : visible.length === 0 ? "No players match." : null;

  function handleKeyDown(event) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) setOpen(true);
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive(Math.max(0, Math.min(current + step, visible.length - 1)));
    } else if (event.key === "Enter" && showList && current >= 0) {
      event.preventDefault();
      choose(visible[current].key, visible[current].name);
    } else if (event.key === "Escape") {
      setOpen(false);
    }
  }

  return (
    <div
      className="relative"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <label className="sr-only" htmlFor={baseId}>
        {label}
      </label>
      <input
        ref={input}
        id={baseId}
        aria-describedby={unresolved ? `${baseId}-error` : undefined}
        type="search"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={showList}
        aria-controls={listId}
        aria-activedescendant={showList && current >= 0 ? optionId(current) : undefined}
        placeholder={`Search ${label}`}
        autoComplete="off"
        className="input h-12 w-full text-base"
        value={search}
        onFocus={() => setOpen(true)}
        onKeyDown={handleKeyDown}
        onChange={(event) => {
          setSearch(event.target.value);
          setActive(0);
          setOpen(true);
        }}
      />
      {open && failed && (
        <div role="alert" className="mt-2 flex flex-wrap items-center gap-2 text-sm">
          {isSearchResult ? "Could not search for players." : "Could not load top scorers."}
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              input.current?.focus();
              query.refetch();
            }}
          >
            Retry
          </button>
        </div>
      )}
      {unresolved && (
        <div role="alert" className="mt-2 text-sm [overflow-wrap:anywhere]">
          <p id={`${baseId}-error`}>
            {missing
              ? `${label} (${playerId}) was not found this season. Search for another player.`
              : `Could not load ${label} (${playerId}). Retry or search for another player.`}
          </p>
          {!missing && (
            <button type="button" className="btn btn-sm mt-2" disabled={lookup.isFetching} onClick={() => lookup.refetch()}>
              Retry {label}
            </button>
          )}
        </div>
      )}
      <PickerPanel
        open={showList}
        listId={listId}
        label={isSearchResult ? "Matching players" : "Top scorers"}
        heading={isSearchResult ? null : "Top scorers"}
        note={note}
      >
        {visible.map((row, index) => (
          <PickerOption key={row.key} id={optionId(index)} active={index === current} selected={false} onHover={() => setActive(index)} onChoose={() => choose(row.key, row.name)}>
            <PickerImage src={row.photo} round className="h-8 w-8" />
            {/* Below lg the two pickers are narrow, so a row puts the club under the name rather than beside it. */}
            <span className="flex min-w-0 flex-1 flex-col lg:flex-row lg:items-center lg:gap-2">
              <span className="min-w-0 flex-1 line-clamp-2 wrap-break-word">{row.name ?? row.key}</span>
              {row.sub ? (
                <span className="muted flex min-w-0 items-center gap-1.5 text-xs lg:max-w-[45%]">
                  <PickerImage src={row.crest} className="h-4 w-4" />
                  <span className="min-w-0 line-clamp-2 wrap-break-word">
                    <ShortLabel short={row.subShort ?? row.sub} full={row.sub} />
                  </span>
                </span>
              ) : null}
            </span>
          </PickerOption>
        ))}
      </PickerPanel>
    </div>
  );
}

function ComparisonsBody({
  seasonCode,
  phases,
  phaseCode,
  setSelectedPhase,
  allTeams,
  view,
  teamA,
  teamB,
  playerA,
  playerB,
  gameCode: requestedGame,
}) {
  const reducedMotion = useReducedMotion();
  const [, setSearchParams] = useSearchParams();
  const location = useLocation();
  const sections =
    view === "teams"
      ? [
          { key: "overview", label: "Overview" },
          { key: "statistics", label: "Statistics" },
          { key: "rosters", label: "Rosters" },
          { key: "trends", label: "Trends" },
        ]
      : [
          { key: "overview", label: "Overview" },
          { key: "statistics", label: "Statistics" },
          { key: "trends", label: "Trends" },
        ];
  const [section, setSection] = useAnalysisTab(sections);
  const [mode, setMode] = useState("perGame");

  function selectedTeam(code) {
    const team = allTeams.find((candidate) => candidate.clubCode === code);
    return team ? { id: team.clubCode, label: team.name ?? team.clubCode } : null;
  }

  // The game page whose "Compare" button opened this comparison: while the comparison is still that game's, the way back is that game.
  const fromGame = location.state?.fromGame;

  // Resolve player entities named only by personKey in the URL (teams
  // resolve synchronously above from the already-loaded team list).
  const resolveAQuery = useQuery({
    queryKey: ["comparison-resolve-player", seasonCode, playerA],
    queryFn: () => getPlayer(seasonCode, playerA),
    retry: false,
    enabled: view === "players" && Boolean(playerA),
  });
  const resolveBQuery = useQuery({
    queryKey: ["comparison-resolve-player", seasonCode, playerB],
    queryFn: () => getPlayer(seasonCode, playerB),
    retry: false,
    enabled: view === "players" && Boolean(playerB),
  });

  // A picker already knows the name. Keep that choice available during the lookup, but only for the ID in the URL.
  function selectedPlayer(id, picked, player) {
    if (id && picked?.id === id) return picked;
    return player ? { id: player.personKey, label: player.name ?? player.personKey } : null;
  }

  const entityA = view === "teams" ? selectedTeam(teamA) : selectedPlayer(playerA, location.state?.pickedA, resolveAQuery.data?.player);
  const duplicateTeam = view === "teams" && entityA && teamA === teamB;
  const duplicatePlayer = view === "players" && entityA && playerA === playerB;
  const entityB = view === "teams"
    ? selectedTeam(duplicateTeam ? null : teamB)
    : duplicatePlayer ? null : selectedPlayer(playerB, location.state?.pickedB, resolveBQuery.data?.player);

  const gameQuery = useQuery({
    queryKey: ["game", seasonCode, requestedGame],
    queryFn: () => getGame(seasonCode, requestedGame),
    enabled: view === "teams" && Boolean(entityA && entityB) && /^\d+$/.test(requestedGame),
    retry: false,
  });
  const candidate = gameQuery.data?.game;
  const local = candidate?.localTeam?.clubCode;
  const road = candidate?.roadTeam?.clubCode;
  const matches = (teamA === local && teamB === road) || (teamA === road && teamB === local);
  const game = view === "teams" && entityA && entityB && matches && String(candidate?.gameCode) === String(requestedGame)
    ? candidate : null;
  const gameCode = game?.gameCode;

  function persistEntities(nextView, a, b, game = null) {
    const state = nextView === "players" ? {
      pickedA: a === undefined ? entityA : a,
      pickedB: b === undefined ? entityB : b,
    } : null;
    // Read the live address so two quick picks keep both choices, even before the first render.
    const next = new URLSearchParams(window.location.search);
    next.set("view", nextView);
    next.delete("tab");
    const teams = nextView === "teams";
    const prefix = teams ? "team" : "player";
    for (const [side, choice] of [["A", a], ["B", b]]) {
      next.delete(teams ? `player${side}` : `team${side}`);
      if (choice === undefined) continue;
      const key = prefix + side;
      if (choice?.id) next.set(key, choice.id);
      else next.delete(key);
    }
    if (game) {
      next.set("game", game.gameCode);
      if (phases.some((phase) => phase.code === game.phaseCode)) next.set("phase", game.phaseCode);
    } else next.delete("game");

    // Back returns to the picker, including a first choice made by hand.
    const opensPair = next.get(prefix + "A") && next.get(prefix + "B");
    setSearchParams(next, { replace: !opensPair, state });
  }

  function handleViewChange(value) {
    if (value === view) return;
    persistEntities(value, null, null);
  }

  function handleSelectA(next) {
    persistEntities(view, next, duplicateTeam || duplicatePlayer ? null : undefined);
  }

  function handleSelectB(next) {
    persistEntities(view, undefined, next);
  }

  function handleSwap() {
    persistEntities(view, entityB, entityA);
  }

  // A game picked on the upcoming-games panel: its home club is Team A, and the statistics follow the game's phase.
  function handlePickGame(game) {
    const asEntity = (team) => ({ id: team.clubCode, label: team.name ?? team.clubCode });
    const home = asEntity(game.localTeam);
    const road = asEntity(game.roadTeam);
    persistEntities("teams", home, road, game);
  }

  // A suggested pair or star matchup on the Players tab: both players at once, as a picked game opens its two clubs.
  function handlePickPlayers(a, b) {
    persistEntities("players", a, b);
  }

  function handleBack() {
    persistEntities(view, null, null);
  }

  // Changing the archive-level phase resets the view-level per-game/totals
  // mode, but not the selected teams/players being compared.
  function handlePhaseChange(code) {
    setSelectedPhase(code, { state: location.state });
    setMode("perGame");
  }

  const bothSelected = Boolean(entityA && entityB);
  // Keep the other pick visible when retrying a failed lookup.
  const awaitingPlayer = (!entityA && !resolveAQuery.isFetched) || (!entityB && !resolveBQuery.isFetched);
  if (view === "players" && playerA && playerB && awaitingPlayer) {
    return <AsyncState status="loading" label="Loading players" skeleton={<CompareSkeleton />} />;
  }
  const teamPickers = (
    <div className="compare-pickers">
      <TeamPicker label="Team A" allTeams={allTeams} teamsPending={false} selected={entityA} excludeId={entityB?.id} onSelect={handleSelectA} />
      <button type="button" className="btn btn-square compare-swap" aria-label="Swap teams" disabled={!entityA && !entityB} onClick={handleSwap}>
        <span aria-hidden="true">&#8646;</span>
      </button>
      <TeamPicker label="Team B" allTeams={allTeams} teamsPending={false} selected={entityB} excludeId={entityA?.id} onSelect={handleSelectB} />
    </div>
  );
  const playerPickers = (
    <div className="compare-pickers">
      <PlayerPicker seasonCode={seasonCode} label="Player A" playerId={playerA} lookup={resolveAQuery} selected={entityA} excludeId={entityB?.id} onSelect={handleSelectA} />
      <button type="button" className="btn btn-square compare-swap" aria-label="Swap players" disabled={!entityA && !entityB} onClick={handleSwap}>
        <span aria-hidden="true">&#8646;</span>
      </button>
      <PlayerPicker seasonCode={seasonCode} label="Player B" playerId={duplicatePlayer ? null : playerB} lookup={resolveBQuery} selected={entityB} excludeId={entityA?.id} onSelect={handleSelectB} />
    </div>
  );

  // Keep the pickers in place while the suggested comparisons load below.
  if (!bothSelected) {
    return (
      <m.div initial={reducedMotion ? false : { opacity: 0.85, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, ease: EASE_OUT }}>
        <header className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h1 className="page-title uppercase sm:text-5xl">Compare</h1>
          <TabStrip
            ariaLabel="Comparison type"
            level={1}
            panelId="comparison-panel"
            activeKey={view}
            onChange={handleViewChange}
            className="compare-switch"
            tabs={[
              { key: "teams", label: "Teams" },
              { key: "players", label: "Players" },
            ]}
          />
        </header>
        <TabPanel id="comparison-panel" className="mb-6 flex flex-col gap-6">
          <div>
            <h2 className="sr-only">Compare any two {view}</h2>
            {view === "teams" && [[teamA, entityA, "A"], [teamB, entityB, "B"]].map(([code, team, side]) =>
              code && !team && !duplicateTeam ? (
                <p key={side} role="status" className="mb-3 text-sm wrap-anywhere">
                  Team {side} ({code}) is unavailable this season. Choose another club.
                </p>
              ) : null
            )}
            {duplicateTeam || duplicatePlayer ? (
              <p role="status" className="mb-3 text-sm">Both picks were {entityA.label}. Choose a different opponent for {duplicateTeam ? "Team" : "Player"} B.</p>
            ) : null}
            <div className="flex flex-wrap items-start justify-between gap-3 lg:flex-nowrap">
              {view === "teams" ? teamPickers : playerPickers}
              <span className="muted hidden max-w-xs flex-none py-3 text-right text-sm font-semibold lg:block">
                {formatSeasonLabel(seasonCode)} · {view === "players" ? "Regular season" : phases.find((phase) => phase.code === phaseCode)?.name ?? "EuroLeague"}
              </span>
            </div>
          </div>
          {view === "teams" ? (
            <CompareFixtures seasonCode={seasonCode} onPick={handlePickGame} />
          ) : (
            <CompareSuggestions seasonCode={seasonCode} onPick={handlePickPlayers} />
          )}
        </TabPanel>
      </m.div>
    );
  }

  // The two clubs' season rows for the header over every team section; none until both are known.
  const pairTeams =
    view === "teams"
      ? [entityA, entityB].map((entity) => allTeams.find((team) => team.clubCode === entity?.id) ?? null)
      : null;
  const headerTeams = pairTeams?.every(Boolean) ? pairTeams : null;
  const headToHeadTo =
    view === "teams"
      ? `/${seasonCode}/compare/head-to-head?teamA=${encodeURIComponent(entityA.id)}&teamB=${encodeURIComponent(entityB.id)}`
      : null;
  const phaseName = phases.find((phase) => phase.code === phaseCode)?.name ?? phaseCode;
  const cameFromGame = fromGame != null && view === "teams" && String(gameCode) === String(fromGame);

  // A comparison is open: only what it needs, the way back, the sections and the statistics phase.
  return (
    <m.div initial={reducedMotion ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, ease: EASE_OUT }}>
      {view === "teams" && candidate && !matches ? (
        <p role="status" className="muted mb-3 text-sm">The linked game was between different teams. Showing the selected clubs.</p>
      ) : null}
      {cameFromGame ? (
        <BackLink to={gamePath(seasonCode, { gameCode: fromGame })} action="Back to game" />
      ) : (
        <BackLink to={`/${seasonCode}/compare?view=${view}`} action={view === "teams" ? "Choose teams" : "Choose players"} onBack={handleBack} />
      )}
      {headerTeams ? (
        <TeamPairHeader overview seasonCode={seasonCode} phaseCode={phaseCode} phaseName={phaseName} kicker="HEAD-TO-HEAD" teamA={headerTeams[0]} teamB={headerTeams[1]}>
          <ComparisonContext seasonCode={seasonCode} game={game} headToHeadTo={headToHeadTo} centred overview={section === "overview"} />
        </TeamPairHeader>
      ) : (section === "statistics" || section === "trends") && view === "players" ? (
        <PlayerStatsHeader title={section === "trends" ? "Compare player trends" : "Compare player statistics"} seasonCode={seasonCode} phaseCode={phaseCode} entityA={entityA} entityB={entityB} />
      ) : section === "overview" && view === "players" ? (
        <Suspense fallback={<AsyncState status="loading" label="Loading players" skeleton={<SkeletonBlock className="mb-4 h-28" />} />}>
          <PlayerOverviewHeader seasonCode={seasonCode} phaseCode={phaseCode} entityA={entityA} entityB={entityB} />
        </Suspense>
      ) : (
        <PageHeader
          kicker="HEAD-TO-HEAD"
          title="Compare"
          description={<ComparisonContext seasonCode={seasonCode} game={game} headToHeadTo={headToHeadTo} />}
        />
      )}

      <div className="overview-tabs mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <TabStrip
          ariaLabel="Comparison section"
          level={1}
          panelId="comparison-section-panel"
          activeKey={section}
          onChange={setSection}
          className="comparison-tabs w-fit flex-wrap"
          tabs={sections}
        />
        <div className="grid grid-cols-2 items-end gap-3 max-sm:w-full max-sm:[&_select]:w-full sm:flex sm:flex-wrap">
          {view === "players" && section === "statistics" ? (
            <LabelledSelect label="Player statistics" ariaLabel="Player comparison mode" value={mode} onChange={(event) => setMode(event.target.value)}>
              <option value="accumulated">Accumulated</option>
              <option value="perGame">Per game</option>
            </LabelledSelect>
          ) : null}
          <LabelledSelect label="Phase" ariaLabel="Comparison phase" value={phaseCode ?? ""} onChange={(event) => handlePhaseChange(event.target.value)}>
            {phases.map((phase) => (
              <option key={phase.code} value={phase.code}>
                {phase.name ?? phase.code}
              </option>
            ))}
          </LabelledSelect>
        </div>
      </div>

      <TabPanel id="comparison-section-panel" focusKey={section} scroll={false}>
        <Suspense key={section} fallback={<ComparisonLoading section={section} view={view} />}>
          {section === "overview" ? (
            view === "teams" ? (
              <CompareTeamOverview seasonCode={seasonCode} phaseCode={phaseCode} phaseName={phaseName} entityA={entityA} entityB={entityB} gameCode={gameCode} />
            ) : (
              <ComparePlayerOverview seasonCode={seasonCode} phaseCode={phaseCode} entityA={entityA} entityB={entityB} />
            )
          ) : section === "statistics" ? (
            view === "teams" ? (
              <CompareTeamStats seasonCode={seasonCode} phaseCode={phaseCode} phaseName={phaseName} entityA={entityA} entityB={entityB} />
            ) : (
              <ComparePlayerStats seasonCode={seasonCode} phaseCode={phaseCode} mode={mode} entityA={entityA} entityB={entityB} />
            )
          ) : section === "rosters" ? (
            <CompareRosters seasonCode={seasonCode} phaseCode={phaseCode} entityA={entityA} entityB={entityB} />
          ) : (
            view === "teams" ? (
              <CompareTeamTrends phaseName={phaseName} seasonCode={seasonCode} phaseCode={phaseCode} entityA={entityA} entityB={entityB} />
            ) : (
              <ComparePlayerTrends phaseName={phaseName} seasonCode={seasonCode} phaseCode={phaseCode} entityA={entityA} entityB={entityB} />
            )
          )}
        </Suspense>
      </TabPanel>
    </m.div>
  );
}

export default function ComparisonsPage() {
  useDocumentTitle("Compare");
  const { seasonCode } = useParams();
  const [searchParams] = useSearchParams();
  const view = searchParams.get("view") === "players" ? "players" : "teams";
  const playerA = searchParams.get("playerA");
  const playerB = searchParams.get("playerB");
  const teamA = searchParams.get("teamA");
  const teamB = searchParams.get("teamB");
  const game = searchParams.get("game");
  // Reset local controls for a new pair, but preserve picker focus and in-place phase changes.
  const [a, b] = view === "players" ? [playerA, playerB] : [teamA, teamB];
  const comparisonKey = a && b && a !== b ? JSON.stringify([view, a, b, game]) : "picker";
  const previousKey = useRef(comparisonKey);
  useLayoutEffect(() => {
    // The links from Top scorers and Rosters change only the query, so ScrollToTop keeps the old scroll position.
    if (previousKey.current !== comparisonKey) window.scrollTo(0, 0);
    previousKey.current = comparisonKey;
  }, [comparisonKey]);

  const phasesQuery = useQuery({
    queryKey: ["phases", seasonCode],
    queryFn: () => getPhases(seasonCode),
  });
  const phases = phasesQuery.data?.phases ?? [];
  const [phaseCode, setPhaseCode] = usePhaseParam(phases);

  const teamsQuery = useQuery({
    queryKey: ["teams", seasonCode],
    queryFn: () => getSeasonTeams(seasonCode),
  });

  if (phasesQuery.isLoading || teamsQuery.isLoading) return <AsyncState status="loading" label="Loading phases" skeleton={<CompareSkeleton />} />;
  if (phasesQuery.isError) {
    return <AsyncState status="error" message="Could not load phases." onRetry={() => phasesQuery.refetch()} />;
  }
  if (teamsQuery.isError) {
    return <AsyncState status="error" message="Could not load teams." onRetry={() => teamsQuery.refetch()} />;
  }

  return (
    <ComparisonsBody
      key={comparisonKey}
      seasonCode={seasonCode}
      phases={phases}
      phaseCode={phaseCode}
      setSelectedPhase={setPhaseCode}
      allTeams={teamsQuery.data.teams ?? []}
      view={view}
      teamA={teamA}
      teamB={teamB}
      playerA={playerA}
      playerB={playerB}
      gameCode={game}
    />
  );
}
