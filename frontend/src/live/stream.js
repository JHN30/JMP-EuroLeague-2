import { validView } from "./scores.js";

// EventSource reconnects do not expose HTTP status or previous response ordering.
// Own the retry so hidden pages, obsolete routes and missed revisions can stop it.
export function gameStream(connect, publish, delay) {
  let current;

  function close(run) {
    clearTimeout(run.timer);
    run.source?.close();
    run.source = null;
  }

  function open(run) {
    if (run !== current) return;
    const { key } = run;
    let source;
    let revision = 0;
    // The snapshot is complete. Updates leave out unchanged feeds and send null for a removed one.
    let data = {};
    function retry() {
      if (run !== current || source !== run.source) return;
      close(run);
      delay(key);
      const wait = Math.min(30_000, 1000 * 2 ** run.failures++);
      run.timer = setTimeout(() => open(run), wait);
    }
    function watchdog(ms) {
      clearTimeout(run.timer);
      run.timer = setTimeout(retry, ms);
    }
    function receive(event) {
      if (run !== current || source !== run.source) return;
      try {
        const { from, game } = JSON.parse(event.data);
        if (event.type !== (revision ? "update" : "snapshot") || from !== revision ||
            !validView(game, key) || game.revision <= revision || !game.data || !game.sources) {
          retry();
          return;
        }
        data = Object.fromEntries(Object.entries({ ...data, ...game.data }).filter(([, feed]) => feed !== null));
        revision = game.revision;
        run.failures = 0;
        // The display merge also needs to distinguish a withdrawal from a missing feed on reconnect.
        publish({ ...game, data }, from ? game.data : undefined);
        if (game.done || game.scheduled) {
          close(run);
          if (!game.done) run.timer = setTimeout(() => open(run), Math.max(15_000, game.opensAt - Date.now()));
        } else {
          watchdog(game.phase === "final" ? 155_000 : 45_000);
        }
      } catch { retry(); }
    }
    try {
      source = connect(key);
      run.source = source;
      source.addEventListener("snapshot", receive);
      source.addEventListener("update", receive);
      source.addEventListener("error", retry);
      watchdog(60_000);
    } catch {
      run.source = source;
      retry();
    }
  }

  return function select(key) {
    if (key === current?.key) return;
    if (current) close(current);
    current = undefined;
    if (key) {
      const run = { key, failures: 0 };
      current = run;
      queueMicrotask(() => open(run));
    }
  };
}
