"use client";
import { formatLongDate } from "@/lib/format";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { BarChart3, Plus } from "lucide-react";
import { DashboardWidgets } from "./dashboard-widgets";
import { DayBanner, preloadDayPhoto } from "./day-banner";
import { BooksBalance } from "@/features/common/close/books-balance";
import { useDashboardLayout } from "./use-dashboard-layout";
import { AttentionList, AttentionRow, FigureRow, Section, SectionNote, SURFACE, type Figure } from "./dashboard-parts";
import { AgingSection, MonthlyLedger, RecentDocuments, ReviewDocuments } from "./dashboard-tables";
import { MoneyChartCard } from "./money-chart";
import { MonthClose } from "./month-close";
import { ChartSkeleton } from "@/components/common/charts/chart-frame";
import { ErrorState } from "@/components/common/ui";
import { AgentRows, useAgentAttention } from "@/features/common/agents/agent-attention";
import { useResource } from "@/features/common/hooks/use-resource";
import { getHomeSummary } from "@/lib/api/home.service";
import { getDocuments } from "@/lib/api/document.service";
import { getMoneyTransactions } from "@/lib/api/money.service";
import { getProfitAndLossDashboard } from "@/lib/api/ledger.service";
import { DASHBOARD_REFRESH_MS, dashboardView, pollWhileVisible } from "@/lib/dashboard";
import { cashflowChart, incomeChart, profitChart } from "@/lib/dashboard-charts";
import { firstName } from "@/lib/day-scene";
import { areaFor, closeLineView, type TodayRole, type TodayTileView } from "@/lib/today";
import { OWED_LABELS, isOwedPosition, overdueBasisLine, owedBasisLines } from "@/lib/owed";
import {
  DASH_PERIODS, agingFigures, periodRange, periodRows, postedTotals, rm, type DashPeriod, type MoneyFigure,
} from "@/lib/template-dashboard";
import type { User } from "@/types";
import { moneyKpiHref } from "@/lib/dashboard-links";
import { cn } from "@/lib/utils";

const NO_JOURNALS = "No posted journals in this period. Approved documents count once they are posted.";
const DEFAULT_PERIOD: DashPeriod = "12m";

/** A waiting kind of work as a row; "—" and the reason when the backend cannot give the figure. */
function TileRow({ tile }: { tile: TodayTileView }) {
  const unavailable = tile.tone === "unavailable";
  return <AttentionRow href={tile.href} count={unavailable ? "—" : tile.value}
    title={unavailable ? `${tile.title}: ${tile.value.toLowerCase()}` : tile.title.toLowerCase()}
    detail={unavailable ? tile.details[0] ?? "" : tile.caption} />;
}

/** The layout's shape while the figures load: banner, six rows, the close block, four figures, three charts. */
function DashboardSkeleton() {
  const block = "rounded-container bg-surface-inset";
  return (
    <div className="loading-state grid gap-4" role="status" aria-label="Loading the dashboard" aria-busy="true" style={{ display: "grid", padding: 0 }}>
      <div className={cn(block, "h-[120px]")} />
      <div className="grid gap-6 min-[1101px]:grid-cols-12">
        <div className="grid gap-px min-[1101px]:col-span-7">{[1, 2, 3, 4, 5, 6].map((row) => <div key={row} className={cn(block, "h-14")} />)}</div>
        <div className={cn(block, "min-h-60 min-[1101px]:col-span-5")} />
      </div>
      <div className="grid grid-cols-2 gap-px min-[1101px]:grid-cols-4">{[1, 2, 3, 4].map((cell) => <div key={cell} className={cn(block, "h-20")} />)}</div>
      <div className="grid gap-4 min-[1101px]:grid-cols-3">{[1, 2, 3].map((chart) => <ChartSkeleton key={chart} height={300} />)}</div>
    </div>
  );
}

/** The accountant's and local admin's Dashboard: the work that waits first, then the close, the money and the documents. */
export function DashboardPage({ user }: { user: User }) {
  const role: TodayRole = user.role === "LOCAL_ADMIN" ? "LOCAL_ADMIN" : "ACCOUNTANT";
  const base = `/${areaFor(role)}`;
  const [period, setPeriod] = useState<DashPeriod>(DEFAULT_PERIOD);
  const [bankAccount, setBankAccount] = useState("all");
  const summary = useResource(() => getHomeSummary(user), `dashboard:${user.id}`);
  const asOf = summary.data?.asOf ?? new Date().toISOString().slice(0, 10);
  const currency = summary.data?.currency ?? "MYR";
  const range = periodRange(period, asOf);
  const months = periodRange("12m", asOf);
  const pnl = useResource(() => getProfitAndLossDashboard(range.fromDate, range.toDate, "accrual", range.granularity).catch(() => null),
    `dashboard-pnl:${user.id}:${range.fromDate}:${range.toDate}:${range.granularity}`);
  const monthly = useResource(() => getProfitAndLossDashboard(months.fromDate, months.toDate, "accrual", "month").catch(() => null),
    `dashboard-monthly:${user.id}:${months.fromDate}:${months.toDate}`);
  const bank = useResource(() => Promise.all([getMoneyTransactions(user, "money_in"), getMoneyTransactions(user, "money_out")])
    .then(([moneyIn, moneyOut]) => [...moneyIn, ...moneyOut]).catch(() => null), `dashboard-bank:${user.id}`);
  const recent = useResource(() => getDocuments(user).catch(() => null), `dashboard-docs:${user.id}`);
  const toReview = useResource(() => getDocuments(user, { lane: "to-review" }).catch(() => null), `dashboard-review:${user.id}`);
  // FE-02: what the agents ask of this person. It loads beside the dashboard and adds no row at nothing.
  const agents = useAgentAttention(user);
  const { refresh: r1 } = summary, { refresh: r2 } = pnl, { refresh: r3 } = monthly, { refresh: r5 } = recent, { refresh: r6 } = toReview, { refresh: r7 } = agents;
  // An open Dashboard stays current: refresh every 30 s while the tab is visible, and on return to it.
  // Bank lines load once: that list is the whole imported history, too heavy to poll.
  useEffect(() => pollWhileVisible(() => { [r1, r2, r3, r5, r6, r7].forEach((refresh) => void refresh()); }, DASHBOARD_REFRESH_MS, document),
    [r1, r2, r3, r5, r6, r7]);
  const bankRows = useMemo(() => bank.data ?? [], [bank.data]);
  const bankAccounts = useMemo(() => [...new Set(bankRows.map((row) => row.bankAccountRef).filter((ref): ref is string => !!ref))].sort(), [bankRows]);

  const layout = useDashboardLayout(user.id);
  const [editing, setEditing] = useState(false);

  preloadDayPhoto();
  if (summary.loading) return <DashboardSkeleton />;
  if (summary.error || !summary.data) return <ErrorState message={summary.error} retry={summary.refresh} />;

  const view = dashboardView(summary.data, role, agents);
  const closeLine = closeLineView(summary.data, role);
  const owed = isOwedPosition(summary.data.owed) ? summary.data.owed : null;
  // Only the report for the selected dates: the previous period's figures are not shown while the new one loads.
  const report = pnl.data && pnl.data.fromDate === range.fromDate && pnl.data.toDate === range.toDate && pnl.data.granularity === range.granularity ? pnl.data : null;
  const reportHint = pnl.loading || (pnl.data && !report) ? "Loading…" : "The profit-and-loss report could not be loaded.";
  const home = (value: string | null | undefined) => (value ?? currency).toUpperCase() === currency.toUpperCase();
  const others = (values: Array<string | null | undefined>) => [...new Set(values.filter((value) => !home(value)).map((value) => value ?? "unspecified"))];
  const noJournals = (rows: Array<{ currency: string }> | undefined) => {
    const elsewhere = others((rows ?? []).map((row) => row.currency));
    return elsewhere.length ? `No posted ${currency} journals in this period; activity in ${elsewhere.join(", ")} is not shown here.` : NO_JOURNALS;
  };
  // The four money figures show the shared "owed" figures (audit #7): the same numbers as the Business summary and
  // Insights. Only an older backend without `owed` falls back to the open-item totals of the P&L report.
  const openAging = agingFigures(report?.aging, currency);
  const owedFigure = (amount: string, items: number): MoneyFigure => ({ amount, items, otherCurrencies: 0 });
  const aging = owed ? {
    invoicesOutstanding: owedFigure(owed.receivables.total, owed.receivables.openCount),
    invoicesOverdue: owedFigure(owed.receivables.overdue, owed.receivables.overdueCount),
    billsOutstanding: owedFigure(owed.payables.total, owed.payables.openCount),
    billsOverdue: owedFigure(owed.payables.overdue, owed.payables.overdueCount),
  } : openAging;
  const kpiLabel = (side: "receivables" | "payables", slice: "total" | "overdue", fallback: string) => (owed ? OWED_LABELS[side][slice] : fallback);
  const totals = postedTotals(report, currency);
  const periods = periodRows(report, currency);
  const year = periodRows(monthly.data, currency);
  // One column per day (per month for long periods), net of money in and out, in the home currency only.
  const inPeriod = bankRows.filter((row) => row.postedDate >= range.fromDate && row.postedDate <= range.toDate && (bankAccount === "all" || row.bankAccountRef === bankAccount));
  const cashOther = others(inPeriod.map((row) => row.currency));
  const buckets = new Map<string, { moneyIn: number; moneyOut: number }>();
  for (const row of inPeriod.filter((item) => home(item.currency))) {
    const key = range.granularity === "month" ? row.postedDate.slice(0, 7) : row.postedDate;
    const bucket = buckets.get(key) ?? { moneyIn: 0, moneyOut: 0 };
    bucket[row.direction === "money_out" ? "moneyOut" : "moneyIn"] += Math.abs(Number(row.amount) || 0);
    buckets.set(key, bucket);
  }
  const cashflow = [...buckets.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([key, value]) => ({ key, ...value, net: value.moneyIn - value.moneyOut }));
  const reportFailed = !report && !pnl.loading && !pnl.data;
  const periodLabel = DASH_PERIODS.find(([value]) => value === period)?.[1] ?? "";
  const chartOptions = { granularity: range.granularity, currency, periodLabel };
  const periodEmpty = report ? noJournals(report.periods) : "Loading…";
  const posted = report && periods.rows.length > 0;
  const figure = (kind: "invoice" | "bill", side: "receivables" | "payables", slice: "total" | "overdue", value: MoneyFigure): Figure => {
    const word = slice === "total" ? "Outstanding" : "Overdue";
    const others = value.otherCurrencies ? `, plus ${value.otherCurrencies} other currenc${value.otherCurrencies === 1 ? "y" : "ies"}` : "";
    return {
      key: `${kind}-${slice}`, label: kpiLabel(side, slice, word), value: rm(value.amount, currency),
      basis: value.amount === null ? reportHint : `${kind === "invoice" ? "Invoices" : "Bills"}${others}`,
      href: moneyKpiHref(base, kind, word), title: value.amount === null ? reportHint : undefined,
    };
  };
  const filtered = period !== DEFAULT_PERIOD || bankAccount !== "all";
  const sideRows = (receivable: boolean) => (report?.aging ?? []).filter((item) => receivable === (item.category === "accounts_receivable"));
  const reportLoad = { loading: !report && !reportFailed, failed: reportFailed, retry: pnl.refresh };

  return (
    <div data-slot="dashboard" className="grid min-w-0 gap-4">
      <DayBanner name={firstName(user.name)} description={`${formatLongDate(summary.data.asOf)} · ${view.headline}`}
        actions={<>
          <button type="button" className="btn" aria-pressed={editing} onClick={() => setEditing(!editing)}>{editing ? "Done" : "Edit layout"}</button>
          {editing && (
            <button type="button" className="btn" aria-disabled={layout.isDefault}
              title={layout.isDefault ? "The panels are already in the default order." : "Put the panels back in the default order."}
              onClick={() => { if (!layout.isDefault) layout.reset(); }}>Reset layout</button>
          )}
          <Link className="btn" href={`${base}/reports?view=business-summary`}><BarChart3 size={15} aria-hidden /> Business summary</Link>
          <Link className="btn primary" href={`${base}/upload`}><Plus size={15} aria-hidden /> Upload documents</Link>
        </>} />

      {/* FE-14: fixed under the banner, not one of the panels "Edit layout" moves. The month is the one the close card names. */}
      <BooksBalance user={user} signal={summary.data} closeHref={closeLine.href}
        period={summary.data.close?.available ? summary.data.close.period : null}
        unavailable={summary.data.close && !summary.data.close.available ? summary.data.close.reason : undefined} />

      <DashboardWidgets editing={editing} order={layout.order} onOrderChange={layout.update} widgets={{
        attention: (
          <Section id="dash-attention-title" title="Attention needed" hint="Your work for today, in the order to do it.">
            {(view.attention.length > 0 || agents.rows.length > 0) && <AttentionList>
              {view.attention.map((tile) => <TileRow key={tile.id} tile={tile} />)}
              <AgentRows user={user} rows={agents.rows} />
            </AttentionList>}
            {view.allClear && (
              <div className={cn(SURFACE, "flex flex-wrap items-center justify-between gap-3 px-4 py-4")}>
                <p className="m-0 text-base font-semibold text-ink">Nothing needs you today</p>
                <Link className="btn small" href={`${base}/upload`}>Upload documents</Link>
              </div>
            )}
            {!view.allClear && view.attention.length === 0 && agents.rows.length === 0 && <div className={SURFACE} role="status">
              <SectionNote>{agents.loading ? "Checking what the agents ask of you…" : "What is overdue is listed under Money."}</SectionNote></div>}
          </Section>
        ),
        monthEnd: <MonthClose close={closeLine} />,
        money: (
          <Section id="dash-money-title" title="Money" actions={<>
            <label className="flex items-center gap-2 text-ink-muted">Period
              <select value={period} onChange={(event) => setPeriod(event.target.value as DashPeriod)}>
                {DASH_PERIODS.map(([value, label]) => <option value={value} key={value}>{label}</option>)}
              </select>
            </label>
            <label className="flex items-center gap-2 text-ink-muted">Bank account
              <select value={bankAccount} onChange={(event) => setBankAccount(event.target.value)} disabled={!bankAccounts.length}
                title={bankAccounts.length ? undefined : "No bank statements imported yet."}>
                <option value="all">All bank accounts</option>
                {bankAccounts.map((account) => <option value={account} key={account}>{account}</option>)}
              </select>
            </label>
            {filtered && <button type="button" className="text-link" onClick={() => { setPeriod(DEFAULT_PERIOD); setBankAccount("all"); }}>Clear</button>}
          </>}>
            <FigureRow label="Invoice and bill totals" figures={[
              figure("invoice", "receivables", "total", aging.invoicesOutstanding),
              figure("invoice", "receivables", "overdue", aging.invoicesOverdue),
              figure("bill", "payables", "total", aging.billsOutstanding),
              figure("bill", "payables", "overdue", aging.billsOverdue),
            ]} />
            {owed && (
              <details className="mt-2 text-xs text-ink-muted">
                <summary className="w-fit cursor-pointer text-sm text-brand">How these are worked out</summary>
                <p className="m-0 mt-2"><b>{OWED_LABELS.receivables.total}:</b> {owedBasisLines(owed.receivables).join(" ")}</p>
                <p className="m-0 mt-1"><b>{OWED_LABELS.payables.total}:</b> {owedBasisLines(owed.payables).join(" ")}</p>
                <p className="m-0 mt-1"><b>Overdue:</b> {overdueBasisLine(owed.receivables, "receivables")} {overdueBasisLine(owed.payables, "payables")}</p>
              </details>
            )}
            <div className="mt-3 grid gap-4 min-[1101px]:grid-cols-3">
              <MoneyChartCard title="Income" series="Posted income" link={{ href: `${base}/ledger?section=monthly`, label: "Income details" }}
                chart={posted ? incomeChart(periods.rows, { ...chartOptions, total: totals?.income ?? null }) : null}
                empty={periodEmpty} loading={reportLoad.loading} error={reportFailed ? "The profit-and-loss report could not be loaded." : undefined} onRetry={pnl.refresh} />
              <MoneyChartCard title="Profit and loss" series="Net result" link={{ href: `${base}/ledger?section=trial`, label: "Open the trial balance" }}
                chart={posted ? profitChart(periods.rows, { ...chartOptions, total: totals?.netProfit ?? null }) : null}
                empty={periodEmpty} loading={reportLoad.loading} error={reportFailed ? "The profit-and-loss report could not be loaded." : undefined} onRetry={pnl.refresh} />
              <MoneyChartCard title="Cashflow trend" series="Money in less money out" link={{ href: `${base}/money-in`, label: "Review bank" }}
                chart={cashflow.length ? cashflowChart(cashflow, chartOptions) : null}
                empty={cashOther.length ? `No ${currency} bank lines in this period; lines in ${cashOther.join(", ")} are not shown.` : "No imported bank lines in this period."}
                loading={bank.loading} error={!bank.loading && bank.data === null ? "Bank lines could not be loaded." : undefined} onRetry={bank.refresh}
                note={`Imported bank lines in ${currency}, net per ${range.granularity === "month" ? "month" : "day"}${cashOther.length ? `; ${cashOther.join(", ")} lines not shown` : ""}.`} />
            </div>
          </Section>
        ),
        invoicesOutstanding: (
          <AgingSection id="dash-invoices-title" title="Outstanding invoices" side="invoices" href={moneyKpiHref(base, "invoice", "Outstanding")} load={reportLoad}
            rows={sideRows(true).filter((item) => home(item.currency))} elsewhere={{ home: currency, others: others(sideRows(true).map((item) => item.currency)) }} />
        ),
        billsOutstanding: (
          <AgingSection id="dash-bills-title" title="Outstanding bills" side="bills" href={moneyKpiHref(base, "bill", "Outstanding")} load={reportLoad}
            rows={sideRows(false).filter((item) => home(item.currency))} elsewhere={{ home: currency, others: others(sideRows(false).map((item) => item.currency)) }} />
        ),
        monthlyLedger: (
          <MonthlyLedger year={year} currency={currency} base={base} empty={monthly.data ? noJournals(monthly.data.periods) : "Loading…"}
            load={{ loading: monthly.loading && !monthly.data, failed: !monthly.loading && !monthly.data, retry: monthly.refresh }} />
        ),
        reviewDocuments: (
          <ReviewDocuments documents={(toReview.data ?? []).slice(0, 5)} base={base} role={user.role}
            load={{ loading: toReview.loading && !toReview.data, failed: !toReview.loading && !toReview.data, retry: toReview.refresh }} />
        ),
        recentDocuments: (
          <RecentDocuments documents={(recent.data ?? []).slice(0, 6)} base={base} role={user.role}
            load={{ loading: recent.loading && !recent.data, failed: !recent.loading && !recent.data, retry: recent.refresh }} />
        ),
      }} />
    </div>
  );
}
