import { useEffect, useState } from "react";

import { reconcile, step, view } from "./lib/reveal.js";

const none = [];

/** The plays to show for a game: new plays appear one at a time, oldest first, and stay highlighted for a few seconds. */
export function useRevealedPlays(game) {
  const key = game?.key ?? "";
  const plays = game?.data.playbyplay?.plays ?? none;
  const [state, setState] = useState(null);
  const [now, setNow] = useState(() => performance.now());

  // Plays not folded in yet stay hidden for this one render, then reveal through the queue.
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const at = performance.now();
      setState(s => reconcile(s, key, plays, at));
      setNow(at);
    });
    return () => cancelAnimationFrame(frame);
  }, [key, plays]);

  const shown = view(state, key, plays, now);
  // One timer: the next reveal or the next highlight to expire. It also depends on `now`: a timer that fires a
  // millisecond early changes nothing else, and without a new `now` it would never be set again.
  useEffect(() => {
    if (shown.nextAt === null) return;
    const timer = setTimeout(
      () => {
        const at = performance.now();
        setState((s) => (s ? step(s, at) : s));
        setNow(at);
      },
      Math.max(0, shown.nextAt - performance.now()),
    );
    return () => clearTimeout(timer);
  }, [shown.nextAt, now]);

  return shown;
}
