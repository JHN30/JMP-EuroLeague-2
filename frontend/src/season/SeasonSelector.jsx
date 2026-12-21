import { useQuery } from "@tanstack/react-query";
import { matchPath, useLocation, useNavigate, useParams } from "react-router";
import CompactFilterSelect from "../lib/CompactFilterSelect";
import { getSeasons } from "../lib/api";
import { formatSeasonLabel } from "../lib/format";

export default function SeasonSelector() {
  const { seasonCode } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const seasonsQuery = useQuery({ queryKey: ["seasons"], queryFn: getSeasons });

  if (!seasonsQuery.data) return null;

  function handleChange(event) {
    const nextSeasonCode = event.target.value;
    // Game numbers are only unique within a season.
    if (matchPath("/:seasonCode/games/:gameCode", location.pathname)) {
      navigate(`/${nextSeasonCode}/home`);
      return;
    }

    const segments = location.pathname.split("/");
    segments[1] = nextSeasonCode;
    // Archive- and view-level filters (phase, round, sort, mode...) are tied
    // to the current season, so a season switch drops the old query string.
    navigate({ pathname: segments.join("/") || "/", hash: location.hash });
  }

  return (
    <CompactFilterSelect
      label="Selected season"
      className="touch-target"
      value={seasonCode}
      onChange={handleChange}
    >
      {seasonsQuery.data.seasons.map((season) => (
        <option key={season.seasonCode} value={season.seasonCode}>
          {formatSeasonLabel(season.seasonCode)}
        </option>
      ))}
    </CompactFilterSelect>
  );
}
