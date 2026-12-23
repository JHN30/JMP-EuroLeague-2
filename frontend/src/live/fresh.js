import { useEffect, useState } from "react";
import { FRESH_MS, INSTANT_OVER } from "./lib/reveal.js";

// A new batch replaces the previous highlight. Initial loads and large catch-ups stay still.
export function useFreshIds(ids, key) {
  const [seen, setSeen] = useState(() => ({ key, ids: new Set(ids), fresh: new Set() }));
  const added = ids.filter(id => !seen.ids.has(id));
  if (seen.key !== key || added.length) {
    const same = seen.key === key;
    setSeen({
      key,
      ids: new Set(same ? [...seen.ids, ...added] : ids),
      fresh: new Set(same && added.length <= INSTANT_OVER ? added : []),
    });
  }

  useEffect(() => {
    if (!seen.fresh.size) return;
    const timer = setTimeout(() => setSeen({ ...seen, fresh: new Set() }), FRESH_MS);
    return () => clearTimeout(timer);
  }, [seen]);
  return seen.fresh;
}
