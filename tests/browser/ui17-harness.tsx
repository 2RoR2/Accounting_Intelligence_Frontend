// UI-17: the page ui17-parts.spec.ts draws: what the insights page does not show. Synthetic data only.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { ChartFrame, ChartKey, ChartReadout, DonutPlot, SeriesPlot, type ChartRow, type ChartSeries } from "../../src/components/common/charts";

const SERIES: ChartSeries[] = [
  { key: "sales", label: "Sales", kind: "area", slot: 1 },
  { key: "target", label: "Target", kind: "line", slot: 2, mark: "dash" },
];
const DATA = [
  { label: "Jan", sales: 10, target: 12 }, { label: "Feb", sales: -4, target: 12 }, { label: "Mar", sales: null, target: 12 }, { label: "Apr", sales: 15, target: 14 },
];
const SLICES: ChartRow[] = Array.from({ length: 11 }, (_, index) => ({
  key: `c${index}`, label: `Category ${index + 1}`, value: 20 - index, valueText: `RM ${20 - index}.00`, muted: index === 10,
}));

function Page() {
  const [active, setActive] = useState(3);
  const [slice, setSlice] = useState<string | null>(null);
  const [retried, setRetried] = useState(0);
  return (
    <main style={{ width: "min(100%, 640px)" }}>
      <ChartFrame title="Area" summary="Sales against target.">
        <SeriesPlot data={DATA} series={SERIES} xKey="label" domain={[-10, 20]} ticks={[-10, 0, 10, 20]} formatTick={String} active={active} onActive={setActive} label="Sales against target" height={220} />
        <ChartKey series={SERIES} />
        <ChartReadout label={DATA[active].label} items={[{ label: "Sales", value: String(DATA[active].sales ?? "None") }]} />
      </ChartFrame>
      <ChartFrame title="Slices" summary="Eleven categories.">
        <DonutPlot rows={SLICES} centre="Expenses" active={slice} onActive={setSlice} label="Eleven categories" />
      </ChartFrame>
      <ChartFrame title="Failed" summary="" error="Sales could not be loaded." onRetry={() => setRetried(retried + 1)} />
      <output>{retried}</output>
      <ChartFrame title="Waiting" summary="" loading height={120} />
      <ChartFrame title="Nothing" summary="" empty="No sales yet." />
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Page />);
