import type { BankTransactionAnomaly, MoneyDirection } from "@/types/money";
import { ChartFrame } from "@/components/common/charts/chart-frame";
import { formatMoney } from "@/lib/format";

function money(value: string | null, currency: string): string {
  return formatMoney(value, { currency, fractionDigits: 2, empty: "Not available" });
}

/** A bar's length only; the figure beside it is the exact text the backend sent. */
function size(value: string | null): number {
  const number = value === null ? NaN : Math.abs(Number(value));
  return Number.isFinite(number) ? number : 0;
}

/** UI-11: this amount against the usual one and the review threshold, as three bars in the line's currency. */
export function BankAnomalyChart({
  anomaly,
  direction,
}: {
  anomaly: BankTransactionAnomaly;
  direction: MoneyDirection;
}) {
  const directionLabel = direction === "money_in" ? "Money In" : "Money Out";
  const statusText =
    anomaly.status === "anomaly"
      ? "Above review threshold"
      : anomaly.status === "normal"
        ? "Within usual range"
        : "Not enough history";
  const noBaseline = anomaly.status === "insufficient_baseline" || anomaly.baselineMedian === null || anomaly.upperBound === null;
  const bars = [
    { label: "Typical prior amount", value: anomaly.baselineMedian, colour: "var(--color-chart-1)" },
    { label: "Review threshold", value: anomaly.upperBound, colour: "var(--color-warn)" },
    { label: "This transaction", value: anomaly.amount, colour: anomaly.isAnomaly ? "var(--color-danger)" : "var(--color-chart-2)" },
  ];
  const longest = Math.max(1, ...bars.map((bar) => size(bar.value)));

  return (
    <section className="bank-anomaly-chart" aria-label={directionLabel + " amount anomaly chart"}>
      <ChartFrame
        title="This amount against the review threshold"
        summary={`${statusText}. Compared with ${anomaly.baselineCount} earlier ${directionLabel} transactions for this bank account and currency.`}
        table={{
          caption: `${directionLabel} amount review`,
          columns: [{ label: "Figure" }, { label: "Amount", numeric: true }],
          rows: bars.map((bar) => [bar.label, money(bar.value, anomaly.currency)]),
        }}
      >
        <dl className="bank-anomaly-bars">
          {bars.map((bar) => (
            <div key={bar.label}>
              <dt>{bar.label}</dt>
              <dd className="bank-anomaly-track" aria-hidden="true">
                <span style={{ width: `${(size(bar.value) / longest) * 100}%`, background: bar.colour }} />
              </dd>
              <dd>{money(bar.value, anomaly.currency)}</dd>
            </div>
          ))}
        </dl>
      </ChartFrame>
      {noBaseline && (
        <p className="bank-anomaly-note">
          {anomaly.baselineCount === 0
            ? `No earlier ${directionLabel} transactions are available for this bank account and currency, so there is no amount threshold to compare against.`
            : `A threshold is not available from the ${anomaly.baselineCount} earlier ${directionLabel} transactions for this bank account and currency. Review the amount using the statement and supporting records.`}
        </p>
      )}
      {anomaly.status !== "insufficient_baseline" && (
        <p className="bank-anomaly-note">
          {anomaly.reason} {anomaly.isAnomaly ? "This requests human review; it does not prove fraud." : ""}
        </p>
      )}
    </section>
  );
}
