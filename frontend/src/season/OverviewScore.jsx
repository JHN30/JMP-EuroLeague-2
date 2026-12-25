import Crest from "../lib/Crest";

export default function OverviewScore({ game, fullNames = false }) {
  const label = team => (fullNames ? team?.name : team?.abbreviatedName) ?? team?.name ?? team?.clubCode ?? "TBD";
  return (
    <span className="scoreline">
      <span className="squad"><span>{label(game.localTeam)}</span><Crest url={game.localTeam?.crestUrl} className="h-7 w-7" keepSlot eager animate={false} /></span>
      <span className="digits"><b className={game.localScore > game.roadScore ? "won" : ""}>{game.localScore}</b>–<b className={game.roadScore > game.localScore ? "won" : ""}>{game.roadScore}</b></span>
      <span className="squad"><Crest url={game.roadTeam?.crestUrl} className="h-7 w-7" keepSlot eager animate={false} /><span>{label(game.roadTeam)}</span></span>
    </span>
  );
}
