import { cn } from "@/lib/utils";
import { chartColor, type ChartSeries, type ReadoutItem } from "./types";

/**
 * The figures of the picked column, in a strip under the chart. It is always
 * filled, so it works by touch and covers no figure. A polite live region, read as a whole: this is what a screen
 * reader says when the arrow keys move along the chart.
 */
export function ChartReadout({ label, items }: { label: string; items: ReadoutItem[] }) {
  return (
    <div
      data-slot="chart-readout"
      role="status"
      aria-live="polite"
      aria-atomic="true"
      className="mt-3 grid grid-cols-[repeat(auto-fit,minmax(130px,1fr))] gap-x-3.5 gap-y-2 rounded-container bg-surface-inset px-3.5 py-3"
    >
      <p className="m-0 min-w-0 text-sm font-semibold text-ink">{label}</p>
      <dl className="contents">
        {items.map((item) => (
          <div key={item.label} className="min-w-0">
            <dt className="text-xs font-semibold text-ink-muted">{item.label}</dt>
            <dd className={cn("m-0 mt-0.5 text-base font-semibold wrap-anywhere text-ink tabular-nums", item.tone === "danger" && "text-danger")}>
              {item.value}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function Swatch({ series }: { series: ChartSeries }) {
  const color = chartColor(series.slot);
  if (series.kind === "band") return <i aria-hidden="true" className="inline-block h-3 w-5.5 rounded-[3px] opacity-30" style={{ background: color }} />;
  if (series.kind === "bar") {
    const hatch = `repeating-linear-gradient(135deg, ${color} 0 2px, transparent 2px 4px)`;
    return (
      <i
        aria-hidden="true"
        className="inline-block size-3 rounded-[3px] border"
        style={{ borderColor: color, background: series.mark === "hatch" ? hatch : color }}
      />
    );
  }
  return (
    <svg aria-hidden="true" width="22" height="10" viewBox="0 0 22 10">
      <line x1="0" x2="22" y1="5" y2="5" stroke={color} strokeWidth="2.5" strokeDasharray={series.mark === "dash" ? "5 3" : undefined} />
      <circle cx="11" cy="5" r="3.25" fill="var(--color-surface)" stroke={color} strokeWidth="2" />
    </svg>
  );
}

/** The key: the same marks as the plot, so a series is never told by colour alone. `markers` names the diamonds, `limit` the dashed line across. */
export function ChartKey({ series, markers, limit }: { series: ChartSeries[]; markers?: string; limit?: string }) {
  return (
    <ul aria-label="Chart key" className="m-0 mt-2.5 flex list-none flex-wrap gap-x-4 gap-y-1.5 p-0 text-xs text-ink-muted">
      {series.map((item) => (
        <li key={item.key} className="inline-flex items-center gap-1.5">
          <Swatch series={item} />
          {item.label}
        </li>
      ))}
      {limit && (
        <li className="inline-flex items-center gap-1.5">
          <svg aria-hidden="true" width="22" height="10" viewBox="0 0 22 10">
            <line x1="0" x2="22" y1="5" y2="5" stroke="var(--color-ink-muted)" strokeWidth="1.5" strokeDasharray="5 3" />
          </svg>
          {limit}
        </li>
      )}
      {markers && (
        <li className="inline-flex items-center gap-1.5">
          <i aria-hidden="true" className="inline-block size-2.5 rotate-45 rounded-[2px] bg-(--chart-flag,var(--color-warn))" />
          {markers}
        </li>
      )}
    </ul>
  );
}
