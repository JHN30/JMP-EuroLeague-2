import { useCallback, useState, useSyncExternalStore } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { address } from "../lib/apiClient.js";
import { createLiveClient } from "./client.js";
import { published, unavailable } from "./gameDay.js";
import { gameKey, readScores } from "./scores.js";

const clients = new WeakMap();

const read = (keys, signal) => readScores(keys, (season, games) =>
  fetch(address("/live/games", { season, games }), { signal, cache: "no-store" }));

function connect(key) {
  const [season, game] = key.split(":");
  return new EventSource(address(`/live/games/${season.slice(1)}/${game}/events`));
}

function useClient() {
  const query = useQueryClient();
  if (!clients.has(query)) clients.set(query, createLiveClient(query, { read, connect }));
  return clients.get(query);
}

export function useConfirmedGames() {
  const client = useClient();
  return useSyncExternalStore(client.observe, client.confirmed);
}

export function useFinalGames() {
  const client = useClient();
  return useSyncExternalStore(client.observe, client.finals);
}

// A cached schedule can still list a game whose result is already known.
export function useKnownResults(season) {
  const client = useClient();
  const results = useSyncExternalStore(client.observe, client.results);
  return game => {
    const result = published(game) || unavailable(game) ? null : results.get(gameKey(season, game.gameCode));
    return result ? { ...game, ...result } : game;
  };
}

function useLive(season, game, level) {
  const client = useClient();
  const key = gameKey(season, game);
  const [place] = useState(() => ({}));
  const subscribe = useCallback(notify => client.subscribe(key, level, notify, place), [client, key, level, place]);
  return useSyncExternalStore(subscribe, () => client.get(key));
}

// Callers supply eligibility from the current season fixture and card visibility.
// An invisible card can reuse a known score without requesting a refresh.
export function useLiveScore(season, game, level, visible) {
  const score = useLive(season, game.gameCode, visible && level ? level : "passive");
  if (!season || published(game) || unavailable(game)) return null;
  if (level === "score" || score?.phase === "final") return score;
  return level === "saved" && score?.done ? score : null;
}

export function useLiveGame(season, game, open) {
  return useLive(season, game, open ? "full" : "passive");
}
