// Only current, eligible cards subscribe. Use the same key for a route year and a feed season.
export function gameKey(season, game) {
  if (typeof season !== "string" || !/^E?\d{4}$/.test(season)) return null;
  if (!["number", "string"].includes(typeof game) || !/^\d{1,4}$/.test(String(game)) || !Number(game)) return null;
  return `E${season.slice(-4)}:${Number(game)}`;
}

// A saved final can be ordered against a live observation without claiming a fresh Header.
export function scoreTime(view) {
  if (view?.validAt) return Date.parse(view.validAt);
  return view?.phase === "final" && Number.isSafeInteger(view.finalAt) ? view.finalAt : -Infinity;
}

export function validView(game, key) {
  return game?.key === key && Number.isSafeInteger(game.revision) && game.revision > 0 &&
    Number.isFinite(game.opensAt) && Number.isFinite(new Date(game.opensAt + 300_000).getTime()) &&
    typeof game.scheduled === "boolean" && typeof game.done === "boolean" &&
    (game.clock == null || typeof game.clock === "string") &&
    (game.elapsed == null || typeof game.elapsed === "string") &&
    (game.finalAt == null || Number.isSafeInteger(game.finalAt)) &&
    (game.serverTime == null || Number.isSafeInteger(game.serverTime)) &&
    (game.period == null || typeof game.period === "string") &&
    typeof game.delayed === "boolean" && (game.validAt === null || Number.isFinite(Date.parse(game.validAt))) &&
    (game.score === null || (Array.isArray(game.score) && game.score.length === 2 &&
      game.score.every(n => Number.isSafeInteger(n) && n >= 0)));
}

// Respect the server's ten-game limit. A fixture can leave the current list
// between polls, for example when its result is published. Isolate it on 404.
export async function readScores(keys, request) {
  async function batch(group) {
    const season = group[0].slice(1, 5);
    const response = await request(season, group.map(key => key.split(":")[1]).join(","));
    if (response.status === 404) {
      if (group.length === 1) return [];
      const split = Math.floor(group.length / 2);
      return [...await batch(group.slice(0, split)), ...await batch(group.slice(split))];
    }
    if (!response.ok) throw Error("Live scores unavailable");
    const result = await response.json();
    if (!Array.isArray(result.games)) throw Error("Missing live scores");
    return result.games.filter(game => group.includes(game?.key));
  }

  const groups = [];
  for (const key of keys) {
    const last = groups.at(-1);
    if (!last || last.length === 10 || last[0].slice(0, 5) !== key.slice(0, 5)) groups.push([key]);
    else last.push(key);
  }
  const results = await Promise.allSettled(groups.map(batch));
  return results.flatMap(result => result.status === "fulfilled" ? result.value : []);
}

// One query for the union of visible cards. Query keys include the full selection.
// Only the result from the current subscription is allowed to reach consumers.
export function sharedScores(client, read, publish, delay, { once = false } = {}) {
  let active;
  const sleepUntil = new Map();

  async function poll(run) {
    if (run !== active) return;
    const keys = run.keys.filter(key => (sleepUntil.get(key) ?? 0) <= Date.now());
    if (keys.length) {
      const queryKey = [once ? "saved-live-scores" : "live-scores", ...keys];
      run.queryKey = queryKey;
      try {
        const games = await client.fetchQuery({
          queryKey, staleTime: 0, gcTime: 0, retry: false, networkMode: "always",
          queryFn: ({ signal }) => read(keys, AbortSignal.any([signal, AbortSignal.timeout(40_000)])),
        });
        if (run !== active) return;
        for (const key of keys) {
          const game = games.find(item => item?.key === key);
          if (!validView(game, key)) {
            delay(key);
            sleepUntil.delete(key);
            continue;
          }
          if (game.done) sleepUntil.set(key, Infinity);
          else if (game.scheduled) sleepUntil.set(key, Math.max(Date.now() + 15_000, game.opensAt));
          else sleepUntil.delete(key);
          publish(game);
        }
      } catch {
        if (run !== active) return;
        for (const key of keys) {
          delay(key);
          sleepUntil.delete(key);
        }
      } finally {
        run.queryKey = null;
      }
    }
    if (run !== active || once) return;
    const next = Math.min(...run.keys.map(key => sleepUntil.get(key) ?? Date.now() + 15_000));
    if (Number.isFinite(next)) run.timer = setTimeout(() => poll(run), Math.max(0, next - Date.now()));
  }

  return function select(selection) {
    const keys = [...new Set(selection)].sort();
    if (active?.keys.join() === keys.join()) return;
    const previous = active;
    active = undefined;
    if (previous) {
      clearTimeout(previous.timer);
      if (previous.queryKey) void client.cancelQueries({ queryKey: previous.queryKey, exact: true });
    }
    for (const key of sleepUntil.keys()) if (!keys.includes(key)) sleepUntil.delete(key);
    if (keys.length) {
      const run = { keys };
      active = run;
      // Coalesce sibling mounts, StrictMode cycles and rapid route changes.
      queueMicrotask(() => poll(run));
    }
  };
}
