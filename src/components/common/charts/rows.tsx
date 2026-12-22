"use client";

import { LazyBars, LazyRing } from "./lazy";
import { rowColor, type ChartRow } from "./types";

/** Every row of a ranked list is this tall, so its bar, drawn in one chart behind the text, lines up with it. */
export const RANKED_ROW = 70;

/**
 * A ranked list with a bar under each name. The names and figures are ordinary text and are there before the chart
 * code arrives; the bars are one drawing behind them, hidden from screen readers because the text says it all. A name
 * too long for its row ends in "…", with the whole name in its tip and in the table.
 */
export function RankedBars({ rows, label }: { rows: ChartRow[]; label: string }) {
  return (
    <div className="relative">
      <div aria-hidden="true" data-slot="ranked-bars" className="pointer-events-none absolute inset-0">
        <LazyBars rows={rows} />
      </div>
      <ol aria-label={label} className="relative m-0 list-none p-0">
        {rows.map((row) => (
          <li key={row.key} className="pt-1" style={{ height: RANKED_ROW }}>
            <div className="flex justify-between gap-3 text-base text-ink">
              <span className="min-w-0 truncate" title={row.label}>{row.label}</span>
              <strong className="shrink-0 font-semibold whitespace-nowrap tabular-nums">{row.valueText}</strong>
            </div>
            {row.note && <small className="mt-5 block truncate text-xs text-ink-muted">{row.note}</small>}
          </li>
        ))}
      </ol>
    </div>
  );
}

/**
 * A donut with its list. Five colours in order, then grey; the number of a row in the list also stands beside its
 * slice, when the slice is large enough. Pointing at a slice or a row shows it in the middle. Every figure is in the
 * list, so nothing here needs a pointer.
 */
export function DonutPlot({ rows, centre, active, onActive, label }: {
  rows: ChartRow[];
  /** The word in the middle when no row is picked. */
  centre: string;
  active: string | null;
  onActive: (key: string | null) => void;
  label: string;
}) {
  const focus = rows.find((row) => row.key === active);
  return (
    <div className="@container w-full min-w-0">
      <div className="grid items-center justify-items-center gap-5 @min-[420px]:grid-cols-[190px_minmax(0,1fr)]">
        <div className="relative size-[190px]">
          <div aria-hidden="true" data-slot="donut" className="size-full">
            <LazyRing rows={rows} active={active} onActive={onActive} />
          </div>
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 m-auto flex h-fit w-[100px] flex-col items-center text-center">
            <span className="line-clamp-2 text-xs font-semibold text-ink-muted">{focus ? focus.label : centre}</span>
            {focus && <span className="text-sm font-semibold whitespace-nowrap text-ink tabular-nums">{focus.valueText}</span>}
          </div>
        </div>
        <ol aria-label={label} className="m-0 grid w-full min-w-0 list-none gap-2.5 p-0">
          {rows.map((row, index) => (
            <li
              key={row.key}
              className="grid grid-cols-[12px_16px_minmax(0,1fr)_auto] items-center gap-1.5 text-sm text-ink"
              onMouseEnter={() => onActive(row.key)}
              onMouseLeave={() => onActive(null)}
            >
              <i aria-hidden="true" className="size-3 rounded-[3px]" style={{ background: rowColor(row, index) }} />
              <span aria-hidden="true" className="text-right text-xs text-ink-muted tabular-nums">{index + 1}</span>
              <span className="min-w-0 wrap-anywhere">
                {row.label}
                {row.note && <small className="text-xs text-ink-muted"> {row.note}</small>}
              </span>
              <strong className="font-semibold whitespace-nowrap tabular-nums">{row.valueText}</strong>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
