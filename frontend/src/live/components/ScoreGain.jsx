import { useEffect, useState } from "react";
import { scoreGains } from "../lib/scoring";

// Only a single team's one-basket change is safe to show as a scoring cue.
export function ScoreGain({ score, side }) {
  const [seen, setSeen] = useState({ score, gain: null });
  if (seen.score[0] !== score[0] || seen.score[1] !== score[1]) {
    const gain = seen.score[1 - side] === score[1 - side] ? scoreGains(seen.score, score)[side] : null;
    setSeen({ score, gain });
  }
  useEffect(() => {
    if (!seen.gain) return;
    const timer = setTimeout(() => setSeen({ score: seen.score, gain: null }), 1600);
    return () => clearTimeout(timer);
  }, [seen]);
  return seen.gain && (
    <span key={score[side]} aria-hidden="true" className={side ? "score-gain away" : "score-gain"}>
      +{seen.gain}
    </span>
  );
}
