"use client";

import { useState, type FormEvent } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, FileSpreadsheet, FileText } from "lucide-react";
import { Field, LoadingState, PageHeader, Panel } from "@/components/common/ui";
import { isoDateIn } from "@/features/common/erp/currency-rates";
import { useResource } from "@/features/common/hooks/use-resource";
import { downloadListReport, getListReport, listReportPath, type ListQuery, type ListReportKey } from "@/lib/api/list-reports";
import { defaultListQuery, LIST_REPORTS, periodText, queryIsValid } from "./report-pack-logic";
import { ListReportTable } from "./list-report-table";
import { AskButtons, Checks, PeriodFields, useDownload } from "./report-pack-view";
import "@/styles/report-pack.css";

const malaysiaTime = "Asia/Kuala_Lumpur";

function ListResult({ query, edited }: { query: ListQuery; edited: boolean }) {
  const { data, error, refresh } = useResource(() => getListReport(query), listReportPath(query));
  const download = useDownload();
  const blocked = !data || edited || download.busy !== null;
  const save = (format: "xlsx" | "pdf") => void download.save(format, (chosen) => downloadListReport(query, chosen));

  return <div className="rp-result">
    <div className="rp-actions" aria-busy={download.busy !== null}>
      <p className="rp-period">{data ? `${data.company} · ${periodText(query)} · ${data.count} ${data.count === 1 ? "item" : "items"} · MYR` : periodText(query)}</p>
      <div className="actions">
        <button type="button" className="btn" disabled={blocked} onClick={() => save("xlsx")}>
          <FileSpreadsheet size={15} aria-hidden="true" /> {download.busy === "xlsx" ? "Preparing…" : "Export Excel"}
        </button>
        <button type="button" className="btn" disabled={blocked} onClick={() => save("pdf")}>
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
    {data && <>
      <Checks checks={data.checks} />
      <ListReportTable report={data} />
      <p className="rp-muted rp-foot"><strong>What is counted:</strong> {data.basis}</p>
    </>}
  </div>;
}

/** One page for every list-style report: period, a name filter, the list with its totals, exports and Ask. */
export function ListReportPage({ report }: { report: ListReportKey }) {
  const [today] = useState(() => isoDateIn(malaysiaTime));
  const [query, setQuery] = useState<ListQuery>(() => defaultListQuery(report, today));
  const [draft, setDraft] = useState<ListQuery>(query);
  const pathname = usePathname();
  const meta = LIST_REPORTS[report];
  const party = meta.group === "purchases" || report.startsWith("aged-payables") ? "Supplier" : "Customer";
  const path = listReportPath(query);
  const edited = listReportPath(draft) !== path;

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
        <Field label={`${party} name contains`}>
          <input type="search" maxLength={80} placeholder="All" value={draft.contact ?? ""}
            onChange={(event) => setDraft({ ...draft, contact: event.target.value })} />
        </Field>
        <button type="submit" className="btn primary" disabled={!edited || !queryIsValid(draft)}>Run report</button>
      </form>
      <ListResult key={path} query={query} edited={edited} />
    </Panel>
  </div>;
}
