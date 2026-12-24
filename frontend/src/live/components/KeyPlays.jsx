import { useFreshIds } from "../fresh.js";
import { momentRow, teamKeyPlays } from "../lib/moments.js";
import { EventRow } from "./events.jsx";
import { Empty } from "./ui.jsx";

const FEED_ROWS = 5;

export function KeyPlayFeed({ plays, codes, header, gameKey }) {
  const moments = teamKeyPlays(plays, codes, FEED_ROWS, header);
  const fresh = useFreshIds(
    moments.map((m) => m.id),
    gameKey,
  );
  return (
    <div className="-mx-2 mt-1 px-2" data-testid="key-plays">
      {moments.map((m) => (
        <EventRow key={m.id} row={momentRow(m)} header={header} fresh={fresh.has(m.id)} compact chip />
      ))}
      {!moments.length && <Empty text="No key plays received yet." />}
    </div>
  );
}
