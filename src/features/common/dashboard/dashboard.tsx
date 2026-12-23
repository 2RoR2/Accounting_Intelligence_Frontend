"use client";

/**
 * The Super Admin's Dashboard (UI-09): what is waiting and what is stopped first, then the platform's counts, its
 * performance and its tenants. Each section loads on its own, so one that fails says so and the rest stay. The
 * accountant's and local admin's dashboard is today/dashboard-page.tsx.
 */
import Link from "next/link";
import { useState } from "react";
import { ArrowRight, Check, TriangleAlert } from "lucide-react";
import { useResource } from "@/features/common/hooks/use-resource";
import { AttentionList, AttentionRow, FigureRow, Section, SectionLink, SectionNote, SectionProblem, SURFACE } from "@/features/common/today/dashboard-parts";
import { holdScope, inForce } from "@/features/superadmin/platform-stop/model";
import { Badge, DataTable, PageHeader } from "@/components/common/ui";
import { ChartFrame, ChartReadout, DonutPlot, SeriesPlot, type ChartSeries } from "@/components/common/charts";
import { ChartSkeleton } from "@/components/common/charts/chart-frame";
import { niceScale } from "@/features/common/insights/insights-data";
import { getTenants, getCompanyRequests } from "@/lib/api/tenant.service";
import { getTenantUsers } from "@/lib/api/user.service";
import { getDocuments, getExceptions } from "@/lib/api/document.service";
import { getPerformanceMetrics, getTrends } from "@/lib/api/processing.service";
import { getPlatformHolds } from "@/lib/api/platform-hold.service";
import { statusRows } from "@/lib/dashboard-charts";
import { formatDate, formatLongDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { User } from "@/types";

const HEIGHT = 250;
const TREND_PERIODS = [["day", "Per day"], ["week", "Per week"], ["month", "Per month"], ["year", "Per year"]] as const;

type Resource<T> = { data?: T; error: string; loading: boolean; refresh: () => Promise<void> };

/** One source's state in words a cell can show: a figure that is not there never reads as nought. */
const cellText = <T,>(source: Resource<T>, read: (data: T) => string | number) =>
  (source.data !== undefined ? read(source.data) : source.error ? "Not available" : "…");

const retry = (...sources: Array<Resource<unknown>>) => () => sources.forEach((source) => { if (source.data === undefined) void source.refresh(); });
const failed = (...sources: Array<Resource<unknown>>) => sources.some((source) => source.data === undefined && !!source.error);
const waiting = (...sources: Array<Resource<unknown>>) => sources.some((source) => source.data === undefined && !source.error);

export function Dashboard({ user }: { user: User }) {
  const documents = useResource(() => getDocuments(user), `platform-docs:${user.id}`);
  const tenants = useResource(() => getTenants(user), `platform-tenants:${user.id}`);
  const users = useResource(() => getTenantUsers(user), `platform-users:${user.id}`);
  const requests = useResource(() => getCompanyRequests(user), `platform-requests:${user.id}`);
  // A failed refresh keeps the last list the API returned, so open exceptions are never shown as nought.
  const exceptions = useResource(() => getExceptions(user), `platform-exceptions:${user.id}`);
  const metrics = useResource(() => getPerformanceMetrics(user), `platform-metrics:${user.id}`);
  const holds = useResource(() => getPlatformHolds(), `platform-holds:${user.id}`);

  const pending = (requests.data ?? []).filter((item) => item.status === "PENDING").length;
  const stops = inForce(holds.data ?? []);
  const activeUsers = (users.data ?? []).filter((item) => item.status === "ACTIVE" || item.status === "INVITED");
  const counts = [tenants, requests, users, documents];

  return (
    <div data-slot="dashboard" className="grid min-w-0 gap-6">
      <PageHeader title="Platform overview" description={formatLongDate(new Date())} />

      <Section id="platform-attention-title" title="Attention needed" hint="Access requests that wait for your review.">
        {failed(requests) ? <div className={SURFACE}><SectionProblem message="The access requests could not be loaded." onRetry={retry(requests)} /></div>
          : waiting(requests) ? <div className={SURFACE}><SectionNote>Loading…</SectionNote></div>
            : pending ? (
              <AttentionList>
                <AttentionRow href="/admin/approvals" count={pending} title={pending === 1 ? "company is waiting for approval" : "companies are waiting for approval"}
                  detail="Review access requests and help new teams get started." />
              </AttentionList>
            ) : (
              <div className={cn(SURFACE, "flex flex-wrap items-center justify-between gap-3 px-4 py-4")}>
                <p className="m-0 text-base font-semibold text-ink">Nothing needs you today</p>
                <Link className="btn small" href="/admin/tenants">View all tenants</Link>
              </div>
            )}
      </Section>

      <Section id="platform-holds-title" title="Stops in force" hint="Agent work you have stopped, for one company or for all."
        actions={<SectionLink href="/admin/platform-stop">Open Platform Stop</SectionLink>}>
        <div className={SURFACE}>
          {failed(holds) ? <SectionProblem message="The platform stops could not be loaded." onRetry={retry(holds)} />
            : waiting(holds) ? <SectionNote>Loading…</SectionNote>
              : stops.length ? (
                <ul className="m-0 list-none divide-y divide-line p-0">
                  {stops.map((stop) => (
                    <li key={stop.id} data-slot="hold-row" className="px-4 py-3">
                      <p className="m-0 flex items-center gap-1.5 text-base font-semibold text-ink"><TriangleAlert size={15} aria-hidden className="text-warn" /> {holdScope(stop)}: stopped</p>
                      <p className="m-0 mt-0.5 text-sm wrap-anywhere text-ink">{stop.reason}</p>
                      <p className="m-0 mt-0.5 text-xs text-ink-muted">Placed {formatDate(stop.placedAt)}{stop.placedByName ? ` by ${stop.placedByName}` : ""}</p>
                    </li>
                  ))}
                </ul>
              ) : <SectionNote>No stop is in force.</SectionNote>}
        </div>
      </Section>

      {failed(...counts) ? <div className={SURFACE}><SectionProblem message="The platform counts could not be loaded." onRetry={retry(...counts)} /></div> : (
        <FigureRow label="Platform counts" figures={[
          { key: "tenants", label: "Active tenants", value: cellText(tenants, (rows) => rows.filter((item) => item.status === "ACTIVE").length) },
          { key: "requests", label: "Pending requests", value: cellText(requests, () => pending), basis: "awaiting your review" },
          { key: "users", label: "Total users", value: cellText(users, (rows) => rows.length) },
          { key: "documents", label: "Documents processed", value: cellText(documents, (rows) => rows.length) },
        ]} />
      )}

      <Section id="platform-performance-title" title="Performance" hint="Reference benchmarks are the targets these figures are compared with."
        actions={<SectionLink href="/admin/performance">View performance</SectionLink>}>
        {failed(metrics) ? <div className={SURFACE}><SectionProblem message="The performance figures could not be loaded." onRetry={retry(metrics)} /></div>
          : waiting(metrics) ? <div className={SURFACE}><SectionNote>Loading…</SectionNote></div>
            : metrics.data?.length ? (
              <FigureRow label="Performance figures" figures={metrics.data.map((item) => ({
                key: item.label, label: item.label,
                value: <>{item.value} {item.change && <span className="text-xs font-normal text-ink-muted">{item.change}</span>}</>,
                basis: item.target ? (
                  <>Target {item.target}
                    <span className={cn("mt-0.5 flex items-center gap-1 font-semibold", item.met ? "text-success" : "text-warn")}>
                      {item.met ? <><Check size={13} aria-hidden /> Target met</> : <><TriangleAlert size={13} aria-hidden /> Target not met</>}
                    </span>
                  </>
                ) : undefined,
              }))} />
            ) : <div className={SURFACE}><SectionNote>No performance figures yet.</SectionNote></div>}
      </Section>

      <div className="grid gap-6 min-[1101px]:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <ProcessingTrend />
        <ProcessingStatus documents={documents} />
      </div>

      <Section id="platform-tenants-title" title="Tenant activity" hint="Account usage and document activity across your companies."
        actions={<SectionLink href="/admin/tenants">View all tenants</SectionLink>}>
        <div className={SURFACE}>
          {failed(users, documents, exceptions) && !failed(tenants) && (
            <SectionProblem message="Some of the figures in this table could not be loaded." onRetry={retry(users, documents, exceptions)} />
          )}
          {failed(tenants) ? <SectionProblem message="The tenants could not be loaded." onRetry={retry(tenants)} />
            : waiting(tenants) ? <SectionNote>Loading…</SectionNote>
              : (
                <DataTable
                  rows={tenants.data ?? []}
                  rowKey={(tenant) => tenant.id}
                  columns={[
                    { label: "Company", render: (tenant) => <Link className="text-link" href={`/admin/tenants/${tenant.id}`}>{tenant.name}</Link> },
                    { label: "Users / limit", align: "right", render: (tenant) => <span>{cellText(users, () => activeUsers.filter((item) => item.tenantId === tenant.id).length)} <span className="text-ink-muted">/ {tenant.accountLimit}</span></span> },
                    { label: "Documents", align: "right", render: (tenant) => cellText(documents, (rows) => rows.filter((item) => item.tenantId === tenant.id).length) },
                    { label: "Exceptions", align: "right", render: (tenant) => cellText(exceptions, (rows) => rows.filter((item) => item.tenantId === tenant.id && item.status !== "RESOLVED").length) },
                    { label: "Status", render: (tenant) => <Badge>{tenant.status}</Badge> },
                    { label: "", render: (tenant) => <Link className="icon-btn" aria-label={`View ${tenant.name}`} href={`/admin/tenants/${tenant.id}`}><ArrowRight size={16} /></Link> },
                  ]}
                />
              )}
        </div>
      </Section>
    </div>
  );
}

function ProcessingTrend() {
  const [period, setPeriod] = useState("week");
  const [pick, setPick] = useState<number | null>(null);
  const trend = useResource(() => getTrends(period).then((rows) => ({ period, rows })), `platform-trend:${period}`);
  // Only the chosen period's answer: the last one's columns are not shown under the new name.
  const rows = trend.data?.period === period ? trend.data.rows : null;
  const name = TREND_PERIODS.find(([value]) => value === period)?.[1].toLowerCase() ?? "";
  const scale = niceScale(rows?.map((row) => row.processed) ?? []);
  const series: ChartSeries[] = [{ key: "processed", label: "Documents processed", kind: "area", slot: 1 }];
  const active = Math.max(0, Math.min(pick ?? (rows?.length ?? 0) - 1, (rows?.length ?? 0) - 1));
  const current = rows?.[active];
  const summary = `Documents processed, ${name}.`;
  return (
    <div className={cn(SURFACE, "p-4")} data-chart="Document processing">
      <label className="mb-2 flex items-center justify-end gap-2 text-sm text-ink-muted">Period
        <select aria-label="Document processing period" value={period} onChange={(event) => { setPeriod(event.target.value); setPick(null); }}>
          {TREND_PERIODS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      <ChartFrame title="Document processing" summary={summary} height={HEIGHT}
        error={trend.error && !rows ? "The processing trend could not be loaded." : undefined} onRetry={() => void trend.refresh()}
        loading={!rows && !trend.error} empty={rows?.length === 0 && "No trend data yet. Upload documents to start building this view."}
        table={rows ? { caption: summary, columns: [{ label: "Period" }, { label: "Documents processed", numeric: true }], rows: rows.map((row) => [row.day, String(row.processed)]) } : undefined}>
        {rows && current && (
          <>
            <SeriesPlot data={rows.map((row) => ({ day: row.day, processed: row.processed }))} series={series} xKey="day" domain={[scale.min, scale.max]}
              ticks={scale.ticks} formatTick={String} active={active} onActive={setPick} height={HEIGHT} thinLabels
              label="Document processing chart. The left and right arrow keys read each column." />
            <ChartReadout label={current.day} items={[{ label: "Documents processed", value: String(current.processed) }]} />
          </>
        )}
      </ChartFrame>
    </div>
  );
}

function ProcessingStatus({ documents }: { documents: Resource<Array<{ status: string }>> }) {
  const [active, setActive] = useState<string | null>(null);
  const total = documents.data?.length ?? 0;
  const rows = statusRows(documents.data ?? []);
  const summary = `Extraction jobs, independent of record validation: ${total} document${total === 1 ? "" : "s"} in all.`;
  return (
    <div className={cn(SURFACE, "p-4")} data-chart="AI processing status">
      {waiting(documents) ? <ChartSkeleton height={HEIGHT} /> : (
        <ChartFrame title="AI processing status" summary={summary} height={HEIGHT}
          error={failed(documents) ? "The processing status could not be loaded." : undefined} onRetry={retry(documents)}
          empty={total === 0 && "No documents yet."}
          table={{ caption: summary, columns: [{ label: "Status" }, { label: "Documents", numeric: true }], rows: rows.map((row) => [row.label, row.valueText]) }}>
          <DonutPlot rows={rows} centre={`${total} in all`} active={active} onActive={setActive} label="Documents by processing status" />
        </ChartFrame>
      )}
    </div>
  );
}
