import Crest from "../lib/Crest";
import { formatDateTime, formatTimeOfDay } from "../lib/format";
import { roundName, shortRound } from "./teamGames";

export function FixtureRound({ game }) {
  const round = game.roundName || (game.roundNumber != null ? "Round " + game.roundNumber : "");
  const label = [game.phaseCode !== "RS" && game.phaseName, round].filter(Boolean).join(" · ") || game.phaseName;
  return (
    <span className={/^Round \d+$/i.test(label) ? "fixture-round" : "fixture-round stage-round"}>
      <span aria-hidden="true">{label?.replace(/\bRound (\d+)$/i, "R$1")}</span>
      <span className="sr-only">{label}</span>
    </span>
  );
}

export function FixtureTime({ tip }) {
  if (!tip) return <span className="muted text-sm">TBD</span>;
  const date = new Date(tip).toLocaleDateString(undefined, { day: "numeric", month: "short" });
  return (
    <time dateTime={tip} className="team-fixture-time text-sm tabular-nums">
      <span className="sub sr-only">{formatDateTime(tip)}</span>
      <span aria-hidden="true" className="muted">{date}</span>
      <span aria-hidden="true" className="font-semibold">{formatTimeOfDay(tip)}</span>
    </time>
  );
}

// The round where the stage is already chosen: "R19" on screen, "Round 19" when read out.
export function StageRound({ game }) {
  return (
    <span>
      <span aria-hidden="true">{shortRound(game)}</span>
      <span className="sr-only">{roundName(game)}</span>
    </span>
  );
}

// A club's crest, or its letters when there is none or it does not load.
export function ClubCrest({ team, className, header = false }) {
  return (
    <Crest
      url={team?.crestUrl}
      header={header}
      animate={false}
      className={`${className} flex-none`}
      fallback={
        <span aria-hidden="true" className={`${className} grid flex-none place-items-center rounded-full bg-base-300 text-[0.65rem] font-bold uppercase`}>
          {team?.tvCode || team?.clubCode || "TBD"}
        </span>
      }
    />
  );
}
