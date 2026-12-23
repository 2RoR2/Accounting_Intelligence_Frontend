"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { documentDisplayName } from "@/lib/document-display-name";
import { CheckCircle2, ChevronRight, RotateCcw, XCircle, ExternalLink, FileText } from "lucide-react";
import type { Extraction, User } from "@/types";
import { useResource } from "@/features/common/hooks/use-resource";
import { getDocuments, getExtraction, getValidationReport } from "@/lib/api/document.service";
import { canDecideReview } from "@/lib/permissions/document-review";
import { decimalDisplay, validationSummary } from "@/lib/api/document-contract";
import { approvalBlockers } from "@/features/common/documents/review/key-fields";
import { bulkApproveReviews, decideDocumentReview, DEFAULT_SUBMIT_NOTE, getDocumentReviews } from "@/lib/api/workflow.service";
import { useBulkSelection } from "@/features/common/bulk-actions";
import { DocumentTabBar } from "@/features/common/documents/document-tab-bar";
import { reviewTabs } from "@/features/common/documents/document-tabs";
import { BULK_LIMIT, bulkResultSummary, saveApprovedToRecords, savedToRecordsSummary } from "@/features/common/bulk-selection";
import { standardiseDocument } from "@/lib/api/record.service";
import { acknowledgeFraud, getDocumentFraud } from "@/lib/api/inbox.service";
import { approveAnywayCodes, type FraudResult } from "@/features/common/inbox/inbox-contract";
import { ApproveAnywayDialog, ShieldFlagList, hasFraudWarnings } from "@/features/common/inbox/shield";
import { fraudWarningsOf } from "./approval-fraud";
import {
  Badge,
  DataTable,
  ErrorState,
  Field,
  LoadingState,
  Modal,
  PageHeader,
  Panel,
  SearchInput,
  Toast,
  formatDate,
  money,
} from "@/components/common/ui";
import { LIST_PAGE_SIZES, sortDate, sortNumber } from "@/components/common/ui/data-table-model";

type Change = { label: string; from: string; to: string };

/** The width under which the queue's buttons move under each row (Tailwind's max-sm). */
const PHONE = "(max-width: 639.98px)";
function usePhone() {
  return useSyncExternalStore(
    (onChange) => { const query = window.matchMedia(PHONE); query.addEventListener("change", onChange); return () => query.removeEventListener("change", onChange); },
    () => window.matchMedia(PHONE).matches,
    () => false,
  );
}

export function ApprovalQueuePage({ user }: { user: User }) {
  const base = user.role === "LOCAL_ADMIN" ? "/company" : "/workspace";
  const [search, setSearch] = useState("");
  const [note, setNote] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [decisionError, setDecisionError] = useState("");
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkSummary, setBulkSummary] = useState("");
  const [bulkError, setBulkError] = useState("");
  const [confirm, setConfirm] = useState<Array<{ documentId: string; expectedContentRevision: number; number: string }>>([]);
  // Audit 2026-11-29: a document Fraud Shield flags (e.g. a possible duplicate) was approved here in one click, with no
  // warning. The queue now shows the flags and asks for the same "approve anyway" reason as the document page.
  const [anyway, setAnyway] = useState<{ documentId: string; revision: number } | null>(null);

  // UI-10: the rows carry the key they were loaded for, so a change of user or company never shows the last one's
  // documents, ticks or open rows while the new list loads.
  const queueKey = `approval-queue:${user.id}:${user.tenantId ?? ""}`;
  const [opened, setOpened] = useState<{ key: string; ids: string[] }>({ key: queueKey, ids: [] });
  const openIds = new Set(opened.key === queueKey ? opened.ids : []);
  const toggleOpen = (id: string) => setOpened({ key: queueKey, ids: openIds.has(id) ? [...openIds].filter((other) => other !== id) : [...openIds, id] });
  const phone = usePhone();
  const { data, error, loading, refresh } = useResource(async () => {
    const docs = await getDocuments(user, { status: "IN_REVIEW" });
    const items = await Promise.all(docs.map(async (doc) => {
      const [extraction, reviews, validation, fraud] = await Promise.all([
        getExtraction(user, doc.id).catch(() => null),
        getDocumentReviews(doc.id).catch(() => null),
        getValidationReport(user, doc.id).catch(() => null),
        // Off (AI_ASSIST off) or failed: no flags, as on the document page; approval still works.
        getDocumentFraud(doc.id).catch((): FraudResult | null => null),
      ]);
      return { doc, extraction, reviews, validation, fraud };
    }));
    return { key: queueKey, items };
  }, queueKey);
  useEffect(() => {
    const timer = window.setInterval(() => { if (document.visibilityState === "visible") void refresh(); }, 15000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  async function decide(documentId: string, decision: "approved" | "rejected" | "returned", revision: number,
    anywayReason?: { codes: string[]; reason: string }) {
    setBusyId(documentId);
    setMessage("");
    setDecisionError("");
    try {
      if (anywayReason) await acknowledgeFraud(documentId, anywayReason.codes, anywayReason.reason);
      const fallback = anywayReason ? `Approved anyway: ${anywayReason.reason.trim().slice(0, 300)}` : defaultNote(decision);
      await decideDocumentReview(documentId, decision, note.trim() || fallback, revision);
      if (decision === "approved") {
        // An approved document is saved to records straight away, so it shows in "Approved, not posted yet".
        const saved = await saveApprovedToRecords([documentId], (id) => standardiseDocument(user, id));
        if (saved.failed.length) setDecisionError(`Document approved, but not saved to records: ${saved.failed[0].reason} Open it and use Save to records.`);
        else setMessage("Document approved and saved to records.");
      } else {
        setMessage(decision === "returned" ? "Document returned for revalidation." : "Document rejected.");
      }
      setNote("");
      await refresh();
    } catch (e) {
      setDecisionError(e instanceof Error ? e.message : "Decision failed. Refresh and try again.");
    } finally {
      setBusyId(null);
    }
  }

  const rows = (data?.key === queueKey ? data.items : []).filter(({ doc }) =>
    `${doc.code ?? ""} ${documentDisplayName(doc, doc.name)} ${doc.name} ${doc.supplier ?? ""} ${doc.customer ?? ""}`
      .toLowerCase()
      .includes(search.toLowerCase()),
  ).map((row) => {
    const { doc, extraction, reviews, validation, fraud } = row;
    const warnings = fraudWarningsOf(fraud);
    const revision = doc.contentRevision ?? extraction?.contentRevision;
    const canDecide = canDecideReview(user, doc, reviews);
    const canApprove = canDecide && validation?.validationStatus === "PASS" && validation.coverageComplete !== false;
    // Bug b (24 Nov demo): the Approve button was greyed out with no reason.
    const blockers = canApprove ? [] : approvalBlockers({ canDecide, ownSubmission: reviews?.submissions?.[0]?.submittedBy === user.id,
      report: validation, blocking: validationSummary(validation?.results ?? []).blocking });
    return { ...row, revision, canApprove, blockers, warnings, selectionKey: `${doc.id}:${revision}` };
  });
  const canBulkApprove = user.role === "LOCAL_ADMIN";
  // A flagged document needs its own reason, so bulk approve leaves it out.
  const eligible = canBulkApprove ? rows.filter((row) => row.canApprove && !!row.revision && row.warnings.length === 0) : [];
  const selection = useBulkSelection(eligible.map((row) => row.selectionKey), `${user.id}:${search}`);

  async function approveSelected() {
    if (!canBulkApprove || bulkBusy || !confirm.length) return;
    setBulkBusy(true);
    setBulkError("");
    setBulkSummary("");
    try {
      const { results } = await bulkApproveReviews(confirm.map(({ documentId, expectedContentRevision }) => ({
        documentId, expectedContentRevision,
      })), note.trim() || undefined);
      const names = new Map(confirm.map((item) => [item.documentId, item.number]));
      const label = (id: string) => names.get(id) ?? id;
      const saved = await saveApprovedToRecords(results.filter((item) => item.ok).map((item) => item.documentId),
        (id) => standardiseDocument(user, id));
      setBulkSummary([bulkResultSummary("approved", results, (item) => label(item.documentId)), savedToRecordsSummary(saved, label)]
        .filter(Boolean).join(". "));
      setConfirm([]);
      setNote("");
      selection.clear();
      await refresh();
    } catch (e) {
      setBulkError(e instanceof Error ? e.message : "Unable to approve the selected documents.");
    } finally {
      setBulkBusy(false);
    }
  }

  if (loading) return <LoadingState />;
  if (error || !data) return <ErrorState message={error} retry={refresh} />;
  if (data.key !== queueKey) return <LoadingState />;

  const busy = !!busyId || bulkBusy;
  type Row = (typeof rows)[number];
  const code = ({ doc }: Row) => doc.code || doc.name;
  const party = ({ doc }: Row) => doc.supplier || doc.customer;
  const amountOf = ({ doc, extraction }: Row) => doc.totalAmount ?? extraction?.fields.total?.value;
  const amountText = (row: Row) => {
    const amount = amountOf(row);
    const currency = row.extraction?.fields.currency?.value;
    return amount != null && amount !== "" && Number.isFinite(Number(amount)) && (!currency || currency === "MYR")
      ? money(amount) : decimalDisplay(amount, currency);
  };
  const submittedAt = ({ doc, reviews }: Row) => reviews?.submissions?.[0]?.createdAt ?? doc.createdAt;
  // What the accountant changed or wrote, said on the closed row so nobody approves without knowing there is more.
  const summaryOf = ({ extraction, reviews }: Row) => {
    const changes = changeList(extraction).length;
    const written = reviews?.submissions?.[0]?.note?.trim();
    return [changes ? `${changes} change${changes === 1 ? "" : "s"}` : "", written && written !== DEFAULT_SUBMIT_NOTE ? (changes ? "note" : "Note") : ""]
      .filter(Boolean).join(" · ");
  };

  const decisionButtons = ({ doc, revision, canApprove, warnings }: Row) => (
    <div className="row-actions">
      <button type="button" className="btn primary small" disabled={busy || !canApprove} onClick={() => hasFraudWarnings({ status: "on", flags: warnings })
        ? setAnyway({ documentId: doc.id, revision: revision ?? 1 }) : decide(doc.id, "approved", revision ?? 1)}><CheckCircle2 size={14} /> {warnings.length ? "Approve anyway…" : "Approve"}</button>
      <button type="button" className="btn small" disabled={busy} onClick={() => decide(doc.id, "returned", revision ?? 1)}><RotateCcw size={14} /> Return</button>
      <button type="button" className="btn small danger" disabled={busy} onClick={() => decide(doc.id, "rejected", revision ?? 1)}><XCircle size={14} /> Reject</button>
    </div>
  );

  // Under each row: warnings and blockers always show; the evidence shows when the row is opened.
  const under = (row: Row) => {
    const { doc, extraction, reviews, blockers, warnings } = row;
    const open = openIds.has(doc.id);
    if (!phone && !open && !warnings.length && !blockers.length) return null;
    const changes = open ? changeList(extraction) : [];
    const submittingNote = reviews?.submissions?.[0]?.note;
    return (
      <div className="approval-under">
        {warnings.length > 0 && <div className="notice danger approval-fraud" role="note" aria-label={`Fraud Shield warnings for ${code(row)}`}>
          <strong>Fraud Shield: {warnings.length === 1 ? "1 warning" : `${warnings.length} warnings`}.</strong> Approving asks why it is safe.
          <ShieldFlagList flags={warnings} prefix={base.slice(1)} />
        </div>}
        {blockers.length > 0 && <ul className="review-approve-reasons" aria-label={`Why ${code(row)} cannot be approved`}>
          {blockers.map((reason) => <li key={reason}>{reason}</li>)}</ul>}
        {open && <div className="approval-changes">
          <p>File: {doc.name}</p>
          {submittingNote && <p>Note: {submittingNote}</p>}
          <h3>Changes made</h3>
          {changes.length === 0 ? (
            <p>No field or line edits were recorded. The accountant submitted the extracted values as they were.</p>
          ) : (
            <ul>
              {changes.map((change, index) => (
                <li key={`${index}-${change.label}`}>
                  <strong>{change.label}</strong>
                  <span>{change.from || "empty"}</span>
                  <em>→</em>
                  <span>{change.to || "empty"}</span>
                </li>
              ))}
            </ul>
          )}
          <Link className="btn small" href={`${base}/documents/${doc.id}`}><ExternalLink size={14} /> Open file</Link>
        </div>}
        {phone && decisionButtons(row)}
      </div>
    );
  };

  return (
    <div className="approval-queue-page">
      <PageHeader
        eyebrow="REVIEW"
        title="Approval queue"
        description="Each item shows the file the accountant edited and the changes they made."
      />
      {message && <Toast message={message} />}
      {decisionError && <p className="notice danger" role="alert">{decisionError}</p>}
      {bulkSummary && <p className="notice" role="status">{bulkSummary}</p>}
      <Panel title="Waiting for approval" subtitle={`${rows.length} document${rows.length === 1 ? "" : "s"} in review`}>
        <DocumentTabBar label="Review lanes" tabs={reviewTabs(base, user.role, { page: "approvals" })} />
        <div className="approval-toolbar">
          <SearchInput value={search} onChange={setSearch} placeholder="Search code, file, supplier, or customer…" />
          <Field label="Decision note · Optional (applied to the next action)">
            <textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Add a short note for the audit trail…" rows={2} />
          </Field>
        </div>
        <DataTable<Row>
          key={queueKey}
          className={phone ? "approval-phone-layout" : undefined}
          pageSizes={LIST_PAGE_SIZES}
          rows={rows}
          rowKey={(row) => row.selectionKey}
          rowBelow={under}
          emptyMessage={search
            ? "No documents match this search. Clear it to see the approval queue."
            : "Nothing is waiting for approval. Documents appear here when an accountant submits them."}
          selection={canBulkApprove ? {
            selected: selection.checked,
            onToggle: selection.toggle,
            onToggleAll: selection.toggleAll,
            allSelected: selection.allSelected,
            allLabel: `Select all${eligible.length > BULK_LIMIT ? ` (first ${BULK_LIMIT})` : ""}`,
            allDisabled: busy || !eligible.length,
            label: (row) => `Select ${code(row)}`,
            disabled: (row, checked) => busy || !row.canApprove || !row.revision || row.warnings.length > 0 || (selection.atLimit && !checked),
            onClear: busy ? undefined : selection.clear,
            actions: (
              <button type="button" className="btn primary" disabled={busy || !selection.ids.length} onClick={() => {
                setBulkError("");
                setConfirm(eligible.filter((row) => selection.checked.has(row.selectionKey)).map(({ doc, revision }) => ({
                  documentId: doc.id, expectedContentRevision: revision!, number: doc.code || doc.name,
                })));
              }}>Approve selected</button>
            ),
          } : undefined}
          columns={[
            {
              label: "Document",
              sortValue: code,
              render: (row) => (
                <div className="approval-document">
                  <button type="button" className="approval-toggle" aria-expanded={openIds.has(row.doc.id)}
                    aria-label={`Details for ${code(row)}`} onClick={() => toggleOpen(row.doc.id)}>
                    <ChevronRight size={16} aria-hidden="true" />
                  </button>
                  <span>
                    <strong>{code(row)}</strong>
                    <Link href={`${base}/documents/${row.doc.id}`}><FileText size={14} /> {documentDisplayName(row.doc, row.doc.name)}</Link>
                    <Badge>{(row.doc.kind || row.doc.type || "DOCUMENT").replaceAll("_", " ")}</Badge>
                    <span className="approval-phone">{party(row) || "—"} · {formatDate(submittedAt(row))}</span>
                    {summaryOf(row) && <button type="button" className="text-link approval-summary" aria-expanded={openIds.has(row.doc.id)}
                      aria-label={`${summaryOf(row)} on ${code(row)}`} onClick={() => toggleOpen(row.doc.id)}>{summaryOf(row)}</button>}
                  </span>
                </div>
              ),
            },
            { label: "Supplier / customer", className: "max-sm:hidden", render: (row) => party(row) || "—", sortValue: party },
            { label: "Amount", render: amountText, sortValue: (row) => sortNumber(amountOf(row)) },
            { label: "Submitted", className: "max-sm:hidden", render: (row) => formatDate(submittedAt(row)), sortValue: (row) => sortDate(submittedAt(row)) },
            // Last, so leaving it out on a phone keeps the other columns (and the sort order) where they are.
            ...(phone ? [] : [{ label: "Actions", render: decisionButtons }]),
          ]}
        />
      </Panel>
      {anyway && (() => {
        const flags = rows.find((row) => row.doc.id === anyway.documentId)?.warnings ?? [];
        return <ApproveAnywayDialog flags={flags} prefix={base.slice(1)} busy={!!busyId} onCancel={() => setAnyway(null)}
          onConfirm={(reason) => { const target = anyway; setAnyway(null);
            void decide(target.documentId, "approved", target.revision, { codes: approveAnywayCodes(flags), reason }); }} />;
      })()}
      {confirm.length > 0 && (
        <Modal title="Approve selected documents" onClose={() => setConfirm([])} closeDisabled={bulkBusy}>
          <div className="panel-body">
            <p>Approve {confirm.length} {confirm.length === 1 ? "document" : "documents"}?</p>
            {bulkError && <p className="notice danger" role="alert">{bulkError}</p>}
            <div className="modal-actions">
              <button type="button" className="btn" disabled={bulkBusy} onClick={() => setConfirm([])}>Cancel</button>
              <button type="button" className="btn primary" disabled={bulkBusy} onClick={() => void approveSelected()}>{bulkBusy ? "Approving…" : "Approve selected"}</button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

function changeList(extraction: Extraction | null): Change[] {
  if (!extraction) return [];
  const fieldChanges = Object.values(extraction.fields ?? {})
    .filter((field) => field.correctedBy)
    .map((field) => ({
      label: field.label || "Field",
      from: field.rawValue || field.normalizedValue || field.original || "",
      to: field.currentValue || field.value || "",
    }))
    // A value changed and changed back is not a change (UAT H4 defect 2: "Supplier X -> X").
    .filter((change) => change.from.trim() !== change.to.trim());
  const lineChanges = (extraction.lineCorrections ?? []).map((item) => ({
    label: `Line · ${item.field_key.replaceAll("_", " ")}`,
    from: item.old_value || "",
    to: item.new_value || "",
  })).filter((change) => change.from.trim() !== change.to.trim());
  return [...fieldChanges, ...lineChanges];
}

function defaultNote(decision: "approved" | "rejected" | "returned") {
  if (decision === "approved") return "Approved from the approval queue.";
  if (decision === "returned") return "Returned for revalidation from the approval queue.";
  return "Rejected from the approval queue.";
}
