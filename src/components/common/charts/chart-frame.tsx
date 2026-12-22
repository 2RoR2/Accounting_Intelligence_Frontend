"use client";

import { Component, useId, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { reloadPlots } from "./lazy";
import type { ChartTable } from "./types";

/** The grey block that holds a plot's place: while its data loads, and while its code does. */
export function ChartSkeleton({ height }: { height?: number }) {
  return (
    <div
      data-slot="chart-skeleton"
      role="status"
      aria-label="Loading the chart"
      className={cn("w-full rounded-container bg-surface-inset", height === undefined && "h-full")}
      style={{ height }}
    />
  );
}

function Problem({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-container border border-danger-line bg-danger-bg px-4 py-3 text-base text-danger">
      <span>{message}</span>
      {onRetry && (
        <Button variant="outline" size="sm" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}

/** Catches a plot whose code did not download (or that failed to draw): the page stays, and the figures show as text. */
class PlotBoundary extends Component<{ children: ReactNode; table?: ChartTable }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  retry = () => {
    reloadPlots();
    this.setState({ failed: false });
  };
  render() {
    if (!this.state.failed) return this.props.children;
    const { table } = this.props;
    return (
      <div className="grid gap-3">
        <Problem message={`The chart could not be loaded.${table ? " Its figures are in the table below." : ""}`} onRetry={this.retry} />
        {table && <FiguresTable table={table} />}
      </div>
    );
  }
}

function FiguresTable({ table }: { table: ChartTable }) {
  return (
    <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={table.caption}>
      <table className="w-full border-collapse text-sm text-ink">
        <caption className="pb-1.5 text-left text-xs text-ink-muted">{table.caption}</caption>
        <thead>
          <tr>
            {table.columns.map((column) => (
              <th key={column.label} scope="col" className={cn("border-b border-line px-2.5 py-2 text-left text-xs font-semibold text-ink-muted", column.numeric && "text-right")}>
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row, index) => (
            <tr key={index}>
              {row.map((cell, at) =>
                at === 0 ? (
                  <th key={at} scope="row" className="border-b border-line px-2.5 py-2 text-left font-semibold">{cell}</th>
                ) : (
                  <td key={at} className={cn("border-b border-line px-2.5 py-2", table.columns[at]?.numeric ? "text-right whitespace-nowrap tabular-nums" : "text-left")}>{cell}</td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export type ChartFrameProps = {
  title: string;
  /** One sentence saying what the chart shows. */
  summary: string;
  /** The same figures as text, behind "Show as table". */
  table?: ChartTable;
  /** false: the title is for screen readers only, for a chart already under a heading of the same name. */
  showTitle?: boolean;
  /** The sentence to show when there is nothing to draw. */
  empty?: string | false;
  loading?: boolean;
  error?: string;
  onRetry?: () => void;
  /** The height of the loading block, so the page does not move when the chart arrives. */
  height?: number;
  children?: ReactNode;
};

/** The one frame around every chart: title, sentence, "Show as table", and the error, loading and empty states. */
export function ChartFrame({ title, summary, table, showTitle = true, empty, loading, error, onRetry, height = 300, children }: ChartFrameProps) {
  const id = useId();
  const [asTable, setAsTable] = useState(false);
  const ready = !error && !loading && !empty;
  return (
    <figure data-slot="chart-frame" aria-labelledby={`${id}-title`} aria-describedby={ready ? `${id}-summary` : undefined} className="m-0 w-full min-w-0">
      <figcaption id={`${id}-title`} className={showTitle ? "mb-1 text-md font-semibold text-ink" : "sr-only"}>{title}</figcaption>
      {error ? (
        <Problem message={error} onRetry={onRetry} />
      ) : loading ? (
        <ChartSkeleton height={height} />
      ) : empty ? (
        <p role="status" className="m-0 mt-2 rounded-container border border-dashed border-line px-4 py-5.5 text-center text-base text-ink-muted">{empty}</p>
      ) : (
        <>
          <div className="mb-3 flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
            <p id={`${id}-summary`} className="m-0 min-w-0 flex-[1_1_220px] text-sm text-ink-muted">{summary}</p>
            {table && (
              <Button variant="outline" size="sm" aria-pressed={asTable} onClick={() => setAsTable(!asTable)} className="aria-pressed:bg-surface-inset">
                Show as table
              </Button>
            )}
          </div>
          {asTable && table ? <FiguresTable table={table} /> : <PlotBoundary table={table}>{children}</PlotBoundary>}
        </>
      )}
    </figure>
  );
}
