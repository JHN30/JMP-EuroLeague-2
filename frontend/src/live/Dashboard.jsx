import { Evolution, EvolutionLegend } from "./components/Evolution";
import { Leaders } from "./components/KeyPlayers";
import { KeyPlayFeed } from "./components/KeyPlays";
import { ShootingPanel } from "./components/ShootingPanel";
import { DetailsButton, Empty, Panel, PanelTitle } from "./components/ui";
import { lagging } from "./lib/sources";
import { sideCodes } from "./lib/teams";

function Note({ children }) {
  return children && <p role="status" className="mb-2 text-xs text-warning">{children}</p>;
}

export default function Dashboard({ game, plays, tabs, open, shooting, onShooting, boxNote }) {
  const view = shooting === "Chart" ? "shots" : "zones";
  const setView = key => onShooting(key === "shots" ? "Chart" : "Zones");
  const { boxscore } = game.data;
  const { sides } = game;
  const codes = sides ? sideCodes(sides) : game.schedule?.tvCodes ?? ["Home", "Away"];
  const missing = { ...game.missing };
  // Without either team's code, recorded plays and shots cannot be shown for a side.
  if (!sides && plays.length) missing.playbyplay ??= missing.header;
  if (!sides && game.data.points?.length) missing.points ??= missing.header;
  const behind = name => game.data[name] && lagging(game, name);
  function link(key) {
    const tab = tabs.find(t => t.key === key);
    return tab && <DetailsButton from={key} tab={tab.label} onOpen={() => open(key)} />;
  }

  return (
    <div className="grid gap-3 lg:grid-cols-2" data-testid="dashboard">
      <Panel>
        <PanelTitle title="Key players">{link("box-score")}</PanelTitle>
        <Note>{boxNote}</Note>
        {missing.boxscore ? <Empty text={missing.boxscore} /> : <Leaders boxscore={boxscore} codes={codes} />}
      </Panel>
      <Panel>
        <PanelTitle title="Key plays">{link("play-by-play")}</PanelTitle>
        <Note>{game.data.playbyplay && game.playsLate && "Play-by-play updates delayed."}</Note>
        {missing.playbyplay ? <Empty text={missing.playbyplay} />
          : <KeyPlayFeed plays={plays} codes={[sides?.homeCode, sides?.awayCode]} header={sides} gameKey={game.key} />}
      </Panel>
      <Panel>
        <PanelTitle title="Score evolution">{link("game-flow")}{link("overview")}</PanelTitle>
        <Note>{behind("evolution") && "Score evolution updates delayed."}</Note>
        {missing.evolution ? <Empty text={missing.evolution} /> : <>
          <Evolution game={game} animate />
          <EvolutionLegend game={game} />
        </>}
      </Panel>
      <Panel>
        <PanelTitle title="Shooting">{link("shooting")}</PanelTitle>
        <Note>{behind("points") && "Shot updates delayed."}</Note>
        {missing.points ? <Empty text={missing.points} /> : <>
        <div role="group" aria-label="Shooting summary" className="flex justify-center gap-1">
          {["zones", "shots"].map(key => (
            <button type="button" key={key} aria-pressed={view === key} onClick={() => setView(key)}
              className="min-h-10 rounded-field px-3 text-sm font-semibold aria-pressed:bg-base-200 aria-pressed:text-primary">
              {key === "shots" ? "Shots" : "Zones"}
            </button>
          ))}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {["home", "away"].map((side, i) => (
            <div key={side} className="min-w-0">
              <h4 className={`text-center font-bold ${i ? "text-secondary" : "text-primary"}`}>{codes[i]}</h4>
              <ShootingPanel game={game} side={side} view={view} onView={setView} />
            </div>
          ))}
        </div>
        </>}
      </Panel>
    </div>
  );
}
