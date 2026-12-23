"use client";

/** The lists below the first screen, each as a UI-05 table: balances by age, the monthly ledger and documents. */
import Link from "next/link";
import { DataTable, StatusBadge } from "@/components/common/ui";
import { documentDisplayName } from "@/lib/document-display-name";
import { formatDate, formatMonth } from "@/lib/format";
import { documentKindLabel } from "@/lib/glossary";
import { periodRows, rm } from "@/lib/template-dashboard";
import type { Document, User } from "@/types";
import { cn } from "@/lib/utils";
import { FigureRow, Section, SectionLink, SectionNote, SectionProblem, SURFACE } from "./dashboard-parts";

export type Load = { loading: boolean; failed: boolean; retry: () => void };

const AGE_LABEL: Record<string, string> = {
  not_due: "Not due", no_due_date: "No due date", "1_30_days": "1–30 days", "31_60_days": "31–60 days",
  "61_90_days": "61–90 days", over_90_days: "Over 90 days",
};
const AGE_ORDER = ["not_due", "no_due_date", "1_30_days", "31_60_days", "61_90_days", "over_90_days"];

const documentAction = (status: string) => {
  if (status === "FAILED") return "See problem";
  if (["EXTRACTED", "IN_REVIEW", "EXCEPTION", "CORRECTED"].includes(status)) return "Review";
  if (["UPLOADED", "QUEUED", "PROCESSING"].includes(status)) return "Check progress";
  return "View record";
};

type AgeRow = { bucket: string; amount: string; itemCount: number; currency: string };

/** Open invoices or bills in the company's currency, by how long they have been due. */
export function AgingSection({ id, title, side, rows, elsewhere, href, load }: {
  id: string;
  title: string;
  side: "invoices" | "bills";
  rows: AgeRow[];
  /** Other currencies with balances that this table leaves out. */
  elsewhere: { home: string; others: string[] };
  href: string;
  load: Load;
}) {
  const ordered = [...rows].sort((a, b) => AGE_ORDER.indexOf(a.bucket) - AGE_ORDER.indexOf(b.bucket));
  return (
    <Section id={id} title={title} hint={`Open ${side} by age, before amounts not yet posted or allocated.`}
      actions={<SectionLink href={href} title="Lists every approved record on this side; the table counts unpaid balances only.">View records</SectionLink>}>
      <div className={cn(SURFACE, "flex-1")}>
        {load.failed ? <SectionProblem message="The profit-and-loss report could not be loaded." onRetry={load.retry} />
          : load.loading ? <SectionNote>Loading…</SectionNote>
            : ordered.length ? (
              <DataTable rows={ordered} rowKey={(row) => row.bucket} columns={[
                { label: "Age", render: (row) => AGE_LABEL[row.bucket] ?? row.bucket },
                { label: "Items", render: (row) => row.itemCount, align: "right" },
                { label: "Amount", render: (row) => rm(row.amount, row.currency) },
              ]} />
            ) : (
              <SectionNote>{elsewhere.others.length ? `No unpaid ${elsewhere.home} balance; balances in ${elsewhere.others.join(", ")} are not shown here.` : "Nothing approved is unpaid."}</SectionNote>
            )}
      </div>
    </Section>
  );
}

/** The last twelve months: the four totals, then each month with activity. */
export function MonthlyLedger({ year, currency, base, empty, load }: {
  year: ReturnType<typeof periodRows>;
  currency: string;
  base: string;
  /** What to say when no month has activity. */
  empty: string;
  load: Load;
}) {
  const journals = `${base}/ledger?section=journals`;
  return (
    <Section id="dash-ledger-title" title="Monthly ledger" hint="Posted income and expenses over the last 12 months."
      actions={<><SectionLink href={`${base}/ledger?section=monthly`}>Open ledger</SectionLink><SectionLink href={journals}>View journals</SectionLink></>}>
      {load.failed ? <div className={SURFACE}><SectionProblem message="The monthly report could not be loaded." onRetry={load.retry} /></div>
        : load.loading ? <div className={SURFACE}><SectionNote>Loading…</SectionNote></div> : (
          <>
            <FigureRow label="Monthly summary" figures={[
              { key: "income", label: "Income", value: rm(year.income, currency) },
              { key: "expenses", label: "Expenses", value: rm(year.expenses, currency) },
              { key: "net", label: "Net result", value: rm(year.net, currency) },
              { key: "months", label: "Months with activity", value: year.rows.length || "—" },
            ]} />
            <div className={cn(SURFACE, "mt-3")}>
              {year.rows.length ? (
                <DataTable rows={[...year.rows].reverse()} rowKey={(row) => row.period} pageSizes={[24]} columns={[
                  { label: "Month", render: (row) => <Link className="text-link" href={journals}>{formatMonth(row.period.slice(0, 7), row.period)}</Link> },
                  { label: "Income", render: (row) => rm(row.income, currency), align: "right" },
                  { label: "Expenses", render: (row) => rm(row.expenses, currency), align: "right" },
                  { label: "Net result", render: (row) => rm(row.netProfit, currency), align: "right" },
                ]} />
              ) : <SectionNote>{empty}</SectionNote>}
            </div>
          </>
        )}
    </Section>
  );
}

export function ReviewDocuments({ documents, base, role, load }: { documents: Document[]; base: string; role: User["role"]; load: Load }) {
  return (
    <Section id="dash-review-title" title="Documents needing review" actions={<SectionLink href={`${base}/documents?lane=to-review`}>View all</SectionLink>}>
      <div className={cn(SURFACE, "flex-1")}>
        {load.failed ? <SectionProblem message="The review list could not be loaded." onRetry={load.retry} />
          : load.loading ? <SectionNote>Loading…</SectionNote>
            : documents.length ? (
              <DataTable rows={documents} rowKey={(doc) => doc.id} columns={[
                { label: "Document", render: (doc) => <Link className="text-link" href={`${base}/documents/${doc.id}`}>{documentDisplayName(doc, doc.name)}</Link> },
                { label: "Uploaded", render: (doc) => formatDate(doc.createdAt) },
                { label: "Status", render: (doc) => <StatusBadge status={doc.status} ready={doc.readyToSubmit} role={role} /> },
              ]} />
            ) : <SectionNote>No documents need review.</SectionNote>}
      </div>
    </Section>
  );
}

export function RecentDocuments({ documents, base, role, load }: { documents: Document[]; base: string; role: User["role"]; load: Load }) {
  return (
    <Section id="dash-recent-title" title="Recent documents" hint="The latest documents you can work on." actions={<SectionLink href={`${base}/documents`}>View all</SectionLink>}>
      <div className={cn(SURFACE, "flex-1")}>
        {load.failed ? <SectionProblem message="The documents could not be loaded." onRetry={load.retry} />
          : load.loading ? <SectionNote>Loading documents…</SectionNote>
            : documents.length ? (
              <DataTable rows={documents} rowKey={(doc) => doc.id} columns={[
                { label: "Document", render: (doc) => <Link className="text-link" href={`${base}/documents/${doc.id}`}>{documentDisplayName(doc, doc.name)}</Link> },
                { label: "Type", render: (doc) => documentKindLabel(doc.type) },
                { label: "Uploaded", render: (doc) => formatDate(doc.createdAt) },
                { label: "Status", render: (doc) => <StatusBadge status={doc.status} ready={doc.readyToSubmit} role={role} /> },
                { label: "Action", render: (doc) => <SectionLink href={`${base}/documents/${doc.id}`}>{documentAction(doc.status)}</SectionLink> },
              ]} />
            ) : <SectionNote>No documents yet. Upload an invoice, bill or receipt to begin.</SectionNote>}
      </div>
    </Section>
  );
}
