"use client";
import { LIST_PAGE_SIZES, sortDate } from "@/components/common/ui/data-table-model";
import { formatTime } from "@/lib/format";
import { useRef, useState } from "react";
import { Download, Eye, RefreshCw, Files, FileCheck2, CircleAlert, ClipboardCheck, AlertCircle } from "lucide-react";
import type { User } from "@/types";
import { useResource } from "@/features/common/hooks/use-resource";
import {
  getPerformanceMetrics,
  getProcessingJob,
  getProcessingJobs,
  getProcessingWorkers,
} from "@/lib/api/processing.service";
import { getDocuments } from "@/lib/api/document.service";
import { getTenants } from "@/lib/api/tenant.service";
import { getAiAudit, getAuditLogs } from "@/lib/api/audit.service";
import { downloadCsv } from "@/lib/api/record.service";
import {
  Badge,
  DataTable,
  ErrorState,
  Filter,
  LoadingState,
  PageHeader,
  Panel,
  SearchInput,
  StatCard,
  formatDate,
} from "@/components/common/ui";
import { PerformanceCards, TrendChart } from "@/components/common/dashboard/charts";
import { MalaysiaDayNight } from "@/components/common/dashboard/malaysia-day-night";
/** The cards' counts, by the backend's own job statuses. */
const JOB_COUNTS: [string, string[]][] = [
  ["Queued", ["PENDING", "DISPATCHED"]], ["Processing", ["PROCESSING"]], ["Completed", ["SUCCEEDED"]], ["Failed", ["FAILED"]],
];

/** `companyName`: a Super Admin's page inside a support session, which shows that one company and says so. */
export function ProcessingPage({
  user,
  tenantId,
  companyName,
}: {
  user: User;
  tenantId?: string;
  companyName?: string;
}) {
  const { data, error, loading, refresh } = useResource(
    async () => ({
      jobs: await getProcessingJobs(user),
      tenants: await getTenants(user),
      docs: await getDocuments(user),
    }),
    user.id,
  );
  const [tenant, setTenant] = useState(tenantId ?? "");
  const [status, setStatus] = useState("");
  const [date, setDate] = useState("");
  const [selectedJob, setSelectedJob] = useState<string | null>(null);
  const [jobDetail, setJobDetail] = useState<Awaited<ReturnType<typeof getProcessingJob>> | null>(null);
  const [jobError, setJobError] = useState("");
  /** Null until "Worker status" is asked for. */
  const [workers, setWorkers] = useState<Awaited<ReturnType<typeof getProcessingWorkers>> | null>(null);
  const [workersError, setWorkersError] = useState("");
  const asked = useRef("");
  async function inspectJob(id: string) {
    asked.current = id;
    setSelectedJob(id);
    setJobDetail(null);
    setJobError("");
    try {
      const detail = await getProcessingJob(id);
      if (asked.current === id) setJobDetail(detail);
    } catch (failure) {
      if (asked.current === id) setJobError(failure instanceof Error ? failure.message : "The job could not be loaded.");
    }
  }
  function closeJob() {
    asked.current = "";
    setSelectedJob(null);
    setJobDetail(null);
    setJobError("");
  }
  async function refreshWorkers() {
    setWorkersError("");
    try {
      setWorkers(await getProcessingWorkers());
    } catch (failure) {
      setWorkers(null); // an older answer would read as the state now
      setWorkersError(failure instanceof Error ? failure.message : "The worker status could not be loaded.");
    }
  }
  if (loading) return <LoadingState />;
  if (error || !data) return <ErrorState message={error} retry={refresh} />;
  const jobs = data.jobs.filter(
    (j) =>
      (!tenant || j.tenantId === tenant) &&
      (!status || j.status === status) &&
      (!date || formatDate(j.createdAt) === formatDate(date)),
  );
  return (
    <>
      <PageHeader
        eyebrow={companyName ? "COMPANY MONITORING" : "PLATFORM MONITORING"}
        title="AI processing"
        description={companyName ? `${companyName}: job health and processing metadata.` : "Monitor job health and processing metadata across the platform."}
        actions={<><button type="button" className="btn small" onClick={refreshWorkers}><RefreshCw size={15} /> Worker status</button><Badge>MONITORING ONLY</Badge></>}
      />
      <div className="stats-grid">
        {JOB_COUNTS.map(([label, statuses]) => (
          <StatCard key={label} label={label} value={jobs.filter((j) => statuses.includes(j.status)).length} />
        ))}
      </div>
      <Panel title="Processing jobs">
        <div className="filter-bar">
          {!tenantId && (
            <select
              aria-label="Tenant"
              value={tenant}
              onChange={(e) => setTenant(e.target.value)}
            >
              <option value="">All tenants</option>
              {data.tenants.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          )}
          <Filter
            label="Statuses"
            value={status}
            onChange={setStatus}
            options={Array.from(new Set(data.jobs.map((j) => j.status)))}
          />
          <input
            aria-label="Processing date"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </div>
        <DataTable
          rows={jobs}
          rowKey={(j) => j.id}
          columns={[
            { label: "Job ID", render: (j) => <strong title={j.id}>{j.id.slice(0, 8)}</strong> },
            {
              label: "Tenant",
              render: (j) =>
                data.tenants.find((t) => t.id === j.tenantId)?.name,
            },
            {
              label: "Document",
              render: (j) => data.docs.find((d) => d.id === j.documentId)?.name,
            },
            { label: "Status", render: (j) => <Badge>{j.status}</Badge> },
            { label: "Added", render: (j) => formatDate(j.createdAt) },
            { label: "Completed", render: (j) => formatDate(j.completedAt) },
            { label: "Details", render: (j) => <button type="button" className="btn small" onClick={() => inspectJob(j.id)}><Eye size={14} /> View</button> },
          ]}
        />
      </Panel>
      {workersError && <Panel title="Background workers"><div className="panel-body"><ErrorState message={workersError} retry={refreshWorkers} /></div></Panel>}
      {workers && <Panel title="Background workers"><DataTable emptyMessage="No worker answered." rows={workers} rowKey={(worker) => worker.name} columns={[{ label: "Worker", render: (worker) => worker.name }, { label: "Queue", render: (worker) => worker.queue }, { label: "Status", render: (worker) => <Badge>{worker.status}</Badge> }, { label: "Redis", render: (worker) => worker.redis }]} /></Panel>}
      {selectedJob && (jobError || jobDetail) && (
        <Panel title={`Job ${selectedJob}`}>
          <div className="panel-body flex flex-col items-start gap-4">
            {jobError && <ErrorState message={jobError} retry={() => inspectJob(selectedJob)} />}
            {jobDetail && (
              <dl className="grid w-full grid-cols-2 gap-4 sm:grid-cols-4">
                <div><dt>Status</dt><dd><strong>{jobDetail.status}</strong></dd></div>
                <div><dt>Attempts</dt><dd><strong>{jobDetail.attempts} / {jobDetail.maxAttempts}</strong></dd></div>
                <div><dt>Last error</dt><dd><strong>{jobDetail.lastError || "None"}</strong></dd></div>
                <div><dt>Created</dt><dd><strong>{formatDate(jobDetail.createdAt)}</strong></dd></div>
              </dl>
            )}
            <button type="button" className="btn" onClick={closeJob}>Close</button>
          </div>
        </Panel>
      )}
    </>
  );
}
export function PerformancePage({ user, companyName }: { user: User; companyName?: string }) {
  const { data, error, loading, refresh } = useResource(
    async () => ({
      metrics: await getPerformanceMetrics(user),
      docs: await getDocuments(user),
    }),
    user.id,
  );
  if (loading) return <LoadingState />;
  if (error || !data) return <ErrorState message={error} retry={refresh} />;
  const standardised = data.docs.filter((d) => ["COMPLETED", "VALIDATED", "STANDARDISED"].includes(d.status)).length;
  const exceptions = data.docs.filter((d) => d.status === "EXCEPTION").length;
  const inReview = data.docs.filter((d) => d.status === "IN_REVIEW").length;
  const failed = data.docs.filter((d) => d.status === "FAILED").length;
  const jobs = data.metrics.find((m) => m.label.toLowerCase().includes("processed"))?.value ?? "—";
  return (
    <div className="dashboard-page company-performance-page">
      <div className="workspace-dashboard-header dashboard-reference-header">
        <MalaysiaDayNight />
        <div>
          <span className="workspace-dashboard-kicker">COMPANY PERFORMANCE</span>
          <h1>{companyName ? `How ${companyName} is doing` : "How the company is doing"}</h1>
        </div>
        <div className="workspace-dashboard-actions">
          <button className="btn primary" onClick={() => downloadCsv("performance-report.csv", [
            ["Metric", "Value"],
            ...(companyName ? [["Company", companyName]] : []),
            ["Documents", String(data.docs.length)],
            ["Standardised", String(standardised)],
            ["In review", String(inReview)],
            ["Exceptions", String(exceptions)],
            ["Processing jobs", String(jobs)],
            ["Failed documents", String(failed)],
          ])}><Download size={16} /> Export</button>
        </div>
      </div>

      <section className="performance-block">
        <div className="performance-heading">
          <span className="workspace-dashboard-kicker">COMPANY TOTALS</span>
          <h2>Documents in this company</h2>
        </div>
        <div className="performance-metric-row">
          <div><strong>{data.docs.length}</strong><span>Documents</span></div>
          <div><strong>{standardised}</strong><span>Standardised</span></div>
          <div><strong>{inReview}</strong><span>In review</span></div>
          <div><strong>{exceptions}</strong><span>Exceptions</span></div>
        </div>
      </section>

      <section className="performance-block">
        <div className="performance-heading">
          <span className="workspace-dashboard-kicker">PROCESSING</span>
          <h2>Jobs and quality</h2>
        </div>
        <div className="performance-metric-row">
          <div><strong>{jobs}</strong><span>Processing jobs</span></div>
          <div><strong>{failed}</strong><span>Failed documents</span></div>
          <div><strong>{data.metrics.find((m) => m.label.toLowerCase().includes("success"))?.value ?? "—"}</strong><span>Processing success rate</span></div>
          <div><strong>{data.metrics.find((m) => m.label.toLowerCase().includes("time"))?.value ?? "—"}</strong><span>Avg. processing time</span></div>
          <div><strong>{data.metrics.find((m) => m.label.toLowerCase().includes("exception rate"))?.value ?? "—"}</strong><span>Open exception rate</span></div>
        </div>
      </section>

      <section className="performance-block">
        <div className="performance-heading">
          <span className="workspace-dashboard-kicker">TRENDS</span>
          <h2>How the company is moving</h2>
        </div>
        <div className="performance-trends">
          <TrendChart />
          <TrendChart kind="accuracy" />
          <TrendChart kind="exceptions" />
        </div>
      </section>
    </div>
  );
}
export function AuditPage({
  user,
  tenantId,
  companyName,
}: {
  user: User;
  tenantId?: string;
  companyName?: string;
}) {
  const { data, error, loading, refresh } = useResource(
    () => getAuditLogs(user),
    user.id,
  );
  const aiAudit = useResource(() => getAiAudit(user), user.id);
  const [search, setSearch] = useState("");
  const [action, setAction] = useState("");
  if (loading) return <LoadingState />;
  if (error || !data) return <ErrorState message={error} retry={refresh} />;
  return (
    <>
      <PageHeader
        eyebrow="GOVERNANCE"
        title="Audit logs"
        description={companyName ? `${companyName}: decisions, corrections and administrative changes.` : "Trace decisions, corrections, and administrative changes."}
      />
      <Panel>
        <div className="filter-bar">
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder="Search user, action, or resource…"
          />
          <Filter
            label="Actions"
            value={action}
            onChange={setAction}
            options={Array.from(new Set(data.map((a) => a.action)))}
          />
        </div>
        <p className="today-filter-note">Shows the newest 500 entries at most. Sorting and search cover only these.</p>
        <DataTable
          pageSizes={LIST_PAGE_SIZES}
          rows={data.filter(
            (a) =>
              (!tenantId || a.tenantId === tenantId) &&
              (!action || a.action === action) &&
              `${a.user} ${a.action} ${a.resource}`
                .toLowerCase()
                .includes(search.toLowerCase()),
          )}
          rowKey={(a) => a.id}
          columns={[
            {
              label: "Timestamp",
              sortValue: (a) => sortDate(a.timestamp),
              render: (a) => (
                <div>
                  {formatDate(a.timestamp)}
                  <small>
                    {formatTime(a.timestamp)}
                  </small>
                </div>
              ),
            },
            {
              label: "User",
              sortValue: (a) => a.user,
              render: (a) => <strong>{a.user}</strong>,
            },
            {
              label: "Role",
              sortValue: (a) => a.role,
              render: (a) => (
                <span className="audit-role">
                  {a.role.replaceAll("_", " ")}
                </span>
              ),
            },
            {
              label: "Action",
              sortValue: (a) => a.action,
              render: (a) => (
                <span className="audit-action">
                  {a.action.replaceAll("_", " ")}
                </span>
              ),
            },
            { label: "Resource", sortValue: (a) => a.resource, render: (a) => a.resource },
            {
              label: "Details",
              render: (a) =>
                user.role === "SUPER_ADMIN" &&
                a.action === "EXTRACTION_CORRECTED"
                  ? "Extraction field corrected; details available through authorised support."
                  : a.details,
            },
          ]}
        />
      </Panel>
      {user.role !== "ACCOUNTANT" && (
        <Panel title="AI call audit" subtitle="Metadata only: prompts, OCR text, and model payloads are never shown.">
          {aiAudit.loading ? <LoadingState /> : aiAudit.error ? <ErrorState message={aiAudit.error} retry={aiAudit.refresh} /> : (
            <DataTable
              pageSizes={LIST_PAGE_SIZES}
              rows={aiAudit.data ?? []}
              rowKey={(a) => a.id}
              columns={[
                { label: "Date", sortValue: (a) => sortDate(a.timestamp), render: (a) => formatDate(a.timestamp) },
                { label: "Document", sortValue: (a) => a.documentCode, render: (a) => a.documentCode },
                { label: "Provider / model", sortValue: (a) => `${a.provider ?? "local"} / ${a.model ?? "n/a"}`, render: (a) => `${a.provider ?? "local"} / ${a.model ?? "n/a"}` },
                { label: "Seconds", sortValue: (a) => a.seconds, render: (a) => a.seconds ?? "—" },
                { label: "Tokens", sortValue: (a) => (a.promptTokens ?? 0) + (a.completionTokens ?? 0), render: (a) => `${a.promptTokens ?? 0} + ${a.completionTokens ?? 0}` },
                { label: "Outcome", sortValue: (a) => a.outcome, render: (a) => a.outcome },
              ]}
            />
          )}
        </Panel>
      )}
    </>
  );
}
