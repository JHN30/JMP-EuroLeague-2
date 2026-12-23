import { sharedScores } from "./scores.js";
import { gameStream } from "./stream.js";

const notice = "Live updates delayed";

function older(previous, incoming) {
  const before = Date.parse(previous);
  const after = Date.parse(incoming);
  return Number.isFinite(before) && (!Number.isFinite(after) || after < before);
}

// A reconnect can reach a different process. The seven sources refresh independently,
// so a newer Header does not imply newer plays, and a shorter list can be a correction.
function reconcile(old, game) {
  if (!old || game.scheduled) return game;
  const keepScore = old.score && (!game.score || older(old.validAt, game.validAt));
  const result = { ...game };
  if (keepScore) {
    const matches = game.score?.[0] === old.score[0] && game.score[1] === old.score[1];
    const final = matches && game.done && game.phase === "final";
    result.score = old.score;
    result.validAt = old.validAt;
    if (!final) {
      result.period = old.period;
      result.clock = old.clock;
      result.phase = old.phase;
      result.delayed = true;
    }
    if (!matches && game.data) {
      result.data = { ...game.data };
      delete result.data.header;
    }
  }
  if (!game.data || !old.data) return result;
  result.data = { ...result.data };
  result.sources = { ...game.sources };
  for (const [name, data] of Object.entries(old.data)) {
    const previous = old.sources?.[name];
    const next = game.sources?.[name];
    if ((name === "header" && keepScore) || older(previous?.validAt, next?.validAt) ||
        (keepScore && !next?.validAt) || game.data[name] === undefined) {
      result.data[name] = data;
      if (previous) result.sources[name] = previous;
      if (name !== "header") result.delayed = true;
    }
  }
  return result;
}

// A merged view is necessary because summaries and the open game's stream can
// update the same card. Never make a missing or older Header look like a new score.
export function createLiveClient(queryClient, { read, connect, page = document, browser = window }) {
  const viewers = new Set();
  const values = new Map();
  const observers = new Set();
  let confirmed = new Set();

  // This snapshot has no viewer lifetime. The existing score/stream expiry removes stale keys.
  function observeConfirmed(notify) {
    observers.add(notify);
    return () => observers.delete(notify);
  }
  const expiry = new Map();
  let paused = false;
  let offline = browser.navigator.onLine === false;

  function update(key, value) {
    values.set(key, value);
    const playing = value.phase === "in-progress" && !!value.validAt && !!value.score &&
      !value.done && !value.scheduled && !value.delayed;
    if (confirmed.has(key) !== playing) {
      confirmed = new Set(confirmed);
      if (playing) confirmed.add(key);
      else confirmed.delete(key);
      for (const notify of observers) notify();
    }
    for (const viewer of viewers) if (viewer.key === key) viewer.notify();
  }

  function clearExpiry(key) {
    clearTimeout(expiry.get(key));
    expiry.delete(key);
  }

  function delay(key) {
    clearExpiry(key);
    const old = values.get(key);
    if (old?.delayed || old?.done) return;
    update(key, { ...old, key, delayed: true, notice });
  }

  function publish(incoming) {
    const game = reconcile(values.get(incoming.key), incoming);
    clearExpiry(game.key);
    const timeout = game.phase === "final" ? 150_000 : 45_000;
    if (!game.delayed && !game.done && !game.scheduled) {
      expiry.set(game.key, setTimeout(() => delay(game.key), timeout));
    }
    update(game.key, { ...game, notice: game.delayed ? notice : null });
  }

  const stream = gameStream(connect, publish, delay);
  const scores = sharedScores(queryClient, read, publish, delay);

  function sync() {
    const visible = !page.hidden && !paused && !offline;
    const all = [...viewers];
    const open = all.findLast(v => v.level === "full")?.key;
    const cards = all.filter(v => v.level === "score" && v.key !== open).map(v => v.key);
    stream(visible ? open : undefined);
    scores(visible ? cards : []);
    if (!visible) for (const { key, level } of all) if (level !== "passive") delay(key);
  }

  const events = [
    [page, "visibilitychange", sync],
    [page, "freeze", () => { paused = true; sync(); }],
    [page, "resume", () => { paused = false; sync(); }],
    [browser, "pagehide", () => { paused = true; sync(); }],
    [browser, "pageshow", () => { paused = false; sync(); }],
    [browser, "offline", () => { offline = true; sync(); }],
    [browser, "online", () => { offline = false; sync(); }],
  ];

  function subscribe(key, level, notify) {
    if (!key) return () => {};
    const viewer = { key, level, notify };
    viewers.add(viewer);
    if (viewers.size === 1) {
      paused = false;
      offline = browser.navigator.onLine === false;
      for (const [target, name, fn] of events) target.addEventListener(name, fn);
    }
    sync();
    return () => {
      if (!viewers.delete(viewer)) return;
      const remaining = [...viewers].filter(v => v.key === key);
      const last = values.get(key);
      if (level === "full" && last?.data && !remaining.some(v => v.level === "full")) {
        // Cards and passive navigation only need the score, even after a final.
        const summary = { ...last };
        delete summary.data;
        delete summary.sources;
        update(key, summary);
      }
      if (level !== "passive" && last && !remaining.some(v => v.level !== "passive")) delay(key);
      sync();
      if (!viewers.size) for (const [target, name, fn] of events) target.removeEventListener(name, fn);
    };
  }
  return { subscribe, get: key => values.get(key), observeConfirmed, confirmed: () => confirmed };
}
