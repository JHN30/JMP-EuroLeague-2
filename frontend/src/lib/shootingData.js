import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { getPlayerShots, getPositionShots, getShotSummary, getTeamShots } from "./api";
import { useDroppableQuery } from "./useDroppableQuery";

// What the team and player Shooting tabs share: a club's shots in a phase (its own and its opponents'), a player's season
// shots, the shot counts of every player at one position, and all of those players' shots.

// The same empty list on every render while nothing has loaded, so a memo over the shots does not rerun.
const NO_SHOTS = [];
const NO_PLAYERS = [];

// One club's games' shots in a phase, both sides, in a single request.
export function useTeamShots(seasonCode, clubCode, phaseCode, enabled) {
  const query = useQuery({
    queryKey: ["teamShots", seasonCode, clubCode, phaseCode],
    queryFn: ({ signal }) => getTeamShots(seasonCode, clubCode, phaseCode, { signal }),
    enabled,
  });
  return {
    loading: query.isLoading,
    errored: query.isError,
    shots: query.data?.shots ?? NO_SHOTS,
    retry: () => query.refetch(),
  };
}

// One player's shots in a phase, in a single request.
export function usePlayerShots(seasonCode, personKey, phaseCode, enabled) {
  const query = useQuery({
    queryKey: ["playerShots", seasonCode, personKey, phaseCode],
    queryFn: ({ signal }) => getPlayerShots(seasonCode, personKey, phaseCode, { signal }),
    enabled,
  });
  return {
    loading: query.isLoading,
    errored: query.isError,
    shots: query.data?.shots ?? NO_SHOTS,
    retry: () => query.refetch(),
  };
}

// Every shooter of a phase at one position (null: every player) with his shots counted, not listed:
// { personCode, name, club, games, attempts, zones }, zones being his attempts from each of SHOT_ZONES in order.
export function useShotSummary(seasonCode, phaseCode, position, enabled) {
  const query = useQuery({
    queryKey: ["shotSummary", seasonCode, phaseCode, position],
    queryFn: ({ signal }) => getShotSummary(seasonCode, phaseCode, position, { signal }),
    enabled,
  });
  return {
    loading: query.isLoading,
    errored: query.isError,
    players: query.data?.players ?? NO_PLAYERS,
    retry: () => query.refetch(),
  };
}

// The context flags packed into a compact shot row, as the API writes them.
const FAST_BREAK_FLAG = 1;
const SECOND_CHANCE_FLAG = 2;
const OFF_TURNOVER_FLAG = 4;

function unpackPositionShots(data) {
  return data.shots.map(([coordX, coordY, actionCode, minute, flags, personCode]) => ({
    coordX,
    coordY,
    actionCode,
    minute,
    personCode,
    points: actionCode.startsWith("3") ? 3 : 2,
    fastbreak: Boolean(flags & FAST_BREAK_FLAG),
    secondChance: Boolean(flags & SECOND_CHANCE_FLAG),
    pointsOffTurnover: Boolean(flags & OFF_TURNOVER_FLAG),
  }));
}

// Every shot of a phase by one position's players (null: every player), unpacked from the API's compact rows
// [coordX, coordY, actionCode, minute, flags, personCode] into the shot objects the courts and tables read. Tens of thousands
// of rows, so it is only for the whole position pooled; useShotSummary has the players. The cache keeps the compact rows and
// they are unpacked only while `enabled`: a query's `select` would also run for a pool that is cached but not chosen.
export function usePositionShots(seasonCode, phaseCode, position, enabled) {
  const query = useDroppableQuery({
    queryKey: ["positionShots", seasonCode, phaseCode, position],
    queryFn: ({ signal }) => getPositionShots(seasonCode, phaseCode, position, { signal }),
    enabled,
  });
  const { data } = query;
  const shots = useMemo(() => (enabled && data ? unpackPositionShots(data) : NO_SHOTS), [enabled, data]);
  return {
    loading: query.isLoading,
    errored: query.isError,
    shots,
    retry: () => query.refetch(),
  };
}
