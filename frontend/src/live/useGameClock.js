import { useEffect, useState } from "react";
import { correctionLimit, resultLimit } from "./gameDay";

// Wake at the next relevant boundary. Returning from a suspended tab rechecks the clock.
export function useGameClock(games) {
  const [now, setNow] = useState(Date.now);
  // Filtered fixture lists can be rebuilt every render. Only reschedule for changed tip times.
  const times = games.map(game => Date.parse(game.scheduledAt)).filter(Number.isFinite).join(",");
  useEffect(() => {
    if (!times) return;
    const tips = times.split(",").map(Number);
    let timer;
    function refresh() {
      clearTimeout(timer);
      if (document.hidden) return;
      const at = Date.now();
      setNow(at);
      let next = new Date(at).setHours(24, 0, 0, 0);
      for (const tip of tips) {
        for (const boundary of [tip - 300_000, tip, tip + correctionLimit, tip + resultLimit]) {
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
  }, [times]);
  return now;
}
