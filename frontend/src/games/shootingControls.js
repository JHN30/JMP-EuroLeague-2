import { useEffect } from "react";

// The studio's filter choices and its quarter playback, for the control bar.
export const SHOT_TYPE_FILTERS = [
  { key: "all", label: "All shots", test: () => true },
  { key: "2", label: "2-pointers", test: (shot) => shot.actionCode.startsWith("2") },
  { key: "3", label: "3-pointers", test: (shot) => shot.actionCode.startsWith("3") },
];

export const RESULT_FILTERS = [
  { key: "all", label: "Makes and misses", test: () => true },
  { key: "made", label: "Made", test: (shot) => shot.actionCode.endsWith("M") },
  { key: "missed", label: "Missed", test: (shot) => shot.actionCode.endsWith("A") },
];

export const PLAY_CONTEXT_FILTERS = [
  { key: "all", label: "All possessions", test: () => true },
  { key: "fastbreak", label: "Fast breaks", test: (shot) => shot.fastbreak },
  { key: "secondChance", label: "Second chances", test: (shot) => shot.secondChance },
  { key: "offTurnover", label: "Off turnovers", test: (shot) => shot.pointsOffTurnover },
];

// On the two-sided tables the first cell of the opponents' columns opens with a divider.
export const sideStart = (teamIndex) => (teamIndex === 1 ? " side-start" : "");

// Mirrors `RacePlayback.jsx`'s controlled playback/reduced-motion pattern: the parent owns `playing` and hands it down, so
// any other filter change can stop it by the same setter. Reduced motion never advances on its own.
export function useQuarterPlayback({ periodOptions, activeOption, onSelect, playing, onPlayingChange, reducedMotion }) {
  useEffect(() => {
    if (reducedMotion || !playing) return undefined;
    const interval = setInterval(() => {
      const index = periodOptions.indexOf(activeOption);
      if (index >= periodOptions.length - 1) {
        onPlayingChange(false);
        return;
      }
      onSelect(periodOptions[index + 1]);
    }, 1100);
    return () => clearInterval(interval);
  }, [playing, reducedMotion, periodOptions, activeOption, onSelect, onPlayingChange]);
}
