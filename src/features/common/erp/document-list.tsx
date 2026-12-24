"use client";

import Link from "next/link";
import { PAGE_PURPOSE, otherPageHref } from "@/lib/page-purpose";
import { numericColumn } from "@/lib/figures";
import { useEffect, useState } from "react";
import {
  Badge, EmptyState, Field, LoadingState, PageHeader, Panel, SearchInput, StatusBadge, formatDate, money,
  type Column,
} from "@/components/common/ui";
import { useResource } from "@/features/common/hooks/use-resource";
import {
  SCANNED_LIST_TYPES, getSharingStatus, listDocuments, postScannedRecord,
  type DocumentType, type ErpDocument,
} from "@/lib/api/erp.service";
import {
  deliveryRecord, documentHref, documentListTitle, documentStatusLabel, emptyListHint, hasOutstanding, quotationValidity,
  statusFilterOptions, type DocumentGroup,
} from "./document-logic";

type DocumentListProps = { base: string; group: DocumentGroup; type: DocumentType; canPost: boolean };
type Filters = NonNullable<Parameters<typeof listDocuments>[1]> & { page: number };

export function DocumentList({ base, group, type, canPost }: DocumentListProps) {
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState<Filters>({ page: 1, pageSize: 30 });
  const showsScanned = SCANNED_LIST_TYPES.has(type);
  const title = documentListTitle(type);

  useEffect(() => {
    const value = search.trim();
    const timer = window.setTimeout(() => {
      setFilters((current) => (current.search ?? "") === value ? current : { ...current, search: value, page: 1 });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  const filter = (changes: Partial<Filters>) => setFilters((current) => ({ ...current, ...changes, page: 1 }));

  return <>
    <PageHeader title={title} description={type === "bill" ? PAGE_PURPOSE.purchaseBills.description : undefined} actions={<>
      {type === "bill" && <Link className="btn" href={otherPageHref(base, "purchaseBills")}>{PAGE_PURPOSE.purchaseBills.other.label}</Link>}
      {type === "invoice" && canPost && <MyInvoisLink base={base} />}
      <Link className="btn primary" href={documentHref(base, group, type, "new")}>New</Link>
    </>} />
    {showsScanned && <p className="notice info mb-4">Approved scanned documents appear here too; each posts once whichever way it is posted.</p>}
    <Panel>
      <div className="filter-bar">
        <SearchInput value={search} onChange={setSearch} placeholder={`Search ${title.toLowerCase()}`} />
        <Field label="Status">
          <select value={filters.status ?? ""} onChange={(event) => filter({ status: (event.target.value || undefined) as Filters["status"] })}>
            <option value="">All</option>
            {statusFilterOptions(type, showsScanned)
              .map((status) => <option key={status} value={status}>{documentStatusLabel(status, type)}</option>)}
          </select>
        </Field>
        <Field label="Date from"><input type="date" value={filters.dateFrom ?? ""} onChange={(event) => filter({ dateFrom: event.target.value })} /></Field>
        <Field label="Date to"><input type="date" value={filters.dateTo ?? ""} onChange={(event) => filter({ dateTo: event.target.value })} /></Field>
        {showsScanned && <Field label="Source">
          <select value={filters.source ?? "all"} onChange={(event) => filter({ source: event.target.value as Filters["source"] })}>
            <option value="all">All</option><option value="typed">Typed</option><option value="scanned">Scanned</option>
          </select>
        </Field>}
      </div>
      <DocumentResults key={JSON.stringify(filters)} {...{ base, group, type, canPost, filters }}
        onPage={(page) => setFilters((current) => ({ ...current, page }))} />
    </Panel>
  </>;
}

function MyInvoisLink({ base }: { base: string }) {
  const { data } = useResource(getSharingStatus, "myinvois-link");
  return data?.myinvoisPrep ? <Link className="btn" href={`${base}/myinvois`}>MyInvois (prepared)</Link> : null;
}

function DocumentResults({ base, group, type, canPost, filters, onPage }: DocumentListProps & {
  filters: Filters;
  onPage: (page: number) => void;
}) {
  const { data, error, loading, refresh, setData } = useResource(() => listDocuments(type, filters), type);
  const [actionError, setActionError] = useState("");
  const [postingId, setPostingId] = useState<string>();

  async function post(id: string) {
    setPostingId(id);
    setActionError("");
    try {
      await postScannedRecord(id);
      setData((current) => {
        if (!current) return current;
        const items = current.items.map<ErpDocument>((row) => row.source === "scanned" && row.id === id
          ? { ...row, status: "ready", posted: true }
          : row).filter((row) => !filters.status || row.status === filters.status);
        return { ...current, items, total: current.total - (current.items.length - items.length) };
      });
      await refresh();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Unable to post this document.");
    } finally {
      setPostingId(undefined);
    }
  }

  if (loading) return <LoadingState variant="table" />;
  if (!data) return <div className="notice danger error-state" role="alert">
    <p>{error || "Unable to load documents."}</p>
    <button className="btn small" type="button" onClick={() => void refresh()}>Try again</button>
  </div>;

  // UI-11: the bank entry lists have 40 px rows and, on a phone, only the number, amount and action columns.
  const bank = group === "bank-entries";
  const wide = bank ? "max-sm:hidden" : undefined;
  const columns: Column<ErpDocument>[] = [
    { label: "Number", render: (row) => <>
      <strong>{row.number}</strong>
      {row.source === "typed" && row.displayName && <div className="text-xs text-slate-500">{row.displayName}</div>}
      {bank && <small className="sm:hidden">{formatDate(row.documentDate)} · {documentStatusLabel(row.status, type)} · {!row.posts ? "Record only" : row.posted ? "Posted" : "Not posted"}</small>}
    </> },
    { label: "Date", className: wide, render: (row) => formatDate(row.documentDate) },
    { label: "Contact", className: wide, render: (row) => row.contactName || "—" },
    { label: "Source", className: wide, render: (row) => <Badge>{row.source === "typed" ? "Typed" : "Scanned"}</Badge> },
    { label: "Amount", render: (row) => money(row.amount) },
  ];
  if (hasOutstanding(type)) columns.push(
    { label: "Outstanding", render: (row) => row.outstanding == null ? "—" : money(row.outstanding) },
    { label: "Payment", render: (row) => row.source === "typed" && row.paymentStatus ? <StatusBadge status={row.paymentStatus} /> : "—" },
  );
  columns.push(
    { label: "Status", className: wide, render: (row) => <>
      <StatusBadge status={documentStatusLabel(row.status, type)} />
      <ListNote row={row} type={type} />
    </> },
    { label: "Ledger", className: wide, render: (row) => !row.posts ? "Record only" : row.posted ? "Posted" : "Not posted" },
    { label: "Action", render: (row) => row.source === "typed"
      ? <Link className="btn small" href={documentHref(base, group, type, row.id)}>View</Link>
      : <div className="row-actions">
          <Link className="btn small" href={`${base}/documents/${encodeURIComponent(row.documentId)}`}>Open document</Link>
          {canPost && row.status === "approved" && <button type="button" className="btn small" disabled={!!postingId}
            onClick={() => void post(row.id)}>{postingId === row.id ? "Posting…" : "Post to ledger"}</button>}
        </div> },
  );

  const cellClass = (column: Column<ErpDocument>) =>
    [numericColumn(column.label) ? "num" : undefined, column.className].filter(Boolean).join(" ") || undefined;

  // The API owns pagination here. DataTable also slices rows into pages of eight.
  return <>
    {actionError && <div className="notice danger error-state" role="alert">{actionError}</div>}
    {data.items.length ? <div className={bank ? "table-scroll bank-entry-list" : "table-scroll"} role="region" aria-label="Documents" tabIndex={0}>
      <table>
        <thead><tr>{columns.map((column) => <th key={column.label} scope="col" className={cellClass(column)}>{column.label}</th>)}</tr></thead>
        <tbody>{data.items.map((row) => <tr key={`${row.source}:${row.id}`}>
          {columns.map((column) => <td key={column.label} className={cellClass(column)}>{column.render(row)}</td>)}
        </tr>)}</tbody>
      </table>
    </div> : <EmptyState message={hasFilters(filters) ? "No documents match these filters. Clear a filter to see the rest." : emptyListHint(type)} />}
    <div className="filter-bar" aria-label="Document pages">
      <button className="btn small" type="button" disabled={data.page <= 1 || !!postingId} onClick={() => onPage(data.page - 1)}>Previous</button>
      <span>Page {data.page} · {data.total} {data.total === 1 ? "result" : "results"}</span>
      <button className="btn small" type="button" disabled={data.nextPage == null || !!postingId}
        onClick={() => { if (data.nextPage != null) onPage(data.nextPage); }}>Next</button>
    </div>
  </>;
}

function todayIso() {
  const date = new Date();
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((part) => String(part).padStart(2, "0")).join("-");
}

/** Under the status: a sent quotation about to pass its valid-until date, and whether an issued delivery order is signed for. */
function ListNote({ row, type }: { row: ErpDocument; type: DocumentType }) {
  if (row.source !== "typed") return null;
  if (type === "quotation") {
    const note = quotationValidity(row.dueDate, row.status, todayIso());
    return note ? <small className={`list-note ${note.tone}`}>{note.label}</small> : null;
  }
  if (type === "delivery-order" && row.status === "ready") {
    const record = deliveryRecord(row.fields);
    return <small className={`list-note ${record ? "ok" : "warning"}`}>
      {record ? `Delivered ${formatDate(record.receivedOn)}` : "Awaiting signed copy"}</small>;
  }
  return null;
}

const hasFilters = (filters: Filters) => Object.entries(filters).some(([key, value]) => key !== "page" && key !== "pageSize" && !!value && value !== "all");

