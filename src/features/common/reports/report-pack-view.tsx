"use client";

import { useState, type FormEvent } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, FileSpreadsheet, FileText, MessageSquareText, TriangleAlert } from "lucide-react";
import { MascotChip } from "@/components/mascot/placements";
import { Field, LoadingState, money, PageHeader, Panel } from "@/components/common/ui";
import { openAssistant, useAssistantAvailable } from "@/features/common/assistant";
import { isoDateIn } from "@/features/common/erp/currency-rates";
import { useResource } from "@/features/common/hooks/use-resource";
import type { ListQuery } from "@/lib/api/list-reports";
import {
  downloadPackReport, getBankAccounts, getPackReport, packReportPath,
  type PackFormat, type PackQuery, type PackReport, type PackReportKey, type ReportCheck,
} from "@/lib/api/report-pack";
import { askContext, defaultPackQuery, failedChecks, monthRange, PACK_REPORTS, periodText, previousMonth, queryIsValid } from "./report-pack-logic";
import { PackReportBody } from "./report-pack-tables";
import "@/styles/report-pack.css";

const malaysiaTime = "Asia/Kuala_Lumpur";
const dateInput = { type: "date", required: true, min: "0001-01-01", max: "9999-12-31" } as const;

/** The period picker: a date range, an as-of date, or the last month of the twelve-month grid. */
export function PeriodFields<Q extends PackQuery | ListQuery>({ draft, setDraft, today }: { draft: Q; setDraft: (query: Q) => void; today: string }) {
  const set = (change: Record<string, string>) => setDraft({ ...draft, ...change } as Q);
  if ("toMonth" in draft) {
    return <Field label="Twelve months ending *">
      <input type="month" required max={today.slice(0, 7)} value={draft.toMonth} onChange={(event) => set({ toMonth: event.target.value })} />
    </Field>;
  }
  if ("asOf" in draft) {
    return <Field label="As of *">
      <input {...dateInput} value={draft.asOf} onChange={(event) => set({ asOf: event.target.value })} />
    </Field>;
  }
  const month = today.slice(0, 7);
  const choose = (target: string) => set(monthRange(target, today));
  return <>
    <Field label="From date *">
      <input {...dateInput} max={draft.toDate || dateInput.max} value={draft.fromDate} onChange={(event) => set({ fromDate: event.target.value })} />
    </Field>
    <Field label="To date *">
      <input {...dateInput} min={draft.fromDate || dateInput.min} value={draft.toDate} onChange={(event) => set({ toDate: event.target.value })} />
    </Field>
    <div className="rp-quick" role="group" aria-label="Quick periods">
      <button type="button" className="btn ghost" onClick={() => choose(month)}>This month</button>
      <button type="button" className="btn ghost" onClick={() => choose(previousMonth(month))}>Last month</button>
    </div>
  </>;
}

type BankQuery = Extract<PackQuery, { report: "bank-reconciliation" }>;

/** Bank reconciliation also needs the statement account and, optionally, a statement balance typed from the bank. */
function BankFields({ draft, setDraft }: { draft: BankQuery; setDraft: (query: PackQuery) => void }) {
  const accounts = useResource(getBankAccounts, "report-pack-bank-accounts");
  const options = accounts.data?.accounts ?? [];
  return <>
    <Field label="Bank account">
      <select value={draft.bankAccountRef ?? options[0]?.bankAccountRef ?? ""} disabled={options.length === 0}
        onChange={(event) => setDraft({ ...draft, bankAccountRef: event.target.value })}>
        {options.length === 0 && <option value="">{accounts.loading ? "Loading accounts…" : "No bank statement imported"}</option>}
        {options.map((option) => <option key={option.bankAccountRef} value={option.bankAccountRef}>
          {option.name}{option.accountCode ? ` (${option.accountCode})` : ""}
        </option>)}
      </select>
    </Field>
    <Field label="Statement balance" hint="Optional. Blank uses the reconciliation periods.">
      <input inputMode="decimal" placeholder="From the bank statement" value={draft.statementBalance ?? ""}
        onChange={(event) => setDraft({ ...draft, statementBalance: event.target.value })} />
    </Field>
  </>;
}

const shown = (value: string | null) => (value === null ? "not available" : money(value));

export function Checks({ checks }: { checks: ReportCheck[] }) {
  if (checks.length === 0) return null;
  const failed = failedChecks(checks);
  return <details className={`rp-checks ${failed.length ? "rp-checks-bad" : "rp-checks-ok"}`} open={failed.length > 0}>
    <summary>
      {failed.length ? <TriangleAlert size={16} aria-hidden="true" /> : <CheckCircle2 size={16} aria-hidden="true" />}
      <span>{failed.length ? `${failed.length} of ${checks.length} checks need a look` : `All ${checks.length} checks pass`}</span>
      <span className="rp-muted">How these figures tie out</span>
    </summary>
    <ul>
      {checks.map((check) => <li key={check.key} className={check.passed ? "ok" : "bad"}>
        <strong>{check.passed ? "Pass" : "Needs a look"}</strong> {check.label}
        <span className="rp-muted"> (expected {shown(check.expected)}, shown {shown(check.actual)}
          {check.difference !== null && Number(check.difference) !== 0 ? `, difference ${money(check.difference)}` : ""})</span>
      </li>)}
    </ul>
  </details>;
}

/** Export buttons' state: which file is being prepared, and the last error. */
export function useDownload() {
  const [busy, setBusy] = useState<PackFormat | null>(null);
  const [error, setError] = useState("");
  async function save(format: PackFormat, exportFile: (format: PackFormat) => Promise<void>) {
    if (busy) return;
    setBusy(format);
    setError("");
    try {
      await exportFile(format);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The file could not be downloaded.");
    } finally {
      setBusy(null);
    }
  }
  return { busy, error, save };
}

/** Explain and Ask open the existing Ask AccordAI panel pinned to this report; hidden when AI_ASSIST is off. */
export function AskButtons({ query, disabled }: { query: PackQuery | ListQuery; disabled: boolean }) {
  const canAsk = useAssistantAvailable();
  if (!canAsk) return null;
  const context = askContext(query);
  return <>
    <button type="button" className="btn primary" disabled={disabled} onClick={() => openAssistant({ context, question: "Explain this report" })}>
      <MascotChip /> Explain this report
    </button>
    <button type="button" className="btn" disabled={disabled} onClick={() => openAssistant({ context })}>
      <MessageSquareText size={15} aria-hidden="true" /> Ask about this
    </button>
  </>;
}

export function ReportContent({ report }: { report: PackReport }) {
  return <>
    <Checks checks={report.checks} />
    <PackReportBody report={report} />
    {report.note && <p className="rp-muted rp-foot">{report.note}</p>}
  </>;
}

function ReportResult({ query, edited }: { query: PackQuery; edited: boolean }) {
  const { data, error, refresh } = useResource(() => getPackReport(query), packReportPath(query));
  const download = useDownload();
  const blocked = !data || edited || download.busy !== null;

  return <div className="rp-result">
    <div className="rp-actions" aria-busy={download.busy !== null}>
      <p className="rp-period">{data ? `${data.company} · ${periodText(query)} · MYR` : periodText(query)}</p>
      <div className="actions">
        <button type="button" className="btn" disabled={blocked} onClick={() => void download.save("xlsx", (format) => downloadPackReport(query, format))}>
          <FileSpreadsheet size={15} aria-hidden="true" /> {download.busy === "xlsx" ? "Preparing…" : "Export Excel"}
        </button>
        <button type="button" className="btn" disabled={blocked} onClick={() => void download.save("pdf", (format) => downloadPackReport(query, format))}>
          <FileText size={15} aria-hidden="true" /> {download.busy === "pdf" ? "Preparing…" : "Export PDF"}
        </button>
        <AskButtons query={query} disabled={!data || edited} />
      </div>
    </div>
    {download.error && <div className="notice danger" role="alert">{download.error}</div>}
    {error && <div className="rp-error">
      <div className="notice danger" role="alert">{error}</div>
      <button type="button" className="btn" onClick={() => void refresh()}>Try again</button>
    </div>}
    {!data && !error && <LoadingState variant="table" />}
    {data && <ReportContent report={data} />}
  </div>;
}

export function PackReportPage({ report }: { report: PackReportKey }) {
  const [today] = useState(() => isoDateIn(malaysiaTime));
  const [query, setQuery] = useState<PackQuery>(() => defaultPackQuery(report, today));
  const [draft, setDraft] = useState<PackQuery>(query);
  const pathname = usePathname();
  const meta = PACK_REPORTS[report];
  const path = packReportPath(query);
  const edited = packReportPath(draft) !== path;

  function run(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (queryIsValid(draft)) setQuery(draft);
  }

  return <div className="dashboard-page reports-page rp-page">
    <PageHeader title={meta.title} description={meta.description}
      actions={<Link className="btn ghost" href={`${pathname}?view=catalog`}><ArrowLeft size={15} aria-hidden="true" /> All reports</Link>} />
    <Panel>
      <form className="report-toolbar report-date-filters rp-filters" onSubmit={run}>
        <PeriodFields draft={draft} setDraft={setDraft} today={today} />
        {draft.report === "bank-reconciliation" && <BankFields draft={draft} setDraft={setDraft} />}
        <button type="submit" className="btn primary" disabled={!edited || !queryIsValid(draft)}>Run report</button>
      </form>
      <ReportResult key={path} query={query} edited={edited} />
    </Panel>
  </div>;
}
