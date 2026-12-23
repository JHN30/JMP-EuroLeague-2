import { useCallback, useSyncExternalStore } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { address } from "../lib/apiClient.js";
import { createLiveClient } from "./client.js";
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
  return useSyncExternalStore(client.observeConfirmed, client.confirmed);
}

function useLive(season, game, level) {
  const client = useClient();
  const key = gameKey(season, game);
  const subscribe = useCallback(notify => client.subscribe(key, level, notify), [client, key, level]);
  return useSyncExternalStore(subscribe, () => client.get(key));
}

// Callers supply eligibility from the current season fixture and card visibility.
// An invisible card can reuse a known score without requesting a refresh.
export function useLiveScore(season, game, visible) {
  return useLive(season, game, visible ? "score" : "passive");
}

export function useLiveGame(season, game, open) {
  return useLive(season, game, open ? "full" : "passive");
}
