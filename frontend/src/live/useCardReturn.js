import { useLayoutEffect } from "react";
import { useLocation, useNavigationType } from "react-router";
import { isPlainClick } from "../lib/historyTrail";

// Track actual in-tab navigations by history entry, independent of group or row order.
const targets = new Map();

export function useCardReturn(ready, fixture = false) {
  const { key } = useLocation();
  const navigation = useNavigationType();
  const saved = navigation === "POP" ? targets.get(key) : null;
  useLayoutEffect(() => {
    if (!ready || !saved) return;
    const selector = fixture ? "data-fixture-code" : "data-live-card";
    const target = document.querySelector(`[${selector}="${CSS.escape(String(saved.code))}"]`) ??
      document.querySelector(fixture ? "main h1" : "#live-heading");
    if (fixture && target) {
      window.scrollTo({ top: saved.scroll, behavior: "instant" });
      if (target.tagName === "H1") target.tabIndex = -1;
    }
    target?.focus({ preventScroll: true });
  }, [saved, ready, fixture]);

  function remember(event, code, expanded = false) {
    if (isPlainClick(event)) targets.set(key, { code, expanded, scroll: window.scrollY });
  }
  return { remember, expanded: saved?.expanded ?? false };
}
