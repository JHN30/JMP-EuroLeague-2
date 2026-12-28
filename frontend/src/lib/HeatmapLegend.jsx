import { efficiencyRamp } from "./chartHelpers";

const STOPS = [0, 20, 40, 60, 80, 100];
const SCALE = `linear-gradient(to right in oklab, ${STOPS.map((stop) => `${efficiencyRamp(stop)} ${stop}%`).join(", ")})`;
const TICKS = [0, 25, 50, 75, 100];

// The zones' colour scale: a bar from 0 to 100% with its marks underneath, fewer of them where enlarged text needs the room.
export default function HeatmapLegend() {
  return (
    <div className="@container w-full max-w-md mx-auto text-xs">
      <div className="flex items-start gap-2.5">
        <span className="-mt-0.5 font-semibold">FG%</span>
        <div className="min-w-0 flex-1">
          <div aria-hidden="true" className="h-3 rounded-full" style={{ background: SCALE }} />
          <div className="mt-1 flex justify-between tabular-nums">
            {TICKS.map((tick) => (
              <span key={tick} className={tick % 50 ? "@max-[15rem]:hidden" : ""}>
                {tick}%
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
