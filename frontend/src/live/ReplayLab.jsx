import { useEffect, useState } from "react";
import { Link } from "react-router";
import Panel from "../lib/Panel";
import SourceHealth from "./SourceHealth";
import LiveAnalysis from "./LiveAnalysis";
import { LiveMatch } from "./LiveMatch";
import { stamp } from "./lib/format";
import { freshFor } from "./lib/sources";
import { example, readRecording, RecordingError } from "./replay";

function Controls({ recording, position, seek }) {
  const { start, tip, end } = recording;
  const [speed, setSpeed] = useState(1);
  const [running, setRunning] = useState(false);
  const playing = running && position < end;
  useEffect(() => {
    if (!playing) return;
    let previous = performance.now();
    const timer = setInterval(() => {
      const now = performance.now();
      const delta = (now - previous) * speed;
      previous = now;
      seek(at => Math.min(end, at + delta));
    }, 250);
    return () => clearInterval(timer);
  }, [end, playing, seek, speed]);

  function jump(at) {
    setRunning(false);
    seek(at);
  }
  return <>
    <div className="flex flex-wrap items-center gap-3">
      <button type="button" className="btn btn-primary btn-sm w-20" disabled={start === end} onClick={() => {
        if (position === end) seek(start);
        setRunning(!playing);
      }}>{playing ? "Pause" : "Play"}</button>
      <time className="text-sm tabular-nums">{stamp(position)}</time>
      <input type="range" className="range range-xs min-w-28 flex-1" aria-label="Replay position"
        min={start} max={end} step="any" value={position} aria-valuetext={stamp(position)}
        onChange={event => jump(Number(event.target.value))} />
      <select className="select select-sm w-auto" aria-label="Playback speed" value={speed}
        onChange={event => setSpeed(Number(event.target.value))}>
        {[1, 2, 5, 10, 30, 50].map(n => <option key={n} value={n}>{n}x speed</option>)}
      </select>
    </div>
    <div className="flex flex-wrap gap-1">
      <button className="btn btn-ghost btn-sm" onClick={() => jump(start)}>Pregame</button>
      {tip != null && <button className="btn btn-ghost btn-sm" onClick={() => jump(tip)}>Tip-off</button>}
      <button className="btn btn-ghost btn-sm" onClick={() => jump(end)}>Final state</button>
    </div>
  </>;
}

function Game({ recording }) {
  const [position, seek] = useState(recording.start);
  const frame = recording.frames.findLast(item => item.at <= position);
  const { header: h } = frame.data;
  const fixture = {
    gameCode: Number(frame.game),
    localTeam: { name: h?.home || "Home", clubCode: h?.homeCode, tvCode: h?.tvCodes[0] },
    roadTeam: { name: h?.away || "Away", clubCode: h?.awayCode, tvCode: h?.tvCodes[1] },
  };
  const { validAt } = frame.sources.header;
  // A seek can cross a freshness deadline even when no new checks were recorded.
  const delayed = frame.halted || !validAt || position - Date.parse(validAt) > freshFor(frame.phase);
  const view = { ...frame, validAt, delayed, elapsed: h?.elapsed };
  return <>
    <Panel className="grid min-w-0 gap-2 p-3">
      <Controls recording={recording} position={position} seek={seek} />
    </Panel>
    <Panel as="section" aria-label="Replay scoreboard">
      <LiveMatch game={fixture} view={view} now={position} large />
    </Panel>
    <SourceHealth view={view} position={position} />
    <LiveAnalysis fixture={fixture} view={view} season={frame.season} position={position} />
  </>;
}

export default function ReplayLab() {
  const [recording, setRecording] = useState(example);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);
  const [sample, setSample] = useState(true);
  async function load(file) {
    setBusy(true);
    setError("");
    try {
      setRecording(file ? await readRecording(file) : example());
      setVersion(n => n + 1);
      setSample(!file);
    } catch (err) {
      setError(err instanceof RecordingError ? "Choose a valid game recording with observations." : "Could not open this recording. Try again.");
    } finally {
      setBusy(false);
    }
  }
  return <div className="grid min-w-0 grid-cols-1 gap-3">
    <header className="flex flex-wrap items-center justify-between gap-2">
      <div><h1 className="text-xl font-bold">Replay lab</h1>
        <p className="muted text-sm">Offline playback · {recording.key} · {sample ? "Sample game" : "This browser only"}</p>
      </div>
      <Link className="btn btn-outline btn-sm" to="." replace>Exit replay</Link>
    </header>
    <div className="flex flex-wrap items-center gap-2">
      <label className="text-sm font-semibold" htmlFor="recording">Local recording (.json or .json.gz)</label>
      <input className="file-input file-input-sm min-w-0 max-w-full" id="recording" type="file" disabled={busy}
        accept=".json,.gz" aria-invalid={!!error} aria-describedby={error ? "recording-error" : undefined}
        onChange={event => {
          const file = event.target.files[0];
          event.target.value = "";
          if (file) load(file);
        }} />
      <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => load(null)}>Use sample</button>
    </div>
    {error && <p role="alert" className="text-error" id="recording-error">{error}</p>}
    {busy ? <p role="status">Loading recording</p> : <Game recording={recording} key={version} />}
  </div>;
}
