/** The words the chart parts share (UI-17). No chart library here: this loads with the page. */

export type ChartSeries = {
  /** The field of `data` this series draws: a fixed name written in code, never a name from the data. */
  key: string;
  label: string;
  /** A band is a low and a high for each column, drawn as a pale shape behind the lines (FE-07). */
  kind: "bar" | "line" | "area" | "band";
  /** The colour, --color-chart-1 to -5: 1 for the first series, then in order. */
  slot: 1 | 2 | 3 | 4 | 5;
  /** The sign beside colour: a hatched bar, a dashed line. Lines also have a dot at each point. */
  mark?: "solid" | "hatch" | "dash";
};

/**
 * One column of a plot: its label under `xKey`, and for each series a number, or null where there is none. A band
 * takes a pair, the low and the high.
 */
export type ChartDatum = Record<string, string | number | null | [number, number]>;

/** A diamond above one column, such as a flagged month. `text` is at most two characters. */
export type ChartMarker = { index: number; text: string };

/** The same figures as text. The first cell of each row names the row. */
export type ChartTable = {
  caption: string;
  columns: Array<{ label: string; numeric?: boolean }>;
  rows: string[][];
};

/** One row of a ranked list or a donut. `value` only sets a length; `valueText` and `note` are what is read. */
export type ChartRow = {
  key: string;
  label: string;
  value: number;
  valueText: string;
  note?: string;
  /** Drawn in grey: an "Other" row. */
  muted?: boolean;
};

export type ReadoutItem = { label: string; value: string; tone?: "danger" };

export const chartColor = (slot: ChartSeries["slot"]) => `var(--color-chart-${slot})`;
export const MUTED_COLOR = "var(--color-ink-faint)";

/** The colour of row `index` of a donut: five colours in order, then grey, and grey for "Other". */
export function rowColor(row: ChartRow, index: number): string {
  return row.muted || index > 4 ? MUTED_COLOR : chartColor((index + 1) as ChartSeries["slot"]);
}
