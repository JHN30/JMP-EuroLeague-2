import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getDefaultSeason } from "../lib/api";

async function resolveDefaultSeasonCode(queryClient) {
  const { catalog, seasonCode } = await getDefaultSeason();
  const currentCatalog = queryClient.getQueryState(["seasons"]);
  if (!currentCatalog || (currentCatalog.data === undefined && currentCatalog.fetchStatus === "idle")) {
    // The landing page can reuse the catalog returned with its redirect. Open season pages keep their normal refresh.
    queryClient.setQueryData(["seasons"], catalog);
  }
  return seasonCode;
}

export function useDefaultSeasonCode(enabled = true) {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: ["default-season"],
    queryFn: () => resolveDefaultSeasonCode(queryClient),
    enabled,
  });
}
