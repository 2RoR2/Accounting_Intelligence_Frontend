"use client";
import { useState, type ReactNode } from "react";
import { DataTable, Money } from "@/components/common/ui";
import { ReviewSource } from "@/features/common/documents/review/source-pages";
import { documentDisplayName } from "@/lib/document-display-name";
import { getDocument, getExtraction } from "@/lib/api/document.service";
import { getLedgerJournal, type JournalDetail } from "@/lib/api/ledger.service";
import { formatDate } from "@/lib/format";
import type { Document, Extraction, User } from "@/types";
import { journalTotals, type JournalLine, type VerifiedField } from "./supervision-logic";

/**
 * FE-02: the source page beside the journal, on one screen. An approval and a batch check use the same pane, so a
 * person always decides with both in view. The page is the review screen's own viewer (UI-08).
 */
export interface Evidence { doc: Document | null; extraction: Extraction | null; journal: JournalDetail | null }

/** Each part may fail on its own: the pane says which one is missing, and the caller decides what that forbids. */
export async function loadEvidence(user: User, documentId?: string | null, journalId?: string | null): Promise<Evidence> {
  const optional = <T,>(work: Promise<T> | null) => work ? work.catch(() => null) : Promise.resolve(null);
  const [doc, extraction, journal] = await Promise.all([
    optional(documentId ? getDocument(user, documentId) : null),
    optional(documentId ? getExtraction(user, documentId) : null),
    optional(journalId ? getLedgerJournal(journalId) : null),
  ]);
  return { doc, extraction, journal };
}

/** Whose document it is, for a list: the supplier or customer, else the file's own name. */
export const partyName = (doc: Document | undefined | null) => doc ? doc.supplier || doc.customer || documentDisplayName(doc, doc.name) : null;

export function EvidenceSplit({ evidence, documentId, fields = [], selected, onSelect, retry, onBack, children }: {
  evidence: Evidence; documentId?: string | null; fields?: VerifiedField[];
  selected?: string; onSelect?: (key: string) => void; retry: () => void; onBack?: () => void; children: ReactNode;
}) {
  const { doc, extraction } = evidence;
  const [own, setOwn] = useState<string>();
  const key = selected ?? own;
  const select = onSelect ?? setOwn;
  const label = (name: string) => extraction?.fields[name]?.label ?? name;
  const shown = fields.length ? fields.map((field) => field.key) : Object.keys(extraction?.fields ?? {});
  if (!documentId) return <div className="agents-facts-pane">{children}</div>;
  return (
    <div className="agents-split">
      <div className="agents-source review-doc" role="region" aria-label="Source document">
        {doc && extraction
          ? <ReviewSource documentId={documentId} name={documentDisplayName(doc, doc.name)} mimeType={doc.mimeType} extraction={extraction}
            fields={shown.map((name) => ({ key: name, label: label(name), evidence: extraction.fields[name]?.evidence ?? [] }))}
            selected={key ? { key, label: label(key), evidence: extraction.fields[key]?.evidence ?? [] } : undefined}
            onSelectField={select} />
          : <div className="agents-missing" role="alert">
            <p>The document could not be loaded, so there is no page to check against.</p>
            <button type="button" className="btn" onClick={retry}>Try again</button>
          </div>}
      </div>
      {onBack && <button type="button" className="btn small agents-back-to-field" onClick={onBack}>Back to the field</button>}
      <div className="agents-facts-pane">{children}</div>
    </div>
  );
}

/** Debits and credits with their totals. */
export function JournalTable({ title, date, lines }: { title: string; date?: string | null; lines: JournalLine[] }) {
  const totals = journalTotals(lines);
  return (
    <section aria-label={title}>
      <h3 className="agents-subhead">{title}{date && <span className="agents-muted">Dated {formatDate(date)}</span>}</h3>
      <DataTable
        rows={[...lines.map((line, index) => ({ ...line, key: String(index), total: false })),
          { accountId: "", code: "", name: "Total", ...totals, key: "total", total: true }]}
        rowKey={(line) => line.key} pageSizes={[50]}
        columns={[
          { label: "Account", render: (line) => <span className="agents-name">{line.total ? <strong>Total</strong> : `${line.code}${line.name ? ` ${line.name}` : ""}`}</span> },
          { label: "Debit", align: "right", render: (line) => <Side value={line.debit} total={line.total} /> },
          { label: "Credit", align: "right", render: (line) => <Side value={line.credit} total={line.total} /> },
        ]} />
      {!totals.balanced && <p className="agents-problem" role="alert">The debits and credits do not match.</p>}
    </section>
  );
}
/** The side a line does not use stays empty, as in a ledger. */
const Side = ({ value, total }: { value: string; total: boolean }) =>
  Number(value) || total ? <Money value={value} className={total ? "font-semibold" : ""} /> : null;

export const postedLines = (journal: JournalDetail): JournalLine[] =>
  journal.lines.map(({ accountId, code, name, debit, credit }) => ({ accountId, code, name, debit, credit }));
