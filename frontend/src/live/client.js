import { scoreTime, sharedScores } from "./scores.js";
import { gameStream } from "./stream.js";
import { freshFor } from "./lib/sources.js";
import { officialResults } from "./results.js";

function older(previous, incoming) {
  const before = Date.parse(previous);
  const after = Date.parse(incoming);
  return Number.isFinite(before) && (!Number.isFinite(after) || after < before);
}

// A reconnect can reach a different process. The seven sources refresh independently,
// so a newer Header does not imply newer plays, and a shorter list can be a correction.
export function reconcile(old, game, changes) {
  if (!old || game.scheduled) return game;
  const keepScore = old.score && (!game.score || scoreTime(old) > scoreTime(game));
  const result = { ...game };
  if (keepScore) {
    const matches = game.score?.[0] === old.score[0] && game.score[1] === old.score[1];
    const final = matches && game.done && game.phase === "final" && old.phase === "final";
    result.score = old.score;
    result.validAt = old.validAt;
    result.finalAt = old.finalAt;
    if (!final) {
      result.period = old.period;
      result.clock = old.clock;
      result.elapsed = old.elapsed;
      result.phase = old.phase;
      // After collection ends no newer Header can settle the difference.
      result.delayed = !!old.delayed || game.done;
    }
    if ((!matches || old.phase !== game.phase) && game.data) {
      result.data = { ...game.data };
      delete result.data.header;
    }
  }
  if (!game.data || !old.data) return result;
  result.data = { ...result.data };
  result.sources = { ...game.sources };
  for (const [name, data] of Object.entries(old.data)) {
    if (changes?.[name] === null) continue;
    // The Header belongs to the chosen score, including a restored final with no feed timestamp.
    if (name === "header" && !keepScore && game.data.header) continue;
    const previous = old.sources?.[name];
    const next = game.sources?.[name];
    if ((name === "header" && keepScore) || older(previous?.validAt, next?.validAt) ||
        (keepScore && !next?.validAt) || game.data[name] === undefined) {
      result.data[name] = data;
      if (previous) result.sources[name] = previous;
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
  let finals = new Set();

  // These snapshots have no viewer lifetime. The existing score/stream expiry removes stale confirmed keys.
  function observe(notify) {
    observers.add(notify);
    return () => observers.delete(notify);
  }
  const expiry = new Map();
  // Estimate when the Header was observed on the local timeline, even for a late join.
  const observations = new Map();
  let published = new Map();
  let paused = false;
  let offline = browser.navigator.onLine === false;

  function update(key, value) {
    values.set(key, value);
    const playing = !published.has(key) && value.phase === "in-progress" && !!value.validAt && !!value.score &&
      !value.done && !value.scheduled && !value.delayed;
    // A final may arrive before any live score, or be corrected back to overtime.
    const finished = !published.has(key) && value.phase === "final" && !value.scheduled && !!value.score;
    const liveChanged = confirmed.has(key) !== playing;
    const finalChanged = finals.has(key) !== finished;
    if (liveChanged) {
      confirmed = new Set(confirmed);
      if (playing) confirmed.add(key);
      else confirmed.delete(key);
    }
    if (finalChanged) {
      finals = new Set(finals);
      if (finished) finals.add(key);
      else finals.delete(key);
    }
    if (liveChanged || finalChanged) for (const notify of observers) notify();
    for (const viewer of viewers) if (viewer.key === key) viewer.notify();
  }

  function clearExpiry(key) {
    clearTimeout(expiry.get(key)?.timer);
    expiry.delete(key);
  }

  function expire(key) {
    clearExpiry(key);
    const old = values.get(key);
    if (old?.delayed || old?.done) return;
    update(key, { ...old, key, delayed: true });
  }

  const fresh = key => expiry.get(key)?.at > Date.now();

  // A failed request says nothing about a score confirmed seconds ago. Leave it to its expiry.
  function delay(key) {
    if (!fresh(key)) expire(key);
  }

  // Timers stop while a page is suspended. Compare the clock when it returns.
  function sweep() {
    for (const key of [...expiry.keys()]) delay(key);
  }

  function publish(incoming, changes) {
    const { key } = incoming;
    const game = { ...reconcile(values.get(key), incoming, changes) };
    clearExpiry(key);
    const now = Date.now();
    const previous = observations.get(key);
    // Both timestamps come from the server. The browser's clock can be ahead or behind.
    const age = game.validAt && Number.isFinite(game.serverTime)
      ? Math.max(0, game.serverTime - Date.parse(game.validAt)) : 0;
    const observed = now - age;
    // A repeat can shorten our estimate but must never restart the window.
    const at = previous && previous.validAt === game.validAt ? Math.min(previous.at, observed) : observed;
    observations.set(key, { validAt: game.validAt, at });
    if (!game.delayed && !game.done && !game.scheduled) {
      const deadline = at + freshFor(game.phase);
      const left = deadline - now;
      if (left > 0) expiry.set(key, { at: deadline, timer: setTimeout(() => expire(key), left) });
      else game.delayed = true;
    }
    for (const viewer of viewers) if (viewer.key === key) viewer.place.halted = game.status === "halted" ? key : null;
    update(key, game);
  }

  // An official result replaces a live score. Read it from every response, whichever page asked for it, and
  // keep it for lists that were read before publication.
  function supersede(query) {
    // Series and standings rows know less than a game's own row, so they only add to it.
    const changed = [...officialResults(query)].flatMap(([key, result]) => {
      const known = published.get(key);
      const next = { ...known, ...result };
      return known && Object.keys(next).every(name => next[name] === known[name]) ? [] : [[key, next]];
    });
    if (!changed.length) return;
    published = new Map([...published, ...changed]);
    for (const [key] of changed) if (values.has(key)) update(key, values.get(key));
    for (const notify of observers) notify();
  }
  const cache = queryClient.getQueryCache();
  cache.getAll().forEach(supersede);
  cache.subscribe(event => {
    if (event.type === "updated" && event.action.type === "success") supersede(event.query);
  });

  const stream = gameStream(connect, publish, delay);
  const scores = sharedScores(queryClient, read, publish, delay);
  // Saved results have their own selection so a failed archive read never joins the live heartbeat.
  const archived = sharedScores(queryClient, read, game => {
    if (game.done && !game.scheduled && game.score) publish(game);
  }, delay, { once: true });

  function sync() {
    sweep();
    const visible = !page.hidden && !paused && !offline;
    // The server stays halted until it restarts. Returning to the tab or the card must not ask again, only a new one.
    const all = [...viewers].filter(v => v.place.halted !== v.key);
    const open = all.findLast(v => v.level === "full")?.key;
    const cards = all.filter(v => v.level === "score" && v.key !== open).map(v => v.key);
    const saved = all.filter(v => v.level === "saved" && v.key !== open && !cards.includes(v.key)).map(v => v.key);
    stream(visible ? open : undefined);
    scores(visible ? cards : []);
    archived(visible ? saved : []);
  }

  // Navigation can show a count without any viewer.
  page.addEventListener("visibilitychange", sweep);

  const events = [
    [page, "visibilitychange", sync],
    [page, "freeze", () => { paused = true; sync(); }],
    [page, "resume", () => { paused = false; sync(); }],
    [browser, "pagehide", () => { paused = true; sync(); }],
    [browser, "pageshow", () => { paused = false; sync(); }],
    [browser, "offline", () => { offline = true; sync(); }],
    [browser, "online", () => { offline = false; sync(); }],
  ];

  // A card or page passes the same `place` each time it subscribes, so a halt outlives scrolling out of view.
  function subscribe(key, level, notify, place = {}) {
    if (!key) return () => {};
    const viewer = { key, level, notify, place };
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
      sync();
      if (!viewers.size) for (const [target, name, fn] of events) target.removeEventListener(name, fn);
    };
  }
  return { subscribe, get: key => values.get(key), observe, confirmed: () => confirmed, finals: () => finals, results: () => published };
}
