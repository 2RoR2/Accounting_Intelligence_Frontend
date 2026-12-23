"use client";

import { useState } from "react";
import { ChartFrame, ChartReadout, SeriesPlot, type ChartSeries } from "@/components/common/charts";
import { compactMoney } from "@/features/common/insights/insights-data";
import type { MoneyChart } from "@/lib/dashboard-charts";
import { cn } from "@/lib/utils";
import { SectionLink, SURFACE } from "./dashboard-parts";

const HEIGHT = 220;

/** One of the dashboard's charts, on UI-17's parts: title, sentence, table, bars by period and the read-out strip. */
export function MoneyChartCard({ title, series, chart, empty, loading, error, onRetry, note, link }: {
  title: string;
  /** What the bars are, for the chart's spoken name. */
  series: string;
  chart: MoneyChart | null;
  /** The sentence to show when there is nothing to draw. */
  empty?: string;
  loading: boolean;
  error?: string;
  onRetry: () => void;
  note?: string;
  link: { href: string; label: string };
}) {
  const [pick, setPick] = useState<number | null>(null);
  const bars: ChartSeries[] = [{ key: "value", label: series, kind: "bar", slot: 1 }];
  const count = chart?.data.length ?? 0;
  const active = Math.max(0, Math.min(pick ?? count - 1, count - 1));
  const column = chart?.columns[active];
  return (
    <div className={cn(SURFACE, "flex flex-col p-4")} data-chart={title}>
      <ChartFrame title={title} summary={chart?.summary ?? ""} table={chart?.table} height={HEIGHT} loading={loading} error={error} onRetry={onRetry}
        empty={!count && (empty ?? "Nothing to show yet.")}>
        {chart && column && (
          <>
            <SeriesPlot data={chart.data} series={bars} xKey="label" domain={[chart.scale.min, chart.scale.max]} ticks={chart.scale.ticks}
              formatTick={compactMoney} active={active} onActive={setPick} height={HEIGHT} thinLabels
              label={`${title} chart. The left and right arrow keys read each column.`} />
            <ChartReadout label={column.title} items={column.items} />
          </>
        )}
      </ChartFrame>
      {note && <p className="m-0 mt-2 text-xs text-ink-muted">{note}</p>}
      <p className="m-0 mt-auto pt-3"><SectionLink href={link.href}>{link.label}</SectionLink></p>
    </div>
  );
}
