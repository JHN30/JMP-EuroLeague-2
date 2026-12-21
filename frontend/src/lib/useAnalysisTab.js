import { useLocation } from "react-router";
import { useLiveSearchParams } from "./useLiveSearchParams";

// Share the current analysis without filling browser history with every tab click.
export function useAnalysisTab(tabs) {
  const [params, setParams] = useLiveSearchParams();
  const { state } = useLocation();
  const requested = params.get("tab");
  const active = tabs.some(tab => tab.key === requested) ? requested : "overview";

  function selectTab(key) {
    setParams(next => {
      if (key === "overview") next.delete("tab");
      else next.set("tab", key);
      return next;
    }, { replace: true, state });
  }

  return [active, selectTab];
}
