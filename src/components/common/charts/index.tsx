/**
 * The chart parts (UI-17). Import from here, never from `plots.tsx`: that file brings in the chart library, and only
 * `lazy.tsx` may ask for it. They are not exported from `common/ui`, so a page with no chart loads none of this.
 * How to use each one: docs/DESIGN_SYSTEM.md, section 3.1.
 */
export { ChartFrame, type ChartFrameProps } from "./chart-frame";
export { ChartKey, ChartReadout } from "./chart-readout";
export { SeriesPlot } from "./lazy";
export { DonutPlot, RankedBars } from "./rows";
export type { ChartDatum, ChartMarker, ChartRow, ChartSeries, ChartTable, ReadoutItem } from "./types";
