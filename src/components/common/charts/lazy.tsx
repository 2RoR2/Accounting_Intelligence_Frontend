"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import type { BarsPlotProps, RingPlotProps, SeriesPlotProps } from "./plots";

/**
 * The plots, on demand. `plots.tsx` is the only file that brings in the chart library, and this is the only file that
 * asks for it, with `next/dynamic`: a page with no chart loads none of it, and a page with several loads it once.
 */
const loading = () => (
  <div data-slot="chart-skeleton" role="status" aria-label="Loading the chart" className="size-full rounded-container bg-surface-inset" />
);

const makePlots = () => ({
  Series: dynamic(() => import("./plots").then((module) => module.SeriesPlotInner), { ssr: false, loading }),
  Bars: dynamic(() => import("./plots").then((module) => module.BarsPlot), { ssr: false, loading }),
  Ring: dynamic(() => import("./plots").then((module) => module.RingPlot), { ssr: false, loading }),
});

let plots = makePlots();

/** After a failed download: a lazy component remembers its failure for ever, so "Try again" needs new ones. */
export function reloadPlots() {
  plots = makePlots();
}

/**
 * Line, area and bar, alone or mixed, on one money axis. The column labels under `xKey` must all be different. The
 * chart is one Tab stop; the left and right arrows move along it. `onActive` is told the column pointed at, tapped or
 * reached by an arrow, and the pick stays when the pointer leaves. Without `height` it is 250 px in a narrow
 * container and 300 px in a wide one.
 */
export function SeriesPlot({ height, ...props }: SeriesPlotProps & { height?: number }) {
  const [Plot] = useState(() => plots.Series);
  return (
    <div className="@container min-w-0">
      <div data-slot="series-plot" className={height === undefined ? "h-[250px] @min-[520px]:h-[300px]" : undefined} style={{ height }}>
        <Plot {...props} />
      </div>
    </div>
  );
}

export function LazyBars(props: BarsPlotProps) {
  const [Plot] = useState(() => plots.Bars);
  return <Plot {...props} />;
}

export function LazyRing(props: RingPlotProps) {
  const [Plot] = useState(() => plots.Ring);
  return <Plot {...props} />;
}
