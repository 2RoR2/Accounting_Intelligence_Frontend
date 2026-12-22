"use client";

// shadcn/ui base-nova `chart` (UI-17), copied from the official registry and mapped onto the app's tokens
// (src/styles/tokens.css). It brings in Recharts, so only src/components/common/charts/plots.tsx may import it, on
// demand. Only the container is here: the registry's tooltip and legend are left out because the read-out strip and
// the key (chart-readout.tsx) take their place, and unused they still put 7.8 KB on every chart route. The full list
// of changes is in docs/specs/UI-17.md.
import * as React from "react";
import { ResponsiveContainer } from "recharts";
import { cn } from "@/lib/utils";

const INITIAL_DIMENSION = { width: 320, height: 200 } as const;

/** A colour for each name, given to the chart as --color-<name>. Tokens change with the theme by themselves. */
export type ChartConfig = Record<string, { color?: string }>;

function chartColors(config: ChartConfig): React.CSSProperties {
  return Object.fromEntries(Object.entries(config).flatMap(([key, item]) => (item.color ? [[`--color-${key}`, item.color]] : [])));
}

function ChartContainer({
  className,
  children,
  config = {},
  initialDimension = INITIAL_DIMENSION,
  style,
  ...props
}: React.ComponentProps<"div"> & {
  config?: ChartConfig;
  children: React.ComponentProps<typeof ResponsiveContainer>["children"];
  initialDimension?: { width: number; height: number };
}) {
  return (
    <div
      data-slot="chart"
      className={cn(
        "flex aspect-video justify-center text-xs [&_.recharts-cartesian-axis-tick-value]:fill-(--color-chart-axis) [&_.recharts-layer]:outline-hidden [&_.recharts-sector]:outline-hidden [&_.recharts-surface]:rounded-control [&_.recharts-surface]:outline-hidden [&_.recharts-surface:focus-visible]:shadow-focus",
        className,
      )}
      style={{ ...chartColors(config), ...style }}
      {...props}
    >
      <ResponsiveContainer initialDimension={initialDimension}>{children}</ResponsiveContainer>
    </div>
  );
}

export { ChartContainer };
