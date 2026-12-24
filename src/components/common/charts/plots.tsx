"use client";

import { useEffect, useId, useState, type KeyboardEvent } from "react";
import {
  Area, Bar, BarChart, CartesianGrid, ComposedChart, Line, Pie, PieChart, ReferenceArea, ReferenceLine, useActiveTooltipLabel,
  usePlotArea, XAxis, YAxis, ZIndexLayer,
} from "recharts";
import { ChartContainer } from "@/components/ui/chart";
import { chartColor, rowColor, MUTED_COLOR, type ChartDatum, type ChartMarker, type ChartRow, type ChartSeries } from "./types";

/**
 * The drawings themselves (UI-17). This and src/components/ui/chart.tsx are the only files that import recharts, and
 * `lazy.tsx` is the only file that imports this one.
 *
 * No fragment (<>…</>) inside a chart: Recharts reads its children with a react-is that does not know React 19's.
 */

const DATA_MS = 400; // --duration-data
const EASE = "ease-out" as const;

/**
 * The marks draw in once, when the chart first appears. Recharts would play it again on every change of props (a bar
 * redraws when another column is picked), so it is switched off after the first run. "auto" leaves it off when the
 * reader has asked for less motion.
 */
function useIntro() {
  const [intro, setIntro] = useState(true);
  useEffect(() => {
    const timer = setTimeout(() => setIntro(false), DATA_MS + 100);
    return () => clearTimeout(timer);
  }, []);
  return { isAnimationActive: intro ? ("auto" as const) : false, animationBegin: 0, animationDuration: DATA_MS, animationEasing: EASE };
}

/** Nothing is drawn until the container has been measured, so the marks start in their final places. */
const UNMEASURED = { width: -1, height: -1 };

export type SeriesPlotProps = {
  data: ChartDatum[];
  series: ChartSeries[];
  /** The field of `data` holding each column's label. */
  xKey: string;
  domain: [number, number];
  ticks: number[];
  /** The short text on the axis, such as "RM 20K". The full figure belongs in the read-out. */
  formatTick: (value: number) => string;
  markers?: ChartMarker[];
  active: number;
  onActive: (index: number) => void;
  /** What a screen reader calls the chart. */
  label: string;
  /** Leaves out column names that would run into each other, keeping the first and last. The read-out and the table have all. */
  thinLabels?: boolean;
  /** A dashed line across the chart at this figure, such as a minimum balance (FE-07). */
  limit?: number;
  /** Makes the columns pickable: a click, a tap, or Enter or Space on the column the arrows have reached (FE-07). */
  onPick?: (index: number) => void;
};

/** Tells the page which column the pointer, a tap or an arrow key has reached. Leaving the chart reports nothing. */
function ActiveColumn({ labels, onActive }: { labels: string[]; onActive: (index: number) => void }) {
  const label = useActiveTooltipLabel();
  const index = label === undefined ? -1 : labels.indexOf(String(label));
  useEffect(() => {
    if (index >= 0) onActive(index);
    // Only a move counts, not a new callback.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index]);
  return null;
}

function MoneyAxis({ domain, ticks, formatTick }: Pick<SeriesPlotProps, "domain" | "ticks" | "formatTick">) {
  // Room for the longest label, about 7 px a character: a cut label would lose its minus sign first.
  const width = 15 + Math.ceil(7.2 * Math.max(0, ...ticks.map((tick) => formatTick(tick).length)));
  return <YAxis width={width} domain={domain} ticks={ticks} interval={0} tickFormatter={formatTick} tickLine={false} axisLine={false} tickMargin={6} />;
}

function Bars({ series, columns, patternId, intro }: { series: ChartSeries[]; columns: number; patternId: string; intro: ReturnType<typeof useIntro> }) {
  const plot = usePlotArea();
  if (!plot) return null;
  const size = Math.max(6, Math.min(30, (plot.width / columns) * (series.length > 1 ? 0.27 : 0.5)));
  return series.map((item) => (
    <Bar
      key={item.key}
      dataKey={item.key}
      name={item.label}
      barSize={size}
      radius={2}
      minPointSize={(value) => (value ? 1 : 0)}
      fill={item.mark === "hatch" ? `url(#${patternId}-${item.slot})` : chartColor(item.slot)}
      stroke={item.mark === "hatch" ? chartColor(item.slot) : undefined}
      {...intro}
    />
  ));
}

function Markers({ markers, columns }: { markers: ChartMarker[]; columns: number }) {
  const plot = usePlotArea();
  if (!plot) return null;
  return markers.map((marker) => (
    <g key={marker.index} className="chart-marker" transform={`translate(${plot.x + (plot.width / columns) * (marker.index + 0.5)} ${plot.y - 14})`}>
      <path d="M0 -10 L10 0 L0 10 L-10 0 Z" fill="var(--chart-flag, var(--color-warn))" />
      <text y="4" textAnchor="middle" fill="var(--chart-on-flag, var(--color-surface))" className="text-xs font-semibold">{marker.text}</text>
    </g>
  ));
}

/**
 * One clear target over each column, marker included. Not the chart's own click: Recharts works out the column under
 * the pointer a frame late, so a quick click or a tap would have none. The targets lie over every mark (Recharts puts
 * its labels highest, at 2000), so a click on a bar, a dot or the line counts too.
 */
function Picks({ columns, onPick }: { columns: number; onPick: (index: number) => void }) {
  const plot = usePlotArea();
  if (!plot) return null;
  const width = plot.width / columns;
  return (
    <ZIndexLayer zIndex={3000}>
      {Array.from({ length: columns }, (_, index) => (
        <rect key={index} className="chart-pick cursor-pointer" x={plot.x + width * index} y={0} width={width} height={plot.y + plot.height}
          fill="transparent" onClick={() => onPick(index)} />
      ))}
    </ZIndexLayer>
  );
}

export function SeriesPlotInner({ data, series, xKey, domain, ticks, formatTick, markers = [], active, onActive, label, thinLabels, limit, onPick }: SeriesPlotProps) {
  const patternId = `hatch${useId().replace(/[^\w-]/g, "")}`;
  const intro = useIntro();
  const labels = data.map((row) => String(row[xKey]));
  const bars = series.filter((item) => item.kind === "bar");
  const bands = series.filter((item) => item.kind === "band");
  const lines = series.filter((item) => item.kind === "line" || item.kind === "area");

  const dot = (item: ChartSeries) => function Dot({ cx, cy, index, value }: { cx?: number; cy?: number; index?: number; value?: unknown }) {
    const at = Array.isArray(value) ? value[1] : value;
    if (cx == null || cy == null || at == null) return <g key={index} />;
    return (
      <circle key={index} className="chart-dot" cx={cx} cy={cy} r={index === active ? 5 : 3.5} strokeWidth={2}
        fill="var(--color-surface)" stroke={Number(at) < 0 ? "var(--color-danger)" : chartColor(item.slot)} />
    );
  };

  // Recharts would take Enter as "stop reading this column", so a pick is caught before it gets there.
  const pickByKey = onPick && ((event: KeyboardEvent) => {
    if ((event.key !== "Enter" && event.key !== " ") || active < 0 || active >= data.length) return;
    event.preventDefault();
    event.stopPropagation();
    onPick(active);
  });

  return (
    <ChartContainer className="aspect-auto size-full" initialDimension={UNMEASURED} onKeyDownCapture={pickByKey}>
      <ComposedChart data={data} margin={{ top: markers.length ? 26 : 14, right: 10, bottom: 0, left: 0 }} barGap={2} accessibilityLayer aria-label={label}>
        <defs>
          {bars.filter((item) => item.mark === "hatch").map((item) => (
            <pattern key={item.key} id={`${patternId}-${item.slot}`} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect width="6" height="6" fill={chartColor(item.slot)} fillOpacity={0.25} />
              <rect width="3" height="6" fill={chartColor(item.slot)} />
            </pattern>
          ))}
        </defs>
        <CartesianGrid vertical={false} stroke="var(--color-chart-grid)" />
        {labels[active] !== undefined && (
          <ReferenceArea x1={labels[active]} x2={labels[active]} fill="var(--color-surface-inset)" fillOpacity={0.8} radius={6} zIndex={-50} />
        )}
        <XAxis dataKey={xKey} interval={thinLabels ? "preserveStartEnd" : 0} tickLine={false} axisLine={false} tickMargin={8} />
        <MoneyAxis domain={domain} ticks={ticks} formatTick={formatTick} />
        <ReferenceLine y={0} stroke="var(--color-chart-axis)" strokeOpacity={0.7} />
        {bands.map((item) => (
          <Area key={item.key} className="chart-band" type="linear" dataKey={item.key} name={item.label} stroke="none" fill={chartColor(item.slot)} fillOpacity={0.18}
            dot={false} activeDot={false} {...intro} />
        ))}
        <Bars series={bars} columns={data.length} patternId={patternId} intro={intro} />
        {lines.map((item) =>
          item.kind === "area" ? (
            <Area key={item.key} type="linear" dataKey={item.key} name={item.label} connectNulls stroke={chartColor(item.slot)} strokeWidth={2.5}
              strokeDasharray={item.mark === "dash" ? "6 4" : undefined} fill={chartColor(item.slot)} fillOpacity={0.15} dot={dot(item)} activeDot={false} {...intro} />
          ) : (
            <Line key={item.key} type="linear" dataKey={item.key} name={item.label} connectNulls stroke={chartColor(item.slot)} strokeWidth={2.5}
              strokeDasharray={item.mark === "dash" ? "6 4" : undefined} dot={dot(item)} activeDot={false} {...intro} />
          ),
        )}
        {limit !== undefined && (
          <ReferenceLine className="chart-limit" y={limit} stroke="var(--color-warn)" strokeWidth={1.5} strokeDasharray="6 4" ifOverflow="hidden" />
        )}
        <Markers markers={markers} columns={data.length} />
        {onPick && <Picks columns={data.length} onPick={onPick} />}
        <ActiveColumn labels={labels} onActive={onActive} />
      </ComposedChart>
    </ChartContainer>
  );
}

export type BarsPlotProps = { rows: ChartRow[] };

/** The bars behind a ranked list: one band for each row, the largest full width, every bar at least a sliver. */
export function BarsPlot({ rows }: BarsPlotProps) {
  const intro = useIntro();
  const largest = Math.max(0, ...rows.map((row) => row.value));
  const data = rows.map((row) => ({ key: row.key, length: Math.max(row.value, largest * 0.02), fill: row.muted ? MUTED_COLOR : chartColor(1) }));
  return (
    <ChartContainer className="aspect-auto size-full" initialDimension={UNMEASURED}>
      <BarChart data={data} layout="vertical" margin={{ top: 0, right: 0, bottom: 0, left: 0 }} accessibilityLayer={false}>
        <XAxis type="number" hide domain={[0, largest || 1]} />
        <YAxis type="category" dataKey="key" hide />
        <Bar dataKey="length" barSize={10} radius={5} background={{ fill: "var(--color-surface-inset)", radius: 5 }} {...intro} />
      </BarChart>
    </ChartContainer>
  );
}

export type RingPlotProps = { rows: ChartRow[]; active: string | null; onActive: (key: string | null) => void };

/** The ring of a donut. A slice under 4% of the whole has no room for its number; the list still has it. */
export function RingPlot({ rows, active, onActive }: RingPlotProps) {
  const intro = useIntro();
  const data = rows.map((row, index) => ({
    key: row.key, value: row.value, fill: rowColor(row, index), fillOpacity: active && active !== row.key ? 0.35 : 1,
  }));
  return (
    <ChartContainer className="aspect-auto size-full" initialDimension={UNMEASURED}>
      <PieChart margin={{ top: 0, right: 0, bottom: 0, left: 0 }} accessibilityLayer={false}>
        <Pie
          data={data}
          dataKey="value"
          nameKey="key"
          innerRadius={52}
          outerRadius={79}
          startAngle={90}
          endAngle={-270}
          stroke="var(--color-surface)"
          strokeWidth={2}
          rootTabIndex={-1}
          labelLine={false}
          label={({ cx, cy, midAngle, percent, index }) => {
            if (midAngle === undefined || (percent ?? 0) < 0.04) return null;
            const angle = (-midAngle * Math.PI) / 180;
            return (
              <text x={Number(cx) + 87 * Math.cos(angle)} y={Number(cy) + 87 * Math.sin(angle)} textAnchor="middle" dominantBaseline="central"
                fill="var(--color-ink-muted)" className="text-xs">
                {(index ?? 0) + 1}
              </text>
            );
          }}
          onMouseEnter={(_, index) => onActive(rows[index]?.key ?? null)}
          onMouseLeave={() => onActive(null)}
          {...intro}
        />
      </PieChart>
    </ChartContainer>
  );
}
