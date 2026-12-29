// Axis labels are native controls, so touch, hover and keyboard expose the same numbers.
function point(index, radius) {
  const angle = index * Math.PI / 3;
  return [150 + Math.sin(angle) * radius, 150 - Math.cos(angle) * radius];
}

export default function CompareRadar({ axes, available, active, onSelect }) {
  const polygon = (radius) => axes.map((axis, i) => point(i, radius(axis)).join(",")).join(" ");
  return (
    <div className="profile-chart" role="group" aria-label="Compare profile measures">
      <svg viewBox="0 0 300 300" aria-hidden="true">
        {[.25, .5, .75, 1].map((n) => (
          <polygon className="profile-grid" key={n} points={polygon(() => 144 * n)} />
        ))}
        {axes.map((axis, i) => {
          const [x, y] = point(i, 144);
          return <line className="profile-grid" key={axis.axis} x1="150" y1="150" x2={x} y2={y} />;
        })}
        {["a", "b"].map((side, index) => available[index] && (
          <g key={side} className={`side-${side}`}>
            <polygon points={polygon((row) => row[side].percentile * 1.44)} className="profile-shape" strokeDasharray={index ? "7 4" : undefined} />
            {axes.map((row, i) => {
              const [x, y] = point(i, row[side].percentile * 1.44);
              return <circle key={row.axis} cx={x} cy={y} r={i === active ? 7 : 4.5} fill="currentColor" stroke="var(--color-base-100)" strokeWidth="1.5" />;
            })}
          </g>
        ))}
      </svg>
      {axes.map(({ axis, a, b }, i) => (
        <button
          type="button"
          key={axis}
          aria-pressed={active === i}
          onFocus={() => onSelect(i)}
          onMouseEnter={() => onSelect(i)}
          onClick={() => onSelect(i)}
        >
          {axis}
          <span className="sr-only"> · percentiles {a?.percentile ?? "unavailable"} and {b?.percentile ?? "unavailable"}</span>
        </button>
      ))}
    </div>
  );
}
