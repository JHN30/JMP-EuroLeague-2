import { Link } from "react-router";
import { displayName } from "../lib/playerName";
import { playerPath } from "../lib/pagePaths";

// A player's name as a link to their page. `noComma` shows "Shane Larkin" instead of the stored "Larkin, Shane".
export default function PlayerLink({ seasonCode, phaseCode, player, className = "", noComma = false }) {
  const storedName = player.personName ?? player.personKey;
  const name = noComma ? displayName(storedName) : storedName;
  const path = playerPath(seasonCode, player.personKey, player.personName);
  return (
    <Link to={phaseCode ? { pathname: path, search: "?" + new URLSearchParams({ phase: phaseCode }) } : path} className={`hover:text-primary ${className}`} title={name}>
      {name}
    </Link>
  );
}
