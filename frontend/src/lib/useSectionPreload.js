import { useEffect } from "react";

// Start the selected import alongside page queries that can delay mounting the tab.
// The browser shares this module with React.lazy, which handles errors when rendered.
export function useSectionPreload(load) {
  useEffect(() => {
    if (load) void load().catch(() => {});
  }, [load]);
}
