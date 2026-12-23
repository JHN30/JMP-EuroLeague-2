import { useLayoutEffect } from "react";
import { useLocation, useNavigationType } from "react-router";
import { isPlainClick } from "../lib/historyTrail";

// Track actual in-tab navigations by history entry, independent of group or row order.
const targets = new Map();

export function useCardReturn(ready) {
  const { key } = useLocation();
  const navigation = useNavigationType();
  useLayoutEffect(() => {
    if (!ready || navigation !== "POP" || !targets.has(key)) return;
    const code = targets.get(key);
    const target = document.querySelector(`[data-live-card="${code}"]`) ?? document.querySelector("#live-heading");
    target?.focus({ preventScroll: true });
  }, [key, navigation, ready]);

  return (event, gameCode) => {
    if (isPlainClick(event)) targets.set(key, gameCode);
  };
}
