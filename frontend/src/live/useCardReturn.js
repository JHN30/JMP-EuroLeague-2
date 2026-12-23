import { useLayoutEffect } from "react";
import { useLocation, useNavigationType } from "react-router";
import { isPlainClick } from "../lib/historyTrail";

// Track actual in-tab navigations by history entry, independent of group or row order.
const targets = new Map();

export function useSavedCard() {
  const { key } = useLocation();
  return useNavigationType() === "POP" ? targets.get(key) : null;
}

export function useCardReturn(ready, fixture = false, placement) {
  const { key } = useLocation();
  const previous = useSavedCard();
  const saved = previous?.placement === placement ? previous : null;
  useLayoutEffect(() => {
    if (!ready || !saved) return;
    const selector = fixture ? "data-fixture-code" : "data-live-card";
    const scope = placement ? `[data-fixture-place="${CSS.escape(placement)}"]` : "";
    const row = document.querySelector(`${scope}[${selector}="${CSS.escape(String(saved.code))}"]`);
    const target = row?.getClientRects().length ? row : document.querySelector(fixture ? "main h1" : "#live-heading");
    if (fixture && target) {
      if (target === row) window.scrollTo({ top: saved.scroll, behavior: "instant" });
      else target.tabIndex = -1;
    }
    target?.focus({ preventScroll: target === row });
  }, [saved, ready, fixture, placement]);

  function remember(event, code, expanded = false, context) {
    if (isPlainClick(event)) targets.set(key, { code, placement, context, expanded, scroll: window.scrollY });
  }
  return { remember, expanded: saved?.expanded ?? false };
}
