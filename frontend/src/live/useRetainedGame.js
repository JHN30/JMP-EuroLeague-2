import { useState, useSyncExternalStore } from "react";
import { useQuery } from "@tanstack/react-query";
import { address } from "../lib/apiClient";
import { published, unavailable } from "./gameDay";
import { gameKey, validView } from "./scores";

function watchVisibility(refresh) {
  document.addEventListener("visibilitychange", refresh);
  return () => document.removeEventListener("visibilitychange", refresh);
}

const visible = () => !document.hidden;
const retention = 7 * 24 * 3600_000;

async function snapshot(key, signal) {
  // Let a synchronous unmount (including Strict Mode's probe) cancel before sending the request.
  await Promise.resolve();
  signal.throwIfAborted();
  const [season, game] = key.split(":");
  const response = await fetch(address(`/live/games/${season.slice(1)}/${game}`), {
    cache: "no-store", signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error("Could not load saved game");
  const saved = await response.json();
  if (!validView(saved, key) || !saved.data || !saved.sources) throw new Error("Invalid saved game");
  return saved;
}

// The active stream owns the correction window. Beyond it, only look up the selected
// game on entry. A confirmed correction can reopen a game after a provisional final.
export function useRetainedGame(season, game, now, open, latest) {
  const key = gameKey(season, game.gameCode);
  const age = now - Date.parse(game.scheduledAt);
  const past = !open && age > 0 && !published(game) && !unavailable(game);
  const shown = useSyncExternalStore(watchVisibility, visible);
  const eligible = past && age < retention && !!key;
  const saved = useQuery({
    queryKey: ["saved-live-game", key, game.scheduledAt],
    queryFn: ({ signal }) => snapshot(key, signal),
    enabled: eligible && shown,
    refetchOnWindowFocus: false,
    retry: false,
    staleTime: 0,
    gcTime: 0,
  });

  const [last, setLast] = useState(null);
  // The client already orders stream revisions. Preserve the last confirmed detail
  // before the subscription drops, including a final retracted by a newer Header.
  if (open && latest?.score && latest.data && latest !== last &&
      (latest.validAt || (!last?.validAt && latest.phase === "final"))) {
    setLast(latest);
  }
  const stored = eligible ? saved.data : null;
  const newer = stored?.score && stored.validAt &&
    (!last?.validAt || Date.parse(stored.validAt) > Date.parse(last.validAt));
  const retained = newer || !last ? stored : last;
  const view = open ? latest : past && retained ? { ...retained, done: true } : null;
  return {
    view, past,
    loading: eligible && saved.isPending,
    error: eligible && saved.isError,
    retry: eligible ? saved.refetch : null,
  };
}
