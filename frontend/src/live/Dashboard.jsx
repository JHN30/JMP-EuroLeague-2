import { Evolution, EvolutionLegend } from "./components/Evolution";
import { Leaders } from "./components/KeyPlayers";
import { KeyPlayFeed } from "./components/KeyPlays";
import { ShootingPanel } from "./components/ShootingPanel";
import { DetailsButton, Panel, PanelTitle } from "./components/ui";
import { sideCodes } from "./lib/teams";

export default function Dashboard({ game, plays, tabs, open, shooting, onShooting }) {
  const view = shooting === "Chart" ? "shots" : "zones";
  const setView = key => onShooting(key === "shots" ? "Chart" : "Zones");
  const { header, boxscore } = game.data;
  const codes = header ? sideCodes(header) : game.schedule?.tvCodes ?? ["Home", "Away"];
  function link(key) {
    const tab = tabs.find(t => t.key === key);
    return tab && <DetailsButton from={key} tab={tab.label} onOpen={() => open(key)} />;
  }

  return (
    <div className="grid gap-3 lg:grid-cols-2" data-testid="dashboard">
      <Panel>
        <PanelTitle title="Key players">{link("box-score")}</PanelTitle>
        <Leaders boxscore={boxscore} codes={codes} />
      </Panel>
      <Panel>
        <PanelTitle title="Key plays">{link("play-by-play")}</PanelTitle>
        <KeyPlayFeed plays={plays} codes={[header?.homeCode, header?.awayCode]} header={header} gameKey={game.key} />
      </Panel>
      <Panel>
        <PanelTitle title="Score evolution">{link("game-flow")}{link("overview")}</PanelTitle>
        <Evolution game={game} animate />
        <EvolutionLegend game={game} />
      </Panel>
      <Panel>
        <PanelTitle title="Shooting">{link("shooting")}</PanelTitle>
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
      </Panel>
    </div>
  );
}
