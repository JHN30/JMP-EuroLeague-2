import { useEffect, useState } from "react";

// Wake at the next relevant boundary. Returning from a suspended tab rechecks the clock.
export function useGameClock(games) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!games.length) return;
    let timer;
    function refresh() {
      clearTimeout(timer);
      if (document.hidden) return;
      const at = Date.now();
      setNow(at);
      let next = new Date(at).setHours(24, 0, 0, 0);
      for (const game of games) {
        const tip = Date.parse(game.scheduledAt);
        for (const boundary of [tip - 300_000, tip, tip + 370 * 60_000]) {
          if (boundary > at && boundary < next) next = boundary;
        }
      }
      timer = setTimeout(refresh, next - at);
    }
    refresh();
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [games]);
  return now;
}
