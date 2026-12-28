import { useEffect, useRef } from "react";
import { Chart } from "../lib/chartSetup";
import { chartTheme, axis, tooltip } from "../lib/chartTheme";
import { useActiveTheme } from "../lib/useActiveTheme";
import { formatDecimal, formatSignedDecimal } from "../lib/format";

// The chart's key. Chart.js's own legend hides a line when it is clicked but leaves that line's average and the shaded gap behind.
function ChartKey() {
  return (
    <ul className="ratings-key">
      <li><i className="bg-primary" /> Offensive rating</li>
      <li><i className="bg-base-content/70" /> Defensive rating</li>
      <li><i className="ratings-key-average" /> Average</li>
      <li><i className="bg-success/30" /> Net ahead</li>
      <li><i className="bg-error/30" /> Net behind</li>
    </ul>
  );
}

// What the club's offense and defense did in each round: offensive and defensive rating (points per 100 possessions) as two lines,
// with the stage averages as two dashed lines in the same colours. The space between the two round lines is that round's net
// rating: shaded green where the offense is above the defense (a positive net), red where it is below, so the gap reads at a glance.
// `rounds`, `offense`, `defense`, `net` and `games` are parallel arrays; a round the club did not play has null ratings and the lines
// span it.
//
// The dots and the lines get thinner as the rounds get more (a season is 38), so the lines stay readable instead of running into one
// band; hovering a round still shows its dot.
export default function RatingsChart({ rounds, offense, defense, net, games, averages }) {
  const canvasRef = useRef(null);
  const theme = useActiveTheme();
  const pointRadius = rounds.length <= 12 ? 4 : rounds.length <= 25 ? 2 : 0;
  const lineWidth = rounds.length <= 25 ? 3 : 2;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    const colours = chartTheme(canvas);
    const primary = colours.primary;
    const defenseColor = colours.mix(colours.text, 70);
    const flat = (value) => rounds.map(() => value);
    // A dashed line at a stage average: no dots and no tooltip entry (the caption gives its value).
    const average = (data, color) => ({
      data,
      borderColor: color,
      backgroundColor: color,
      borderWidth: 1.5,
      borderDash: [6, 4],
      pointRadius: 0,
      pointHoverRadius: 0,
      fill: false,
      isAverage: true,
    });

    const chart = new Chart(canvas, {
      type: "line",
      data: {
        labels: rounds,
        datasets: [
          {
            label: "Offensive rating",
            data: offense,
            borderColor: primary,
            backgroundColor: primary,
            borderWidth: lineWidth,
            pointRadius,
            pointHoverRadius: 4,
            tension: 0.25,
            spanGaps: true,
            fill: {
              target: 1,
              above: colours.mix(colours.success, 28),
              below: colours.mix(colours.error, 28),
            },
          },
          {
            label: "Defensive rating",
            data: defense,
            borderColor: defenseColor,
            backgroundColor: defenseColor,
            borderWidth: lineWidth,
            pointRadius,
            pointHoverRadius: 4,
            tension: 0.25,
            spanGaps: true,
            fill: false,
          },
          { label: "Offense stage average", ...average(flat(averages.offense), primary) },
          { label: "Defense stage average", ...average(flat(averages.defense), defenseColor) },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          x: axis(colours),
          y: axis(colours, { grace: "12%" }),
        },
        plugins: {
          legend: { display: false },
          tooltip: {
            ...tooltip(colours),
            mode: "index",
            intersect: false,
            filter: (item) => !item.dataset.isAverage,
            callbacks: {
              footer: (items) => {
                const index = items[0]?.dataIndex;
                if (index === undefined || net[index] === null) return "";
                return `Net rating ${formatSignedDecimal(net[index])}${games[index] > 1 ? ` · ${games[index]} games` : ""}`;
              },
            },
          },
        },
        interaction: { mode: "index", intersect: false },
      },
    });

    return () => chart.destroy();
  }, [rounds, offense, defense, net, games, averages, theme, pointRadius, lineWidth]);

  const lastPlayed = offense.findLastIndex((value) => value !== null);

  return (
    <div className="rounded-field border border-base-300 bg-base-100/60 p-2 sm:p-3">
      <ChartKey />
      <div className="relative h-56 w-full sm:h-72">
        <canvas
          ref={canvasRef}
          data-point-radius={pointRadius}
          data-average-offense={averages.offense}
          data-average-defense={averages.defense}
          role="img"
          aria-label={`Offensive rating ${formatDecimal(offense[lastPlayed])} and defensive rating ${formatDecimal(defense[lastPlayed])} in ${rounds[lastPlayed]}; stage averages ${formatDecimal(averages.offense)} and ${formatDecimal(averages.defense)}`}
        />
      </div>
    </div>
  );
}
