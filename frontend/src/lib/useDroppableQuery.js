import { hashKey, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";

// A query for a heavy read whose component stays mounted when the read is no longer wanted (its tab closed, another choice made).
// React Query only aborts a request nobody observes, and a disabled query still observes, so switching this one off cancels its
// request unless another component wants it. Its queryFn must pass the `signal` on.
export function useDroppableQuery(options) {
  const client = useQueryClient();
  const query = useQuery(options);
  const { enabled } = options;
  const hash = hashKey(options.queryKey);
  useEffect(() => {
    if (!enabled) client.cancelQueries({ type: "inactive", predicate: (cached) => cached.queryHash === hash });
  }, [client, hash, enabled]);
  return query;
}
