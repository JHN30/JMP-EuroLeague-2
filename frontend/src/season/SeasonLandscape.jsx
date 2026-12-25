import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { Chart } from "../lib/chartSetup";
import { getAdvancedStandings, getSeasons, getSeasonStandings } from "../lib/api";
import AsyncState from "../lib/AsyncState";
import { axis, chartTheme, tooltip } from "../lib/chartTheme";
import Crest from "../lib/Crest";
import { formatDecimal, formatSeasonLabel, formatSignedDecimal } from "../lib/format";
import { teamPath } from "../lib/pagePaths";
import Panel from "../lib/Panel";
import PanelHeader from "../lib/PanelHeader";
import { ordinal } from "../lib/seasonFormat";
import { useActiveTheme } from "../lib/useActiveTheme";
import { isGroupedTable } from "../standings/standingsGroups";
import { ClubLabel } from "./OverviewExtras";
import { landscapeClubs, luckLists, moverLists, previousSeason } from "./seasonContext";

const PHASE = "RS";
const SMALL_CHART_WIDTH = 560;

// The dashed league-average lines that split the chart into four corners, and each corner's name, drawn under the crests.
function cornersPlugin(average, lineColor, textColor) {
  return {
    id: "landscapeCorners",
    beforeDatasetsDraw(chart) {
      const { ctx, chartArea, scales } = chart;
      // Without a known average there are no lines to draw, only the corner names.
      const x = average == null ? null : scales.x.getPixelForValue(average);
      const y = average == null ? null : scales.y.getPixelForValue(average);
      ctx.save();
      ctx.strokeStyle = lineColor;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      if (x != null && x > chartArea.left && x < chartArea.right) {
        ctx.moveTo(x, chartArea.top);
        ctx.lineTo(x, chartArea.bottom);
      }
      if (y != null && y > chartArea.top && y < chartArea.bottom) {
        ctx.moveTo(chartArea.left, y);
        ctx.lineTo(chartArea.right, y);
      }
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = textColor;
      ctx.font = `600 11px ${Chart.defaults.font.family}`;
      const pad = 6;
      const corners = [
        ["Good at both ends", chartArea.right - pad, chartArea.top + pad, "right", "top"],
        ["Defense first", chartArea.left + pad, chartArea.top + pad, "left", "top"],
        ["Offense first", chartArea.right - pad, chartArea.bottom - pad, "right", "bottom"],
        ["Struggling", chartArea.left + pad, chartArea.bottom - pad, "left", "bottom"],
      ];
      for (const [label, cornerX, cornerY, align, baseline] of corners) {
        ctx.textAlign = align;
        ctx.textBaseline = baseline;
        ctx.fillText(label, cornerX, cornerY);
      }
      ctx.restore();
    },
  };
}

// Every club of the Regular Season table by offensive rating (across) and defensive rating (up, reversed: fewer points allowed
// is higher). Each point is the club's crest once it has loaded, a dot until then or when it fails.
function TeamLandscape({ clubs, average, seasonCode }) {
  const [choice, select] = useState(null);
  const ranked = [...clubs].sort((a, b) => b.netRating - a.netRating);
  const selected = clubs.find(club => club.clubCode === choice) ?? ranked[0];
  const chartRef = useRef(null);
  const canvasRef = useRef(null);
  const theme = useActiveTheme();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || clubs.length < 2) return undefined;
    const colours = chartTheme(canvas);
    const size = canvas.clientWidth < SMALL_CHART_WIDTH ? 20 : 26;
    const styles = clubs.map(() => "circle");
    const chart = new Chart(canvas, {
      type: "scatter",
      plugins: [
        cornersPlugin(average, colours.strongGrid, colours.mix(colours.text, 60)),
        {
          id: "selectedClub",
          afterDatasetsDraw(instance) {
            const { ctx, data } = instance;
            const point = instance.getDatasetMeta(0).data[data.selectedIndex];
            if (!point) return;
            ctx.save();
            ctx.beginPath();
            ctx.arc(point.x, point.y, size / 2 + 3, 0, 2 * Math.PI);
            ctx.lineWidth = 2;
            ctx.strokeStyle = colours.primary;
            ctx.stroke();
            ctx.restore();
          },
        },
      ],
      data: {
        datasets: [
          {
            data: clubs.map((club) => ({ x: club.offensiveRating, y: club.defensiveRating, club })),
            pointStyle: styles,
            pointRadius: size / 3,
            pointHoverRadius: size / 3 + 2,
            backgroundColor: colours.primary,
            borderColor: colours.primary,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        onClick: (_, hits) => {
          if (hits.length) select(clubs[hits[0].index].clubCode);
        },
        layout: { padding: 4 },
        scales: {
          x: axis(colours, { grace: 1.5, title: { display: true, text: "Offensive rating", color: colours.text } }),
          y: axis(colours, { reverse: true, grace: 1.5, title: { display: true, text: "Defensive rating", color: colours.text } }),
        },
        plugins: {
          legend: { display: false },
          tooltip: {
            ...tooltip(colours),
            callbacks: {
              title: (items) => items[0].raw.club.name,
              label: (item) => {
                const { club } = item.raw;
                return [
                  `Offensive rating ${formatDecimal(club.offensiveRating)}`,
                  `Defensive rating ${formatDecimal(club.defensiveRating)}`,
                  `Net rating ${formatSignedDecimal(club.netRating)}`,
                ];
              },
            },
          },
        },
      },
    });

    chartRef.current = chart;
    // Crests load after the chart is drawn; each replaces its dot, scaled to fit the point's box without stretching.
    let active = true;
    clubs.forEach((club, index) => {
      if (!club.crestUrl) return;
      const image = new Image();
      image.onload = () => {
        if (!active) return;
        const scale = size / Math.max(image.naturalWidth, image.naturalHeight, 1);
        image.width = Math.round(image.naturalWidth * scale);
        image.height = Math.round(image.naturalHeight * scale);
        styles[index] = image;
        chart.update("none");
      };
      image.src = club.crestUrl;
    });
    return () => {
      active = false;
      chartRef.current = null;
      chart.destroy();
    };
  }, [clubs, average, theme]);

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || !selected) return;
    chart.data.selectedIndex = clubs.indexOf(selected);
    chart.update("none");
  }, [clubs, selected, theme]);
  const label = ranked.length > 1
    ? `Clubs by offensive and defensive rating. Best net rating: ${ranked[0].name}, ${formatSignedDecimal(ranked[0].netRating)}; worst: ${ranked.at(-1).name}, ${formatSignedDecimal(ranked.at(-1).netRating)}.`
    : "Clubs by offensive and defensive rating.";

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <small>Regular season · Ratings per 100 possessions</small>
        <select aria-label="Selected team" className="select select-sm w-auto max-w-full" value={selected.clubCode} onChange={event => select(event.target.value)}>
          {ranked.map(club => <option key={club.clubCode} value={club.clubCode}>{club.name}</option>)}
        </select>
      </div>
      <div className="relative mt-2 min-h-72 min-w-0 flex-1 overflow-hidden">
        <canvas ref={canvasRef} role="img" aria-label={label} />
      </div>
      <div className="rating-detail mt-2 border-t border-base-300 pt-2" aria-live="polite">
        <Link className="panel-link" to={teamPath(seasonCode, selected)}>{selected.name} →</Link>
        <dl className="venue-numbers">
          <div><dt>Offense</dt><dd>{formatDecimal(selected.offensiveRating)}</dd></div>
          <div><dt>Defense</dt><dd>{formatDecimal(selected.defensiveRating)}</dd></div>
          <div><dt>Net</dt><dd>{formatSignedDecimal(selected.netRating)}</dd></div>
        </dl>
      </div>
    </>
  );
}

// A club's line in a list: crest, its label (TV code on a phone, short name from sm) opening its page, a detail and a number in
// fixed right-aligned slots.
function ClubRow({ seasonCode, club, detail, value }) {
  return (
    <li className="flex items-center gap-2 py-2 text-sm">
      <span className="flex h-6 w-6 flex-none items-center justify-center">
        <Crest url={club.crestUrl} animate={false} className="h-6 w-6" />
      </span>
      <Link to={teamPath(seasonCode, { clubCode: club.clubCode, name: club.name })} className="min-w-0 flex-1 truncate font-medium hover:text-primary">
        <ClubLabel seasonCode={seasonCode} clubCode={club.clubCode} tvCodes={club.tvCode} fullName={club.name} />
      </Link>
      <span className="muted flex-none text-right text-xs tabular-nums">{detail}</span>
      <span className="w-10 flex-none text-right font-semibold tabular-nums">{value}</span>
    </li>
  );
}

function ClubList({ title, children }) {
  return (
    <div className="min-w-0">
      <h3 className="micro-label mb-1">{title}</h3>
      <ul>{children}</ul>
    </div>
  );
}

function Achievers({ seasonCode, clubs, movers, previous }) {
  // Without movers (a grouped table, or the first season) the luck lists run to five, so the panel keeps pace with the chart.
  const { lucky, unlucky } = luckLists(clubs, movers ? 3 : 5);
  return (
    <div className="flex flex-1 flex-col justify-evenly gap-4">
      <small>Expected wins are estimated from points scored and allowed in the regular season.</small>
      {lucky.length > 0 || unlucky.length > 0 ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <ClubList title="More wins than expected">
            {lucky.map((club) => (
              <ClubRow key={club.clubCode} seasonCode={seasonCode} club={club} detail={`${club.wins}-${club.losses ?? "—"}`} value={formatSignedDecimal(club.luck)} />
            ))}
          </ClubList>
          <ClubList title="Fewer wins than expected">
            {unlucky.map((club) => (
              <ClubRow key={club.clubCode} seasonCode={seasonCode} club={club} detail={`${club.wins}-${club.losses ?? "—"}`} value={formatSignedDecimal(club.luck)} />
            ))}
          </ClubList>
        </div>
      ) : null}
      {movers ? (
        <div className="grid gap-4 border-t border-base-300 pt-3 sm:grid-cols-2">
          <ClubList title={`Climbed most since ${formatSeasonLabel(previous)}`}>
            {movers.risers.map((club) => (
              <ClubRow key={club.clubCode} seasonCode={seasonCode} club={club} detail={`${ordinal(club.from)} → ${ordinal(club.to)}`} value={`↑${club.change}`} />
            ))}
          </ClubList>
          <ClubList title={`Fell most since ${formatSeasonLabel(previous)}`}>
            {movers.fallers.map((club) => (
              <ClubRow key={club.clubCode} seasonCode={seasonCode} club={club} detail={`${ordinal(club.from)} → ${ordinal(club.to)}`} value={`↓${-club.change}`} />
            ))}
          </ClubList>
        </div>
      ) : null}
    </div>
  );
}

// The Team landscape and the Over- and under-achievers, side by side at one height from lg. Both read the Regular Season's
// advanced standings and table; the movers also read last season's table.
export default function SeasonLandscape({ seasonCode }) {
  const advancedQuery = useQuery({ queryKey: ["advanced-standings-overview", seasonCode, PHASE], queryFn: () => getAdvancedStandings(seasonCode, { scope: PHASE }) });
  const standingsQuery = useQuery({ queryKey: ["standings", seasonCode, PHASE], queryFn: () => getSeasonStandings(seasonCode, PHASE) });
  const seasonsQuery = useQuery({ queryKey: ["seasons"], queryFn: getSeasons });
  const previous = previousSeason(seasonsQuery.data?.seasons ?? [], seasonCode);
  const previousStandingsQuery = useQuery({
    queryKey: ["standings", previous, PHASE],
    queryFn: () => getSeasonStandings(previous, PHASE),
    enabled: Boolean(previous),
  });

  const standings = standingsQuery.data?.standings;
  const previousStandings = previousStandingsQuery.data?.standings ?? [];
  // Kept between renders, so the chart is drawn again only when its data changes.
  const { clubs, average } = useMemo(() => landscapeClubs(advancedQuery.data, standings), [advancedQuery.data, standings]);
  // Group tables rank clubs within their group, so a place cannot be compared across seasons.
  const movers = previous && !isGroupedTable(standings ?? []) && !isGroupedTable(previousStandings) ? moverLists(standings, previousStandings) : null;

  const loading = advancedQuery.isLoading || standingsQuery.isLoading;
  const failed = advancedQuery.isError || standingsQuery.isError;
  const status = loading ? "loading" : failed ? "error" : clubs.length < 2 ? "empty" : "ready";
  const retry = () => {
    advancedQuery.refetch();
    standingsQuery.refetch();
  };
  const state = (skeleton) => ({
    status,
    compact: true,
    message: failed ? "Could not load the team ratings." : "No games played yet.",
    onRetry: retry,
    skeleton,
  });

  return (
    <div className="grid gap-6 lg:grid-cols-2 lg:gap-4">
      <Panel as="section" className="flex h-full min-w-0 flex-col p-4">
        <PanelHeader compact title="Team landscape" />
        <AsyncState {...state(<div className="skeleton h-80 lg:h-96" aria-hidden="true" />)}>
          <TeamLandscape seasonCode={seasonCode} clubs={clubs} average={average} />
        </AsyncState>
      </Panel>
      <Panel as="section" className="flex h-full min-w-0 flex-col p-4">
        <PanelHeader compact title="Over- and under-achievers" />
        <AsyncState {...state(<div className="skeleton h-80" aria-hidden="true" />)}>
          <Achievers seasonCode={seasonCode} clubs={clubs} movers={movers} previous={previous} />
        </AsyncState>
      </Panel>
    </div>
  );
}
