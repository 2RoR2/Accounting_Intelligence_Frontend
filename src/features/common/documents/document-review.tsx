"use client";
import { formatDateTime, formatNumber, readable } from "@/lib/format";
import Link from "next/link";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode, type RefObject } from "react";
import { AlertTriangle, CheckCircle2, CircleDashed, CircleX, FileCheck2, Pencil, RefreshCw, Sparkles } from "lucide-react";
import type { CurrencyReview, EvidenceStatus, ExtractedField, SourceEvidence, User } from "@/types";
import { MissingLineForm } from "./missing-line-form";
import { documentDisplayName } from "@/lib/document-display-name";
import { AskSecondReading, SecondReadingResult, useSecondReading } from "./review/second-reading";
import { ReviewStatusStrip, TypePicker } from "./review/review-status-view";
import { TYPE_POPOVER_CLOSED, secondReadingsElsewhere, statusCounts, statusStrip, typePopover, type StatusPartId, type TypePopoverEvent } from "./review/review-status";
import { CURRENCY_SUPPORT, sourceCheckReason, aiAssistOutcomeLabel, alternativeCandidates, candidateText, dateReadings, dollarCurrencyChoices, processingSteps, validationRank, type ProcessingTrace } from "@/lib/api/document-contract";
import { useResource } from "@/features/common/hooks/use-resource";
import {
  acceptValidationReview,
  addExtractedLineItem,
  chooseDocumentKind,
  retryDocumentProcessing,
  getDocument,
  getExceptions,
  getExtraction,
  getSuggestedFixes,
  getValidationReport,
  revalidateDocument,
  updateExtractedField,
  updateExtractedLineItem,
} from "@/lib/api/document.service";
import { getAuditLogs } from "@/lib/api/audit.service";
import {
  getStandardisedRecords,
  standardiseDocument,
} from "@/lib/api/record.service";
import {
  Badge,
  DataTable,
  ErrorState,
  Field,
  LoadingState,
  Modal,
  Panel,
  StatusBadge,
  Toast,
  formatDate,
  useConfirm,
} from "@/components/common/ui";
import { formatMoney } from "@/lib/format";
import { ApprovalTick } from "@/components/common/ui/motion";
import { checkSentence, formatChosenBy, documentKindLabel, duplicateState, evidenceLabel, extractionStateLabel, readingFacts, readingReason, reviewSignalLabel, ruleCode, typePendingCheck } from "@/lib/glossary";
import { ChooseTypeControl, DocumentTypeNotice } from "./choose-type";
import { ApiError } from "@/lib/api/client";
import { canEditDocument, canDecideReview } from "@/lib/permissions/document-review";
import { decimalDisplay as money, fieldLabel, reviewableFinding, sourceKind, standardisationAvailable, validationState, validationSummary, documentReference } from "@/lib/api/document-contract";
import { TransactionAnomalyVisual } from "@/features/common/documents/transaction-anomaly-visual";
import { SourceEvidenceList } from "@/components/common/documents/document-viewer";
import { DocumentDetailPreview } from "@/features/common/documents/invoice-detail-preview";
import { RecordDetail } from "@/features/common/records/records";
import { TracePanel } from "@/features/common/trace/trace-panel";
import { SET_ASIDE_STATUSES, SetAsideBanner, SetAsideControl } from "./set-aside";
import {
  addDocumentComment,
  createCustomer,
  createSupplier,
  decideDocumentReview,
  getDocumentKindWorkflow,
  getDocumentReviews,
  getDocumentComments,
  saveDocumentDraft,
  submitDocumentReview,
  DEFAULT_SUBMIT_NOTE,
  type DocumentComment,
} from "@/lib/api/workflow.service";
import type { KeyboardEvent } from "react";
import { useRouter } from "next/navigation";
import { ReviewSource } from "./review/source-pages";
import { AddMissingInfo, BlockingChecksNotice, DueDateHelper } from "./review/review-extras";
import { addableFields, approvalBlockers, blockingFields, keyFieldsPresent, reviewNoticeChecks } from "./review/key-fields";
import { useReviewQueue } from "./review/use-review-queue";
import { PayeeHold } from "./review/payee-hold";
import { PostingPreviewPanel } from "./review/posting-preview";
import { AccountSuggestionPanel } from "./review/account-suggestion";
import { ApproveAnywayDialog, ShieldChip, ShieldPanel, hasFraudWarnings, useFraudShield } from "@/features/common/inbox/shield";
import { approveAnywayCodes } from "@/features/common/inbox/inbox-contract";
import { acknowledgeFraud } from "@/lib/api/inbox.service";
import { LINE_ITEM_FIELDS, SIGNAL_TEXT, correctionBy, documentTarget, enterAction, failedCheckNames, isToCheck, notFoundEntries, nextAfterSubmit, resolveLineItemField, reviewOrder, reviewShortcut, revisionToSubmit, settleDraft, stableOrder, stepField, suggestedValue, unsavedOutside, visibleEntries, type ReviewSignal, type SavedDraft } from "./review/review-logic";
import "@/styles/review.css";


/** What the reviewer sees under a field: the backend's review signal when present, else the evidence status, in plain words. */
const fieldStateText = (field: Pick<ExtractedField, "reviewSignal" | "evidenceStatus" | "state">) =>
  field.reviewSignal ? reviewSignalLabel(field.reviewSignal)
    : field.evidenceStatus ? evidenceLabel(field.evidenceStatus satisfies EvidenceStatus)
      : extractionStateLabel(field.state);

/** A reason is required and goes on the audit log. It applies to this revision only, and local-admin approval still follows. */
function ValidationReviewForm({ rule, busy, onSubmit }: { rule: string; busy: boolean; onSubmit: (note: string) => void }) {
  const [note, setNote] = useState("");
  const inputId = useId();
  const enough = note.trim().length >= 10;
  return <div className="validation-review-form">
    <label htmlFor={inputId}>{rule === "EX-010" ? "Why is this amount acceptable?" : "How do you know the tax treatment is right?"}</label>
    <textarea id={inputId} rows={2} value={note} disabled={busy} onChange={e => setNote(e.target.value)} />
    <button type="button" className="btn small" disabled={busy || !enough} onClick={() => onSubmit(note.trim())}>Record review</button>
    <small>Recorded with your name. A later correction reopens it, and a local admin must still approve.</small>
  </div>;
}

function ProcessingPanel({ trace, type, status, labelFor }: { trace?: ProcessingTrace; type?: string; status?: string; labelFor: (key: string) => string }) {
  const steps = processingSteps(trace);
  if (!steps.length) return null;
  return <details className="review-field-group processing-panel"><summary><span>Details</span><small>How this document was read</small></summary>
    <ul>
      <li>Detected type: {type ?? "not recorded"}{status && status !== "classified" ? " (needs review)" : ""}</li>
      {steps.map(step => <li key={step}>{step}</li>)}
      {trace?.qwen?.fields?.map(item => <li key={item.field}>{labelFor(item.field)}: {item.outcome ? aiAssistOutcomeLabel(item.outcome) : "no outcome recorded"}{sourceCheckReason(item.source_check) ? ` (${sourceCheckReason(item.source_check)})` : ""}</li>)}
    </ul>
  </details>;
}

/** A suggestion to confirm, never evidence. Saving is the reviewer's explicit decision and is audited on the server. */
function CurrencyReviewPanel({ review, readonly, saving, onConfirm }: { review: CurrencyReview; readonly: boolean; saving: boolean; onConfirm: (code: string) => void }) {
  const confirm = (code: string) => !readonly && <button type="button" className="btn small" disabled={saving} aria-label={`Confirm ${code} as this document's currency`} onClick={() => onConfirm(code)}>Confirm {code}</button>;
  if (!review.needed) {
    if (!review.decision) return null;
    const { decision } = review;
    return <div className="shoebox-field-candidates" aria-label="Currency decision">
      <small><strong>Confirmed as {decision.value}</strong>{decision.by ? ` by ${decision.by}` : ""}{decision.at ? ` on ${decision.at.slice(0, 10)}` : ""}. This is a person&apos;s decision, not a value read from the document.</small>
      {!!decision.selectedBasis?.length && <ul>{decision.selectedBasis.map((clue, index) => <li key={index}>{clue.text}</li>)}</ul>}
    </div>;
  }
  return <div className="shoebox-field-candidates" aria-label="Currency review">
    {review.printedSymbol && <p><small>The document prints only &quot;{review.printedSymbol.symbol}&quot;{review.printedSymbol.text ? ` (${review.printedSymbol.text})` : ""}, which does not name a currency.</small></p>}
    {review.proposals.map(proposal => <div key={proposal.currency} data-currency-proposal={proposal.currency}>
      <p><strong>{proposal.rank === 1 ? "Proposed" : "Also possible"}: {proposal.currency}</strong> <small>Not verified. {CURRENCY_SUPPORT[proposal.support]}.</small></p>
      <ul>{proposal.clues.map((clue, index) => <li key={index}>{clue.name}: &quot;{clue.text}&quot; ({clue.why}{clue.page ? `, page ${clue.page}` : ""})</li>)}</ul>
      {confirm(proposal.currency)}
    </div>)}
    {review.proposals.length === 0 && <p><small>Nothing on the document or in your contact records points to one currency.</small></p>}
    {review.disagreement && <p role="status"><small>These clues point to different currencies. Check the document before choosing.</small></p>}
    {review.conflicts.map((item, index) => <p key={index}><small>{item.currency} is not proposed: {item.name} (&quot;{item.text}&quot;) points to it, but the document prints {review.printedSymbol?.symbol}.</small></p>)}
    {review.alternatives.length > 0 && !readonly && <p><small>If the document or supplier shows another dollar currency: </small>{review.alternatives.map(code => <span key={code}>{confirm(code)} </span>)}</p>}
    <p><small>{review.statement}</small></p>
  </div>;
}

/** Another document may have added this contact since this result was stored: then only revalidation is needed. */
const addedOrExisting = (request: Promise<unknown>) => request.catch(e => { if (!(e instanceof ApiError && e.status === 409)) throw e; });

const STATE_ICON = { verified: CheckCircle2, check: AlertTriangle, suggestion: Sparkles, missing: CircleDashed } as const;
const DATE_FIELDS = new Set(["date", "due", "due_date", "received_date"]);
const MONEY_FIELDS = new Set(["total", "subtotal", "tax", "discount", "amount_due", "amount_paid"]);

/** Below this width the original opens in a dialog, so the first field is on the first screen. */
function usePhone() {
  return useSyncExternalStore(
    (onChange) => { const query = window.matchMedia("(max-width: 760px)"); query.addEventListener("change", onChange); return () => query.removeEventListener("change", onChange); },
    () => window.matchMedia("(max-width: 760px)").matches,
    () => false,
  );
}

/** Focus target after the last field: the main button of the action bar. */
const SUBMIT_TARGET = "__submit__";

/** What the review page's keyboard handler can do inside one field (task B4b). */
interface FieldKeyActions { value: string; dirty: boolean; suggestion: string | null; save: (value: string) => Promise<boolean> }

function SuggestedFixes({ documentId, fieldForCheck, disabled, onApply }: {
  documentId: string;
  fieldForCheck: (field: string) => string | undefined;
  disabled: boolean;
  onApply: (field: string, value: string) => void;
}) {
  const { data: fixes, error, loading, refresh } = useResource(() => getSuggestedFixes(documentId), documentId);
  if (loading) return <p className="panel-body" role="status">Loading suggested fixes…</p>;
  if (error) return <div className="panel-body">
    <p className="notice danger" role="alert">{error}</p>
    <button type="button" className="btn small" disabled={disabled} onClick={() => void refresh()}>Retry suggested fixes</button>
  </div>;
  if (!fixes?.length) return null;
  return (
    <div className="panel-body">
      <h3>Suggested fixes</h3>
      <ul>
        {fixes.map(({ field, label, reason, suggestedValue, explanation }, index) => {
          const key = fieldForCheck(field);
          return <li key={`${field}:${index}`}>
            <strong>{label}</strong>
            <p>{reason}</p>
            <p>{explanation}</p>
            {suggestedValue !== null && <button type="button" className="btn small" disabled={disabled || !key}
              onClick={() => { if (key) onApply(key, suggestedValue); }}>Apply suggestion: {suggestedValue}</button>}
          </li>;
        })}
      </ul>
    </div>
  );
}

function FormField({ field, fieldKey, onSave, onFocus, readonly, selected, onDirtyChange, currencyReview, signal, inputRef, onInputKey, onPendingChange, savedDraft, locked, appliedSuggestion, onSuggestionFilled, headingAction, belowInput, userId, format, currency, onViewSource, quietFocus }: {
  /** The reader, so their own corrections say "Changed by you". */
  userId?: string;
  /** How the value reads while it is not being edited. */
  format?: "money" | "date";
  currency?: string;
  /** True while the page itself puts the focus here on opening: nothing is selected then. */
  quietFocus?: RefObject<boolean>;
  /** On a phone the original is in a dialog: View source opens it. */
  onViewSource?: () => void;
  field: ExtractedField; fieldKey?: string; onSave: (value: string) => Promise<void>; onFocus?: () => void; readonly: boolean; selected?: boolean;
  onDirtyChange?: (label: string, dirty: boolean) => void; currencyReview?: CurrencyReview | null;
  /** Review signal in plain words; header fields only. */
  signal?: ReviewSignal; inputRef?: (element: HTMLInputElement | null) => void;
  onInputKey?: (event: KeyboardEvent<HTMLInputElement>, actions: FieldKeyActions) => void;
  /** Reports the unsaved value (null when saved) so Ctrl+Enter can save it. */
  onPendingChange?: (value: string | null) => void;
  /** The page's note that it saved this field's draft itself (Ctrl+Enter), passed once the saved values were read back. */
  savedDraft?: SavedDraft;
  /** True while the page saves and submits: no edit may start after its snapshot of the drafts. */
  locked?: boolean;
  appliedSuggestion?: string;
  onSuggestionFilled?: () => void;
  /** Beside the label, e.g. "Ask AI to re-read". */
  headingAction?: ReactNode;
  /** Under the input, e.g. that field's second reading with Accept and Reject. */
  belowInput?: ReactNode;
}) {
  const inputId = useId();
  const [value, setValue] = useState(field.value ?? "");
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState(false);
  const candidates = alternativeCandidates(field);
  const readings = !field.correctedBy && field.value == null && (fieldKey === "date" || fieldKey === "due")
    ? candidates.source.flatMap(item => dateReadings(item.value ?? item.raw_text)).slice(0, 2) : [];
  const currencies = !field.correctedBy && !currencyReview ? dollarCurrencyChoices(fieldKey ?? "", field) : [];
  const currencyOptions = Object.keys(CURRENCY_SUPPORT);
  useEffect(() => { if (!dirty) setValue(field.value ?? ""); }, [field.value, dirty]);
  useEffect(() => {
    onDirtyChange?.(field.label, dirty);
    return () => onDirtyChange?.(field.label, false);
  }, [dirty, field.label, onDirtyChange]);
  useEffect(() => { onPendingChange?.(dirty ? value : null); }, [dirty, value, onPendingChange]);
  // A draft is settled once the stored value equals it, or the page's save note carries exactly this draft (the backend
  // may normalise it). Each note is used once (settleDraft), so a later edit repeating an old saved value stays unsaved.
  const usedNote = useRef<number | undefined>(undefined);
  useEffect(() => {
    const result = settleDraft(value, field.value, savedDraft, usedNote.current);
    usedNote.current = result.usedId;
    if (dirty && result.settled) setDirty(false);
  }, [dirty, value, field.value, savedDraft]);
  /** Fills the input only. Nothing is stored until the reviewer presses Save. */
  const fillFromCandidate = useCallback((candidate: string) => {
    if (locked || readonly || saving) return;
    setValue(candidate); setDirty(true); setConflict(false); setError("");
  }, [locked, readonly, saving]);
  useEffect(() => {
    if (appliedSuggestion === undefined || locked || readonly || saving) return;
    fillFromCandidate(appliedSuggestion);
    onSuggestionFilled?.();
  }, [appliedSuggestion, fillFromCandidate, locked, onSuggestionFilled, readonly, saving]);
  const save = async (next: string) => {
    setSaving(true); setError("");
    try { await onSave(next); setDirty(false); return true; }
    catch (e) { setError((e as Error).message); setConflict(e instanceof ApiError && e.status === 409); return false; }
    finally { setSaving(false); }
  };
  // Enter accepts a printed or suggested value, except an unclear day/month order, which the reviewer must choose, and
  // never over a person's correction or a filled value (enterAction). The hint shows only when Enter would use it.
  const candidate = readonly || readings.length ? null : suggestedValue(candidates, field.value);
  const enterPlan = enterAction({ dirty: false, value: field.value ?? "", suggestion: candidate, signal, corrected: !!field.correctedBy });
  const suggestion = enterPlan !== "move" && enterPlan.save === candidate ? candidate : null;
  // Once a person corrected the field, the reading's notes ("the source does not support a usable value") describe the
  // value before the correction. They move into Details as history instead of contradicting "Corrected by" (25 Nov).
  const corrector = correctionBy({ by: field.correctedBy, byName: field.correctedByName, at: field.correctedAt });
  const notes = field.warnings ?? [];
  const history = field.correctedBy ? notes : [];
  const current = field.correctedBy ? [] : notes;
  // Money and dates read as on the rest of the app until the input is focused or edited; the stored text is what is
  // edited, compared and sent.
  const [focused, setFocused] = useState(false);
  // Reached by the keyboard, the whole text is selected, so typing replaces it. Selected again after the shown text gave
  // way to the stored one, which drops a selection. A click keeps the cursor where it was made, and coming back to the
  // window is not a new visit: what was being typed stays as it was.
  const input = useRef<HTMLInputElement | null>(null);
  const clicked = useRef(false);
  const away = useRef(false);
  const [visits, setVisits] = useState(0);
  useLayoutEffect(() => { if (visits) input.current?.select(); }, [visits]);
  const shown = focused || dirty || !format ? value
    : format === "date" ? (/^\d{4}-\d{2}-\d{2}$/.test(value) ? formatDate(value) : value)
    : /^-?\d+(\.\d{1,2})?$/.test(value) ? formatMoney(value, currency ? { currency } : {}) : value;
  // A row that needs a person is open. Any other opens on focus or click and stays open, so nothing moves under the pointer.
  const [opened, setOpened] = useState(false);
  const open = opened || signal === "check" || signal === "suggestion" || !!suggestion || current.length > 0 || dirty || !!error
    || !!currencyReview?.needed || readings.length > 0 || currencies.length > 0 || appliedSuggestion !== undefined;
  const mine = !!field.correctedBy && field.correctedBy === userId;
  const stateText = currencyReview?.decision && field.correctedBy ? "Confirmed by a person, not read from the document"
    : field.correctedBy ? (mine ? "Changed by you" : `Corrected by ${corrector}`)
    : signal ? (signal === "verified" ? "Read" : SIGNAL_TEXT[signal]) : fieldStateText(field);
  const StateIcon = field.correctedBy ? Pencil : signal ? STATE_ICON[signal] : null;
  return <div className={`shoebox-field${selected ? " is-located" : ""}${open ? " is-open" : ""}${signal ? ` review-signal-${signal}` : ""}`}
    onFocusCapture={() => { setOpened(true); onFocus?.(); }} onClick={() => setOpened(true)} data-field={fieldKey}>
    <div className="shoebox-field-heading"><label className="shoebox-label" htmlFor={inputId}>{field.label}</label>
      {onFocus && <span className="shoebox-field-actions">
        {onFocus && <button type="button" className="text-link" aria-label={`View source for ${field.label}`} aria-pressed={!!selected} onClick={() => { onFocus(); onViewSource?.(); }}>View source</button>}</span>}
    </div>
    <div className={`shoebox-field-state${field.correctedBy ? " is-changed" : signal ? ` review-signal is-${signal}` : ""}`}>
      {StateIcon && <StateIcon size={14} aria-hidden="true" />}{stateText}</div>
    <input id={inputId} ref={element => { input.current = element; inputRef?.(element); }} className={format === "money" ? "is-money" : undefined} list={fieldKey === "currency" ? `${inputId}-currency-options` : undefined} aria-label={field.label} value={shown} disabled={readonly || saving || locked}
      aria-describedby={suggestion && onInputKey ? `${inputId}-enter` : undefined}
      onKeyDown={onInputKey ? event => onInputKey(event, { value, dirty, suggestion, save }) : undefined}
      onMouseDown={() => { clicked.current = true; }}
      onFocus={() => { if (!clicked.current && !away.current && !quietFocus?.current) setVisits(count => count + 1); away.current = false; setFocused(true); onFocus?.(); }}
      onBlur={event => { clicked.current = false; away.current = document.activeElement === event.currentTarget; if (!away.current) setFocused(false); }}
      onChange={e => { setValue(e.target.value); setDirty(true); setConflict(false); setError(""); }} />
    {suggestion && onInputKey && <small className="review-enter-hint" id={`${inputId}-enter`}>Press Enter to use {suggestion}</small>}
    {belowInput}
    {fieldKey === "currency" && <datalist id={`${inputId}-currency-options`}>{currencyOptions.map(code => <option key={code} value={code} />)}</datalist>}
    {open && <>
    {headingAction}
    <details className="shoebox-field-metadata"><summary>Details</summary>
      <dl><dt>Raw source value</dt><dd>{field.rawValue ?? "Not provided"}</dd>
        <dt>Extracted value</dt><dd>{readable(field.original) || "Not provided"}</dd>
        <dt>Saved current value</dt><dd>{readable(field.value) || "Not provided"}</dd>
        <dt>Method</dt><dd>{field.method ?? "Not provided"}</dd>
        {field.ocrEngineScore && <><dt>OCR engine score</dt><dd>{field.ocrEngineScore.min === field.ocrEngineScore.max ? formatNumber(field.ocrEngineScore.min, { fractionDigits: 3 }) : `${formatNumber(field.ocrEngineScore.min, { fractionDigits: 3 })} to ${formatNumber(field.ocrEngineScore.max, { fractionDigits: 3 })}`} (text recognition only, not field correctness)</dd></>}
        {field.correctedBy && <><dt>Corrected by</dt><dd>{field.correctedByName ?? field.correctedBy}</dd><dt>Corrected at</dt><dd>{formatDateTime(field.correctedAt, "Not provided")}</dd></>}
        {history.length > 0 && <><dt>Before the correction</dt><dd><ul className="review-field-history">{history.map((warning, index) => <li key={warning.code + index}>{warning.message}</li>)}</ul></dd></>}
      </dl>
    </details>
    {!field.correctedBy && candidates.source.length > 0 && <div className="shoebox-field-candidates"><small>Printed in source, not selected:</small>
      <ul>{candidates.source.map((item, index) => <li key={index}>{candidateText(item)}
        {!readonly && item.value != null && readings.length === 0 && <button type="button" className="text-link" disabled={locked} onClick={() => fillFromCandidate(item.value!)}>Use this value</button>}</li>)}</ul></div>}
    {!field.correctedBy && candidates.model.length > 0 && <div className="shoebox-field-candidates is-suggestion"><small>Model suggestion, not verified as an accounting fact. Not applied:</small>
      <ul>{candidates.model.map((item, index) => <li key={index}>{candidateText(item)}
        {!readonly && item.value != null && <button type="button" className="text-link" disabled={locked} onClick={() => fillFromCandidate(item.value!)}>Use this value</button>}</li>)}</ul>
      {field.value != null && <small>Parser value: {field.value}. The parser value is kept unless you change it.</small>}</div>}
    {!readonly && readings.length > 0 && <div className="shoebox-field-candidates"><small>Day and month order is not clear. Check the document, then choose:</small>
      <ul>{readings.map(item => <li key={item.value}>{item.label}: {item.value} <button type="button" className="text-link" disabled={locked} onClick={() => fillFromCandidate(item.value)}>Use this reading</button></li>)}</ul></div>}
    {currencyReview && <CurrencyReviewPanel review={currencyReview} readonly={readonly} saving={saving || !!locked} onConfirm={code => void save(code)} />}
    {!readonly && currencies.length > 0 && <div className="shoebox-field-candidates"><small>&quot;$&quot; does not name a currency. If the document or supplier shows which one, choose:</small>
      <ul>{currencies.map(code => <li key={code}><button type="button" className="text-link" disabled={locked} onClick={() => fillFromCandidate(code)}>{code}</button></li>)}</ul></div>}
    {field.confirmationRequired && field.evidenceStatus !== "source_backed" && current.length === 0 && <small>Accountant confirmation required</small>}
    {current.map((warning, index) => <p role="status" key={warning.code + index}>Please check: {warning.message}</p>)}
    {!readonly && <button type="button" className="btn small" aria-label={"Save " + field.label} disabled={!dirty || saving || conflict || locked} onClick={() => void save(value)}>{saving ? "Saving..." : "Save field"}</button>}
    </>}
    {error && <p role="alert">{error}{conflict ? " Latest data refreshed; your draft is retained. Edit again after reviewing the saved value." : ""}</p>}
  </div>;
}

/**
 * One review page per document: moving to the next document (Alt+Right, or after a submit) starts from a clean page,
 * so the previous document's values are never on screen, or editable, under the next document's id.
 */
export function DocumentReview({ user, documentId }: { user: User; documentId: string }) {
  return <DocumentReviewPage key={documentId} user={user} documentId={documentId} />;
}

function DocumentReviewPage({
  user,
  documentId,
}: {
  user: User;
  documentId: string;
}) {
  const base = user.role === "LOCAL_ADMIN" ? "/company" : "/workspace";
  const { data, error, loading, refresh } = useResource(
    async () => {
      const [doc, extraction] = await Promise.all([
        getDocument(user, documentId),
        getExtraction(user, documentId),
      ]);
      const validationReport = ["UPLOADED","QUEUED","PROCESSING","FAILED"].includes(doc.status) ? null : await getValidationReport(user, documentId);
      const optional = async <T,>(request: Promise<T>, fallback: T) => {
        try {
          return await Promise.race([
            request,
            new Promise<T>((resolve) => window.setTimeout(() => resolve(fallback), 4000)),
          ]);
        } catch {
          return fallback;
        }
      };
      // This document's rows only. The tenant-wide lists took about a second each and the audit
      // list stops at the newest 500 entries, which dropped an older document's history.
      const recordsRequest = getStandardisedRecords(user);
      const [exceptions, records, audit, comments, workflow, reviews] = await Promise.all([
        optional(getExceptions(user, documentId).then((items) => items.filter((e) => e.documentId === documentId)), []),
        optional(recordsRequest, []),
        optional(recordsRequest.catch(() => []).then((items) =>
          getAuditLogs(user, [documentId, doc.name, items.find((r) => r.documentId === documentId)?.id ?? ""])), []),
        optional(getDocumentComments(documentId), []),
        optional(getDocumentKindWorkflow(documentId), { kind: "", fields: {}, overdue: false, duplicates: [], relatedNotes: [] }),
        optional(getDocumentReviews(documentId), null),
      ]);
      return { doc, extraction, validation: validationReport?.results ?? [], validationReport, exceptions, records, audit, comments, workflow, reviews };
    },
    `${user.id}:${documentId}`,
  );
  const [panel, setPanel] = useState<"review" | "validation" | "record" | "activity">("review");
  const [checksRefresh, setChecksRefresh] = useState(0);
  // "Only fields to check" (task B4b): on by default, hides fields read from the document.
  const [onlyToCheck, setOnlyToCheck] = useState(true);
  const [unsaved, setUnsaved] = useState<string[]>([]);
  const [assistSource, setAssistSource] = useState<{ label: string; evidence: SourceEvidence[] } | undefined>();
  // `unsavedNow` mirrors `unsaved` as it changes, so save-and-submit can re-check it after its awaits (the state it closed over is stale).
  const unsavedNow = useRef<string[]>([]);
  const markDirty = useCallback((label: string, isDirty: boolean) => setUnsaved(current => {
    const next = isDirty ? (current.includes(label) ? current : [...current, label]) : current.filter(item => item !== label);
    unsavedNow.current = next;
    return next;
  }), []);
  const [note, setNote] = useState("");
  const [failure, setFailure] = useState("");
  const [toast, setToast] = useState("");
  // Bumped when a suggested account is applied: the supplier default changed, so the proposed journal is read again.
  const [accountVersion, setAccountVersion] = useState(0);
  const [busy, setBusy] = useState(false);
  const phone = usePhone();
  const [sourceOpen, setSourceOpen] = useState(false);
  const sourceTrigger = useRef<HTMLElement | null>(null);
  // The field focused on opening must not scroll a phone past the header.
  const quietFocus = useRef(false);
  // Fraud Shield (F2): advisory flags for this document. Off (403) when AI_ASSIST is off, and then nothing below shows.
  // Audit 2026-11-29: a set-aside document answered 404 "Document not found" here (twice) and showed "Shield unavailable".
  const shield = useFraudShield(documentId, data?.doc.contentRevision, !!data && !data.doc.excludedAt);
  const [shieldOpen, setShieldOpen] = useState(false);
  const [anywayOpen, setAnywayOpen] = useState(false);
  const [comment, setComment] = useState("");
  const [highlightedField, setHighlightedField] = useState<string | undefined>();
  const [selectedLine, setSelectedLine] = useState<{ index: number; key: string; label: string }>();
  const [lineItemsOpen, setLineItemsOpen] = useState<boolean>();
  // "Change type" after a confident reading (the AI type can be wrong while it says "classified"), or "Choose type"
  // while it is not certain: a popover beside the button, not the notice at the top of the page (25 Nov redesign).
  const [typeMenu, setTypeMenu] = useState(TYPE_POPOVER_CLOSED);
  const onTypeMenu = useCallback((event: TypePopoverEvent) => setTypeMenu(state => typePopover(state, event)), []);
  // Full review status, below the fields; the strip above the fields opens it.
  const [statusOpen, setStatusOpen] = useState(false);
  const [notFoundOpen, setNotFoundOpen] = useState(false);
  const statusDetailsId = useId();
  const statusDetailsRef = useRef<HTMLDetailsElement>(null);
  // "Set aside…" beside "Not addressed to this company" scrolls to and opens the page's existing SetAsideControl.
  const setAsideRef = useRef<HTMLSpanElement>(null);
  const notFoundRef = useRef<HTMLDetailsElement>(null);
  const validationHeadingRef = useRef<HTMLDivElement>(null);
  // Second reading, per field. Nothing shows when it is not switched on.
  const secondReading = useSecondReading({ user, documentId, contentRevision: data?.extraction?.contentRevision,
    labelFor: key => data?.extraction ? fieldLabel(sourceKind(data.extraction, data.doc.type), key, data.extraction.fields[key]?.label) : key,
    onSaved: refresh });

  async function run(op: () => Promise<unknown>, message: string, propagate = false) {
    setBusy(true);
    setFailure("");
    setToast(""); // An earlier success must not stay on screen beside a later failure.
    try {
      await op();
      await refresh();
      if (panel === "validation") setChecksRefresh((count) => count + 1);
      setToast(message); // Only after the saved value has been read back.
    } catch (e) {
      setFailure((e as Error).message);
      if (e instanceof ApiError && e.status === 409) await refresh();
      if (propagate) throw e;
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!data || !["UPLOADED","QUEUED","PROCESSING"].includes(data.doc.status)) return;
    const timer = window.setInterval(() => void refresh(), 2000);
    return () => window.clearInterval(timer);
  }, [data, refresh]);

  /* ---------- Keyboard review (task B4b) ---------- */
  const router = useRouter();
  const { confirm: confirmLeave, confirmBox: leaveBox } = useConfirm();
  const { queue, reload: reloadQueue, entry: laneEntry } = useReviewQueue(documentId);
  // Spot check (roadmap P1-lite guardrail): a ready document picked at random opens with every field shown, so a
  // value wrongly marked "read from the document" still gets a person's look.
  const spotCheck = !!laneEntry?.spotCheck;
  useEffect(() => { if (spotCheck) setOnlyToCheck(false); }, [spotCheck, documentId]);
  // Fields that needed a check when this document opened. They stay on screen after a correction, so the list does not jump.
  // `order` is the field order at opening: the keyboard keeps it, so corrected fields do not move.
  const [openingChecks, setOpeningChecks] = useState<{ doc: string; keys: Set<string>; order: string[] }>();
  const [focusRequest, setFocusRequest] = useState<string>();
  const [appliedSuggestion, setAppliedSuggestion] = useState<{ field: string; value: string }>();
  const clearAppliedSuggestion = useCallback(() => setAppliedSuggestion(undefined), []);
  // Save notes for the drafts save-and-submit sent, set after the saved values were read back (see FormField `savedDraft`).
  // Each note has a new id, so a field uses it once and an old note never clears a later edit.
  const [savedDrafts, setSavedDrafts] = useState<ReadonlyMap<string, SavedDraft>>(new Map());
  const noteId = useRef(0);
  const acknowledge = (sent: ReadonlyMap<string, string>) =>
    setSavedDrafts(new Map([...sent].map(([key, value]) => [key, { value, id: ++noteId.current }])));
  const inputs = useRef(new Map<string, HTMLInputElement>());
  const pendingValues = useRef(new Map<string, string>());
  const submitButton = useRef<HTMLButtonElement>(null);
  const keyHandler = useRef<(event: globalThis.KeyboardEvent) => void>(() => undefined);
  // useResource keeps the previous document on screen while the next one loads: act only on the one asked for.
  const current = data && String(data.doc.id) === documentId ? data : undefined;
  const openingDoc = openingChecks?.doc;
  useEffect(() => {
    if (!current || openingDoc === documentId) return;
    const failed = blockingFields(current.validation ?? []);
    const order = reviewOrder(current.extraction?.fields ?? {}, failed);
    setOpeningChecks({ doc: documentId, keys: new Set(order.filter(entry => isToCheck(entry.signal)).map(entry => entry.key)), order: order.map(entry => entry.key) });
    pendingValues.current.clear();
    const first = order.find(entry => isToCheck(entry.signal))?.key;
    if (first) { quietFocus.current = true; setFocusRequest(first); }
  }, [current, documentId, openingDoc]);
  // Move focus once the target exists and is enabled (a save disables the inputs while it runs).
  useEffect(() => {
    if (!focusRequest || busy) return;
    const element = focusRequest === SUBMIT_TARGET ? submitButton.current : inputs.current.get(focusRequest);
    if (element && !element.disabled) element.focus({ preventScroll: quietFocus.current && window.matchMedia("(max-width: 760px)").matches });
    quietFocus.current = false;
    setFocusRequest(undefined);
  }, [focusRequest, busy]);
  useEffect(() => {
    const listener = (event: globalThis.KeyboardEvent) => keyHandler.current(event);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);

  keyHandler.current = () => undefined;
  if (loading) return <LoadingState variant="review" />;
  if (error || !data) return <ErrorState message={error} retry={refresh} />;

  const extraction = data.extraction ?? { documentId, fields: {}, lineItems: [] };
  // The name the All documents list shows (built from the detected number), not the stored upload name, which for
  // older uploads still reads e.g. "..._NONUMBER.jpg". "Open original" still serves the real file.
  const displayName = documentDisplayName(data.doc, data.doc.name);
  const kind = sourceKind(extraction, data.doc.type);
  const sourceReadonly = ["COMPLETED","STANDARDISED"].includes(data.doc.status) || !extraction.contentRevision || kind === "UNKNOWN";
  // A set-aside document is out of the workflow until a local admin restores it: the backend refuses every edit,
  // submission and approval with 409 (admin-e2e-set-aside), so the page offers none of them.
  const setAside = !!data.doc.excludedAt;
  const canStandardise = !setAside && standardisationAvailable(data.doc.status, kind, data.validationReport);
  const workflow = data.workflow ?? { overdue: false, duplicates: [], relatedNotes: [] };
  const validation = data.validation ?? [];
  const summary = validationSummary(validation);
  // A blocking warning (not only a FAIL) on a field makes that field "Please check" (bug d, 24 Nov demo).
  const failedFields = blockingFields(validation);
  const allFieldCount = Object.keys(extraction.fields).length;
  // Review order and the "Only fields to check" filter (task B4b).
  const order = reviewOrder(extraction.fields, failedFields);
  const signalOf = new Map(order.map(entry => [entry.key, entry.signal]));
  const opened = openingChecks?.doc === documentId ? openingChecks : undefined;
  // Key fields (supplier, number, dates, terms, totals) stay on screen with the filter on (bug a, 24 Nov demo).
  const keepKeys = new Set([...(opened?.keys ?? []), ...keyFieldsPresent(extraction.fields)]);
  const visible = stableOrder(visibleEntries(order, onlyToCheck, keepKeys), opened?.order ?? []);
  const notFound = notFoundEntries(order, onlyToCheck, keepKeys);
  const visibleKeys = visible.map(entry => entry.key);
  const toCheckCount = order.filter(entry => isToCheck(entry.signal)).length;
  const fieldForCheck = (name: string) => Object.hasOwn(extraction.fields, name) || resolveLineItemField(name, extraction.lineItems)
    ? name : Object.keys(extraction.fields).find(key => failedCheckNames(key, [name]));
  const focusField = (key: string) => {
    setPanel("review");
    if (resolveLineItemField(key, extraction.lineItems)) setLineItemsOpen(true);
    else if (!visibleKeys.includes(key)) setOnlyToCheck(false);
    setFocusRequest(key);
  };
  /** Tab / Shift+Tab move between the fields on screen; Enter saves a change, accepts a suggestion, or confirms and moves on. */
  const fieldKeys = (key: string) => (event: KeyboardEvent<HTMLInputElement>, actions: FieldKeyActions) => {
    const shortcut = reviewShortcut(event, true);
    if (shortcut === "next-field" || shortcut === "previous-field") {
      const target = stepField(visibleKeys, key, shortcut === "next-field" ? 1 : -1);
      if (target) { event.preventDefault(); setFocusRequest(target); }
      else if (shortcut === "next-field" && submitButton.current && !submitButton.current.disabled) { event.preventDefault(); setFocusRequest(SUBMIT_TARGET); }
      return;
    }
    if (shortcut !== "accept") return;
    event.preventDefault();
    const next = stepField(visibleKeys, key, 1) ?? SUBMIT_TARGET;
    const action = enterAction({ dirty: actions.dirty, value: actions.value, suggestion: actions.suggestion,
      signal: signalOf.get(key), corrected: !!extraction.fields[key]?.correctedBy });
    if (action === "move") { setFocusRequest(next); return; }
    void actions.save(action.save).then(saved => { if (saved) setFocusRequest(next); });
  };
  const showAssistSource = (label: string, evidence: SourceEvidence[]) => { setSelectedLine(undefined); setAssistSource({ label, evidence }); };
  const renderField = ([key, field]: [string, ExtractedField]) => (
    <FormField
      key={key}
      fieldKey={key}
      field={{ ...field, label: fieldLabel(kind, key, field.label) }}
      userId={user.id}
      format={DATE_FIELDS.has(key) ? "date" : MONEY_FIELDS.has(key) ? "money" : undefined}
      currency={extraction.fields.currency?.value ?? undefined}
      onViewSource={() => { if (!phone) return; sourceTrigger.current = document.activeElement as HTMLElement | null; setSourceOpen(true); }}
      readonly={readonly}
      headingAction={<AskSecondReading reading={secondReading} storedKey={key} label={fieldLabel(kind, key, field.label)} readonly={readonly} disabled={busy} />}
      belowInput={<SecondReadingResult reading={secondReading} storedKey={key} label={fieldLabel(kind, key, field.label)} readonly={readonly} onShowSource={showAssistSource} />}
      currencyReview={key === "currency" ? extraction.currencyReview : undefined}
      selected={!selectedLine && highlightedField === key}
      onDirtyChange={markDirty}
      signal={signalOf.get(key)}
      quietFocus={quietFocus}
      savedDraft={savedDrafts.get(key)}
      appliedSuggestion={appliedSuggestion?.field === key ? appliedSuggestion.value : undefined}
      onSuggestionFilled={clearAppliedSuggestion}
      locked={busy}
      inputRef={element => { if (element) inputs.current.set(key, element); else inputs.current.delete(key); }}
      onInputKey={fieldKeys(key)}
      onPendingChange={value => { if (value == null) pendingValues.current.delete(key); else pendingValues.current.set(key, value); }}
      onFocus={() => { setAssistSource(undefined); setSelectedLine(undefined); setHighlightedField(key); }}
      onSave={(value) =>
        run(
          () => updateExtractedField(user, documentId, key, value, data.extraction.contentRevision!),
          "Correction saved with a new revision.", true,
        )
      }
    />
  );
  // A receivable's counterparty is the customer, even before the company has a customer list.
  const receivable = data.doc.category?.toUpperCase() === "ACCOUNTS_RECEIVABLE";
  const newSupplier = extraction.fields.supplier?.value ?? extraction.fields.merchant?.value ?? extraction.fields.issuer?.value;
  // Revalidating resets status to extracted/exception, which would silently undo a submission or approval.
  const canRevalidate = !setAside && !["IN_REVIEW", "VALIDATED"].includes(data.doc.status);
  const blockingFindings = summary.blocking;
  const viewIssues = () => {
    setPanel("validation");
    window.setTimeout(() => validationHeadingRef.current?.focus(), 0);
  };
  /** Opens the Checks tab at one check's row. */
  const openCheck = (rule: string, field?: string | null) => {
    setPanel("validation");
    window.setTimeout(() => {
      const row = document.querySelector<HTMLElement>(`[data-check="${CSS.escape(`${rule}:${field ?? ""}`)}"]`);
      if (row) { row.scrollIntoView({ block: "center" }); row.focus({ preventScroll: true }); }
      else validationHeadingRef.current?.focus();
    }, 0);
  };
  const records = data.records ?? [];
  const comments = data.comments ?? [];
  const audit = data.audit ?? [];
  const record = records.find((r) => r.documentId === documentId);
  const readonly = sourceReadonly || setAside || !canEditDocument(user, data.doc, !!record);
  const failed = data.doc.status === "FAILED";
  const pending = ["UPLOADED", "QUEUED", "PROCESSING"].includes(data.doc.status);
  const extracting = data.doc.status === "PROCESSING";
  // The type: a person's choice for this reading, else what reading found. Unknown, not detected or
  // disagreeing types block approval (EX-002), so the page says why and offers the choice.
  const decision = extraction.kindDecision ?? null;
  const detected = extraction.classification;
  const typeFinding = validation.some(item => ruleCode(item.rule) === "EX-002" && item.field === "document_type" && item.result === "FAIL");
  const needsType = !decision && (typeFinding || data.doc.kindDetected === false || String(data.doc.type).toUpperCase() === "AUTO"
    || (!!detected?.status && detected.status !== "classified") || kind === "UNKNOWN");
  const disagreement = !decision && detected?.status === "classified" && detected.value && data.doc.type
    && detected.value.toUpperCase() !== String(data.doc.type).toUpperCase()
    ? `Reading found the type ${documentKindLabel(detected.value)}, but the document is filed as ${documentKindLabel(data.doc.type)}. Choose the right type.` : null;
  const typeReason = readingReason(readingFacts(extraction.raw, data.doc.mimeType, extraction.classification, extraction.fields), { typeChosen: !!decision }) ?? disagreement;
  const typeRevision = data.doc.contentRevision ?? extraction.contentRevision;
  const canChooseType = !setAside && canEditDocument(user, data.doc, !!record) && ["EXTRACTED", "CORRECTED", "EXCEPTION"].includes(data.doc.status) && !!typeRevision;
  const chosenKind = decision?.value?.toUpperCase();
  const chooseType = (next: string) => run(() => chooseDocumentKind(user, documentId, next, typeRevision!),
    `Type saved as ${documentKindLabel(next)}. The checks ran again.`);
  // From the popover: close it once the new type is saved; on a failure it stays open beside the error.
  const chooseTypeInline = (next: string) => void run(() => chooseDocumentKind(user, documentId, next, typeRevision!),
    `Type saved as ${documentKindLabel(next)}. The checks ran again.`, true).then(() => onTypeMenu("saved"), () => undefined);

  /* ---------- Status strip (25 Nov redesign) ---------- */
  const counts = statusCounts(order);
  const stripParts = statusStrip(counts, data.validationReport ? summary : null, allFieldCount);
  const openStatusDetails = () => {
    setStatusOpen(true);
    window.setTimeout(() => statusDetailsRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }), 0);
  };
  /** Each part filters or jumps to what it counts. */
  const pickStatus = (part: StatusPartId | "details") => {
    if (part === "details") { openStatusDetails(); return; }
    if (part === "checks") { viewIssues(); return; }
    if (part === "to-check") {
      setOnlyToCheck(true);
      const first = order.find(entry => isToCheck(entry.signal))?.key;
      if (first) setFocusRequest(first);
      return;
    }
    const target = order.find(entry => entry.signal === (part === "read" ? "verified" : "missing"))?.key;
    if (part === "read") setOnlyToCheck(false);
    if (part === "not-found" && notFound.length) {
      setNotFoundOpen(true);
      window.setTimeout(() => notFoundRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }), 0);
    }
    if (target) setFocusRequest(target);
  };
  const renderedFields = new Set([...visibleKeys, ...notFound.map(entry => entry.key)]);
  const canSetAside = !data.doc.excludedAt && SET_ASIDE_STATUSES.has(data.doc.status) && canEditDocument(user, data.doc, !!record);
  const openSetAside = () => {
    setPanel("review");
    window.setTimeout(() => {
      const holder = setAsideRef.current;
      holder?.scrollIntoView({ block: "center", behavior: "smooth" });
      const button = holder?.querySelector<HTMLButtonElement>("button");
      if (button && /set aside/i.test(button.textContent ?? "") && !holder?.querySelector("input")) button.click();
      window.setTimeout(() => holder?.querySelector<HTMLInputElement>("input")?.focus(), 0);
    }, 0);
  };
  /** A field's correction, for the line above the original ("Invoice number: typed by Jonathan, 25 Nov."). */
  const fieldCorrection = (key: string) => { const item = extraction.fields[key]; return item?.correctedBy ? { by: item.correctedBy, byName: item.correctedByName, at: item.correctedAt } : null; };
  const lineCorrection = (index: number, key: string) => {
    const item = extraction.lineCorrections?.find(row => row.line_item_id === extraction.lineItems[index]?.id && row.field_key === key);
    return item ? { by: item.corrected_by, byName: item.corrected_by_name, at: item.corrected_at } : null;
  };
  const readingsElsewhere = secondReadingsElsewhere(secondReading.state, renderedFields);

  /* ---------- Next document and Ctrl+Enter (task B4b) ---------- */
  const queueIndex = queue.indexOf(documentId);
  // No other document opens while a save or submit runs: its continuation would act on a page the accountant left.
  const previousId = documentTarget(queue, documentId, -1, busy);
  const nextId = documentTarget(queue, documentId, 1, busy);
  const openDocument = async (id: string) => {
    if (busy) return;
    if (unsaved.length) {
      const leave = await confirmLeave({
        title: `Leave this document without saving ${unsaved.length} change${unsaved.length === 1 ? "" : "s"}?`,
        confirmLabel: "Leave without saving",
        cancelLabel: "Stay",
      });
      if (!leave) return;
    }
    router.push(`${base}/documents/${encodeURIComponent(id)}`);
  };
  const canSubmit = user.role === "ACCOUNTANT" && canRevalidate && !readonly;
  /**
   * Saves every unsaved field, runs the checks again, submits when nothing must be fixed, then opens the next document in
   * the lane. With `submit` false (the main button of a blocked form) it stops after the checks.
   */
  async function saveAndSubmit(submit = true) {
    if (busy || !current) return;
    if (readonly || !canRevalidate) { setFailure(data!.doc.status === "IN_REVIEW" ? "This document is already submitted for approval." : "This document cannot be changed here."); return; }
    const changes = [...pendingValues.current.entries()];
    if (unsaved.length > changes.length) { setFailure("Save the line item changes first, then try again."); return; }
    // The revision on screen: what the accountant reviewed. Only their own saves below move it on, so if anyone else
    // changed the document meanwhile, a save or the submit is refused (409) instead of submitting unseen content.
    const reviewed = extraction.contentRevision ?? data!.doc.contentRevision;
    if (!reviewed) { setFailure("Refresh the document to obtain its current revision."); return; }
    setBusy(true); setFailure(""); setToast(""); // busy locks the fields: nothing typed after this snapshot is lost.
    const sent = new Map<string, string>();
    const savedRevisions: number[] = [];
    try {
      for (const [key, value] of changes) {
        savedRevisions.push((await updateExtractedField(user, documentId, key, value, revisionToSubmit(reviewed, savedRevisions))).contentRevision);
        sent.set(key, value);
      }
      // Read the saved values back before the drafts are cleared, so the inputs never show the old values.
      if (sent.size) { await refresh(); acknowledge(sent); }
      // Always check the revision being submitted: an earlier PASS may belong to the revision before a field was confirmed.
      await revalidateDocument(user, documentId);
      const report = await getValidationReport(user, documentId);
      const results = report?.results ?? [];
      const blocking = validationSummary(results).blocking;
      if (user.role !== "ACCOUNTANT") {
        await refresh();
        setToast(sent.size ? "Changes saved and checked. An accountant submits documents for approval." : "Checked. An accountant submits documents for approval.");
        return;
      }
      if (!submit) {
        await refresh();
        const clear = report?.validationStatus === "PASS" && blocking === 0;
        setToast(`${sent.size ? "Changes saved and checked." : "Checked."} ${clear ? "Nothing blocks it now: check the values, then submit." : "Something still needs fixing."}`);
        const target = results.map(item => item.result === "FAIL" && item.field ? fieldForCheck(item.field) : undefined).find(Boolean);
        if (target) focusField(target);
        return;
      }
      if (report?.validationStatus !== "PASS" || blocking > 0) {
        await refresh();
        setFailure(`${blocking || "Some"} ${blocking === 1 ? "check needs" : "checks need"} fixing before this document can be submitted.${sent.size ? " Your changes are saved." : ""}`);
        const target = results.map(item => item.result === "FAIL" && item.field ? fieldForCheck(item.field) : undefined).find(Boolean);
        if (target) focusField(target);
        return;
      }
      // Every field is locked while this runs; still, never submit past a change that was not saved (a line item, say).
      // Compared by value: a field this submit saved still counts as unsaved if its draft now differs from what was sent.
      const headerLabels = new Map(Object.keys(extraction.fields).map(key => [key, fieldLabel(kind, key, extraction.fields[key]?.label)]));
      const left = unsavedOutside({ unsavedLabels: unsavedNow.current, headerLabels, pending: pendingValues.current, sent });
      if (left.length) {
        await refresh();
        setFailure(`Not submitted: ${left.join(", ")} ${left.length === 1 ? "has" : "have"} unsaved changes. Save, then press Ctrl+Enter again.`);
        return;
      }
      await submitDocumentReview(documentId, "submitted", note || DEFAULT_SUBMIT_NOTE, revisionToSubmit(reviewed, savedRevisions));
      const following = nextAfterSubmit(queue, await reloadQueue(), documentId);
      if (following) { router.push(`${base}/documents/${encodeURIComponent(following)}`); return; }
      await refresh();
      setToast("Submitted for approval. No other document waits in this list.");
    } catch (e) {
      setFailure((e as Error).message + (sent.size ? ` Saved before this: ${sent.size} field${sent.size === 1 ? "" : "s"}.` : ""));
      // Show what is stored now: the fields saved before the failure, or someone else's newer version after a 409.
      if (sent.size || (e instanceof ApiError && e.status === 409)) { await refresh(); acknowledge(sent); }
    } finally {
      setBusy(false);
    }
  }
  keyHandler.current = event => {
    if (!current || failed || pending || event.defaultPrevented) return;
    const shortcut = reviewShortcut(event);
    if (shortcut === "submit") { event.preventDefault(); void saveAndSubmit(); }
    if (shortcut === "next-document" || shortcut === "previous-document") {
      const target = shortcut === "next-document" ? nextId : previousId;
      if (target) { event.preventDefault(); void openDocument(target); }
    }
  };

  /* ---------- What the page says once (UI-08) ---------- */
  const revision = data.doc.contentRevision ?? 1;
  const editable = canRevalidate && !readonly;
  const adminDeciding = user.role === "LOCAL_ADMIN" && data.doc.status === "IN_REVIEW" && !setAside;
  // A blocked form's main button saves and checks; it never submits (Jonathan, UI-08 question 3).
  const blocked = summary.blocking > 0 || data.validationReport?.validationStatus !== "PASS";
  const canDecide = adminDeciding && canDecideReview(user, data.doc, data.reviews);
  const approveReasons = adminDeciding ? approvalBlockers({ canDecide, ownSubmission: data.reviews?.submissions[0]?.submittedBy === user.id,
    report: data.validationReport, blocking: summary.blocking }) : [];
  const blockerItems = editable || adminDeciding ? reviewNoticeChecks(validation, () => false) : [];
  // Each blocking check is listed by itself, so the reasons here are only the ones that are not a check.
  const blockerReasons = adminDeciding
    ? approvalBlockers({ canDecide, ownSubmission: data.reviews?.submissions[0]?.submittedBy === user.id, blocking: 0,
      report: data.validationReport && summary.blocking > 0 ? { ...data.validationReport, validationStatus: "PASS" } : data.validationReport })
    : !editable ? [] : !data.validationReport ? ["The checks have not run on this version."]
    : data.validationReport.validationStatus !== "PASS" && summary.blocking === 0 ? ["The checks did not pass on this version."] : [];
  const lockedLine = adminDeciding || (data.doc.status === "IN_REVIEW") ? "Submitted for independent Local Admin approval. Corrections require a new submission."
    : ["VALIDATED", "COMPLETED", "STANDARDISED"].includes(data.doc.status) ? "Approved. It can no longer be edited."
    : !extraction.contentRevision || kind === "UNKNOWN" ? "Choose the document type before this can be edited."
    : !editable ? "Only the accountant working on this document or a local admin can change it."
    : user.role === "LOCAL_ADMIN" ? "An Accountant must submit this document for approval. A different Local Admin can then approve it." : null;
  const approved = ["VALIDATED", "COMPLETED", "STANDARDISED"].includes(data.doc.status);

  // Who, what number and how much, from what was read; the list's name only when nothing was read.
  const party = receivable ? extraction.fields.customer?.value : newSupplier;
  const reference = extraction.fields.invoice?.value ?? extraction.fields.invoice_number?.value ?? documentReference(extraction.fields);
  const heading = [party, reference && `${documentKindLabel(kind)} ${reference}`].filter(Boolean).join(" · ") || displayName;
  const total = extraction.fields.total?.value;
  const currency = extraction.fields.currency?.value ?? undefined;
  const documentDate = extraction.fields.date?.value;
  const meta = [total && formatMoney(total, currency ? { currency } : {}), documentDate && formatDate(documentDate)].filter(Boolean).join(" · ");

  const openSource = () => {
    if (!phone) return;
    sourceTrigger.current = document.activeElement as HTMLElement | null;
    setSourceOpen(true);
  };
  const closeSource = () => {
    setSourceOpen(false);
    window.setTimeout(() => sourceTrigger.current?.focus({ preventScroll: true }), 0);
  };
  const source = <ReviewSource documentId={documentId} name={displayName} mimeType={data.doc.mimeType} extraction={extraction}
    onSelectField={(key) => { setSourceOpen(false); focusField(key); }}
    fields={visibleKeys.map(key => ({ key, label: fieldLabel(kind, key, extraction.fields[key]?.label), evidence: extraction.fields[key]?.evidence ?? [] }))}
    selected={assistSource ? assistSource : selectedLine ? { label: selectedLine.label, evidence: extraction.lineItems[selectedLine.index]?.evidence?.[selectedLine.key] ?? [], correction: lineCorrection(selectedLine.index, selectedLine.key) }
      : highlightedField ? { key: highlightedField, label: fieldLabel(kind, highlightedField, extraction.fields[highlightedField]?.label), evidence: extraction.fields[highlightedField]?.evidence ?? [], correction: fieldCorrection(highlightedField) } : undefined} />;

  const setAsideBanner = data.doc.excludedAt && <SetAsideBanner excludedAt={data.doc.excludedAt} reason={data.doc.excludedReason} documentId={documentId}
    canRestore={user.role === "LOCAL_ADMIN"} onRestored={() => void refresh().then(() => setToast("Restored to the lists."))} />;

  const tabs = [["review", "Review"], ["validation", "Checks"], ["record", "Saved record"], ["activity", "Activity"]] as const;
  const tabKeys = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (!step || event.altKey) return;
    event.preventDefault();
    const next = tabs[(tabs.findIndex(([id]) => id === panel) + step + tabs.length) % tabs.length][0];
    setPanel(next);
    document.getElementById(`review-tab-${next}`)?.focus();
  };

  // The admin's decision. `before` runs first and, if it fails, the decision is not made (the approve-anyway reason must be recorded).
  const decide = (decision: "approved" | "returned" | "rejected", text: string, done: string, before?: () => Promise<void>) =>
    run(async () => {
      await before?.();
      await decideDocumentReview(documentId, decision, note || text, revision);
      if (decision === "approved") await standardiseDocument(user, documentId).catch((e: Error) => { throw new Error(`Approved, but not saved to records: ${e.message} Use Save to records on the Checks tab.`); });
    }, done);

  return (
    <div className="review-screen">
      <header className="review-header" data-slot="page-header">
        <div className="review-header-main">
          <h1 title={displayName}>{heading}</h1>
          <div className="review-header-meta">{meta && <b>{meta}</b>}<StatusBadge status={data.doc.status} />
            <ShieldChip shield={shield} onOpen={() => setShieldOpen(true)} /></div>
        </div>
        {queue.length > 1 && <span className="review-queue-nav" role="group" aria-label="Documents in this list">
          <button type="button" className="btn small" disabled={!previousId} aria-keyshortcuts="Alt+ArrowLeft" title="Previous document (Alt+Left)" onClick={() => previousId && void openDocument(previousId)}>Previous</button>
          <span className="review-queue-position">{queueIndex >= 0 ? `${queueIndex + 1} of ${queue.length}` : `${queue.length} to review`}</span>
          <button type="button" className="btn small" disabled={!nextId} aria-keyshortcuts="Alt+ArrowRight" title="Next document (Alt+Right)" onClick={() => nextId && void openDocument(nextId)}>Next</button>
        </span>}
      </header>

      {shieldOpen && <ShieldPanel shield={shield} prefix={base.slice(1)} onClose={() => setShieldOpen(false)} onRetry={shield.refresh} />}

      {failed || pending ? (
        <>
        {failure && <ErrorState message={failure} dismissible onClose={() => setFailure("")} />}
        {setAsideBanner}
        <section className={`document-processing-card ${failed ? "is-failed" : "is-pending"}`}>
          <div className="document-processing-head">
            <div><h2>{failed ? "This document could not be read" : extracting ? "Reading your document" : "Waiting to be read"}</h2><p>{failed ? "Check the file is a clear invoice, bill or receipt, then try again." : extracting ? "The details are being read and prepared for your review." : "Your document is saved. Reading starts shortly."}</p></div><StatusBadge status={data.doc.status} />
          </div>
          <div className="document-processing-steps"><div className="is-complete"><CheckCircle2 size={18} /><span>Uploaded</span></div><div className={extracting ? "is-current" : ""}><RefreshCw size={18} /><span>{failed ? "Could not read" : extracting ? "Reading details" : "Waiting to be read"}</span></div><div><FileCheck2 size={18} /><span>Ready for review</span></div></div>
          <div className="document-processing-footer"><span>{failed ? "Try again, or upload a clearer copy." : "You can leave this page and come back later."}</span><button className="btn primary" disabled={busy || pending} onClick={() => run(() => retryDocumentProcessing(user, documentId), "The document will be read again.")}><RefreshCw size={16} /> {failed ? "Read again" : extracting ? "Reading…" : "Waiting to be read"}</button></div>
        </section>
        </>
      ) : (
        <>
          <div className="review-toolbar" role="tablist" aria-label="Document views" onKeyDown={tabKeys}>
            {tabs.map(([id, label]) => <button key={id} type="button" role="tab" id={`review-tab-${id}`} aria-selected={panel === id}
              aria-controls="review-tabpanel" tabIndex={panel === id ? 0 : -1} className={panel === id ? "active" : ""} onClick={() => setPanel(id)}>
              {label}{id === "validation" && summary.failed > 0 ? ` · ${summary.failed} failed` : ""}</button>)}
          </div>

          {panel === "review" && (
            <div className="review-split" id="review-tabpanel" role="tabpanel" aria-labelledby="review-tab-review">
              {!phone && <div className="review-doc">{source}</div>}
              <div className="review-pane">
                <div className="review-pane-scroll">
                  {setAsideBanner}
                  {(needsType || !!disagreement) && <DocumentTypeNotice reason={typeReason} decision={decision} needsType={needsType} canChoose={canChooseType}
                    current={chosenKind} busy={busy} onChoose={chooseType} />}
                  {hasFraudWarnings(shield) && <div className="review-fraud-line" role="status"><AlertTriangle size={16} aria-hidden="true" />
                    {shield.flags.length} fraud {shield.flags.length === 1 ? "warning" : "warnings"} on this document.
                    <button type="button" className="text-link" onClick={() => setShieldOpen(true)}>View flags</button></div>}
                  {/* SEC-06: a bill whose bank account changed is held by the server until someone has phoned the supplier. */}
                  {!receivable && !setAside && (user.role === "LOCAL_ADMIN" || user.role === "ACCOUNTANT") &&
                    <PayeeHold documentId={documentId} revision={revision} version={failure ? 1 : 0} onStale={refresh} />}
                  <div className="review-pane-head">
                    <div className="review-form-title-row"><span>{kind === "UNKNOWN" ? "Unknown / Needs Review" : documentKindLabel(kind) + " fields"}</span><small>{allFieldCount} fields · revision {extraction.contentRevision ?? "—"}
                      {canChooseType && <> · <TypePicker canChoose={canChooseType} needsType={needsType} state={typeMenu} onEvent={onTypeMenu} current={chosenKind} busy={busy} onChoose={chooseTypeInline}
                        about={decision ? <p>{formatChosenBy(decision)}</p> : typeReason ? <p>{typeReason}</p> : null} /></>}</small></div>
                    {phone && <button type="button" className="btn small" onClick={openSource}>View original document</button>}
                    <ReviewStatusStrip parts={stripParts} detailsId={statusDetailsId} onPick={pickStatus} />
                    {allFieldCount > 0 && <div className="review-filter-bar" role="toolbar" aria-label="Field filters">
                      <label className="review-only-toggle"><input type="checkbox" role="switch" checked={onlyToCheck} onChange={event => setOnlyToCheck(event.target.checked)} />
                        Only fields to check <b>{toCheckCount}</b></label>
                      <small className="review-key-hint">Tab next field · Enter accept · Ctrl+Enter save and submit · Alt+→ next document</small>
                    </div>}
                  </div>
                  {spotCheck && <div className="review-spot-check" role="status">
                    <strong>Spot check: compare every field</strong>
                    <span>This ready document was picked at random (about 1 in 20) for a full check, so every field is shown, not only the flagged ones.</span>
                  </div>}
                  {!spotCheck && blockerItems.length === 0 && laneEntry?.risk && laneEntry.risk.level !== "low" && laneEntry.risk.why.length > 0 &&
                    <p className={`review-risk-note is-${laneEntry.risk.level}`} role="status">
                      <strong>{laneEntry.risk.level === "high" ? "Look closely" : "Check"}:</strong> {laneEntry.risk.why.join(" ")}</p>}
                  {kind === "UNKNOWN" && (Object.keys(extraction.fields).length > 0 || extraction.lineItems.length > 0) &&
                    <p role="status">Provisional source reads are shown below. Document type and field roles remain unresolved; these candidates are not approved accounting values.</p>}
                  {(workflow.overdue || workflow.duplicates.length > 0 || workflow.relatedNotes.length > 0) && (
                    <div className="review-related">
                      {workflow.overdue && <Badge>Overdue</Badge>}
                      {/* The same number on another document is a fact, not a duplicate finding: the duplicate check (EX-007)
                          compares supplier and number, and says "Possible duplicate of …" itself. */}
                      {workflow.duplicates.length > 0 && !validation.some(item => duplicateState(item) === "found") && <p>Same number printed on: {workflow.duplicates.map((d, index) => <span key={d.id}>{index ? ", " : ""}<Link href={`${base}/documents/${encodeURIComponent(d.id)}`}>{d.code}</Link></span>)}</p>}
                      {workflow.relatedNotes.length > 0 && <p>Related notes: {workflow.relatedNotes.map((d) => d.code).join(", ")}</p>}
                    </div>
                  )}
                  {allFieldCount === 0 && <p className="review-no-fields">{needsType ? "No fields yet. Choose the type (beside the title above) to get the fields for that type." : "No accounting fields available. Review the original source."}</p>}
                  {visible.length > 0 && <div className="shoebox-fields review-field-list" aria-label={onlyToCheck ? "Fields to check" : "All fields"}>
                    {visible.map(entry => renderField([entry.key, extraction.fields[entry.key]]))}</div>}
                  {allFieldCount > 0 && toCheckCount === 0 && summary.blocking === 0 && <p className="review-all-read" role="status">Nothing to check: every field was read from the document. Compare the totals with the original, then press Ctrl+Enter to submit, or turn off &quot;Only fields to check&quot; to see them all.</p>}
                  {!readonly && extraction.contentRevision && <DueDateHelper party={receivable ? extraction.fields.customer?.value : (extraction.fields.supplier?.value ?? extraction.fields.merchant?.value)}
                    partyKind={receivable ? "customer" : "supplier"} documentDate={extraction.fields.date?.value}
                    due={extraction.fields.due?.value ?? extraction.fields.due_date?.value} printedTerms={extraction.fields.payment_terms?.value} busy={busy}
                    onUse={(value) => void run(() => updateExtractedField(user, documentId, extraction.fields.due_date && !extraction.fields.due ? "due_date" : "due", value, extraction.contentRevision!),
                      "Due date saved with a new revision.")} />}
                  {/* Suggested expense account (AI_ASSIST): renders nothing when it is off or there is nothing to suggest. */}
                  {!receivable && !setAside && <AccountSuggestionPanel documentId={documentId} revision={data.doc.contentRevision ?? 1}
                    lineCount={extraction.lineItems.length}
                    onApplied={(message) => { setAccountVersion(value => value + 1); setFailure(""); setToast(message); }} />}
                  {extraction.lineItems.length > 0 && (
                    <div className="shoebox-lines">
                      <strong>{kind === "BILL" ? "Charges / line items" : kind === "RECEIPT" ? "Receipt items" : "Line items"}</strong>
                      <DataTable
                        rows={extraction.lineItems}
                        rowKey={(r) => r.id ?? r.description ?? "line"}
                        columns={[
                          { label: "Description", render: (r) => r.description ?? "Not provided" },
                          { label: "Qty", render: (r) => r.quantity ?? "Not provided" },
                          { label: "Unit", render: (r) => money(r.unitPrice, extraction.fields.currency?.value) },
                          { label: "Amount", render: (r) => money(r.amount, extraction.fields.currency?.value) },
                        ]}
                      />
                      <details open={lineItemsOpen ?? kind === "UNKNOWN"} onToggle={(event) => setLineItemsOpen(event.currentTarget.open)}>
                        <summary>{kind === "UNKNOWN" ? "Provisional line candidates" : "Correct line items"}</summary>
                        <p>{kind === "UNKNOWN" ? "Source candidates are retained for inspection. No line value has been selected while the document type is unresolved." : "Save only values supported by the original document. Missing cells stay empty until confirmed."}</p>
                        {extraction.lineItems.map((line, index) => <div className="shoebox-fields" key={line.id ?? index}>
                          {LINE_ITEM_FIELDS.map(([key, property, label]) => {
                            const path = `line_items.${index}.${key}`;
                            const originalRows = extraction.raw?.line_items as Array<Record<string, {value?: string | null}>> | undefined;
                            const original = originalRows?.[index]?.[key]?.value ?? null;
                            const correction = extraction.lineCorrections?.find(item => item.line_item_id === line.id && item.field_key === key);
                            const guidance = line.guidance?.[key];
                            return <FormField key={key} readonly={readonly || !line.id} locked={busy} userId={user.id}
                              format={key === "unit_price" || key === "amount" ? "money" : undefined} currency={currency}
                              onViewSource={openSource}
                              selected={selectedLine?.index === index && selectedLine.key === key}
                              appliedSuggestion={appliedSuggestion?.field === path ? appliedSuggestion.value : undefined}
                              onSuggestionFilled={clearAppliedSuggestion}
                              inputRef={element => { if (element) inputs.current.set(path, element); else inputs.current.delete(path); }}
                              onFocus={() => { setAssistSource(undefined); setHighlightedField(undefined); setSelectedLine({ index, key, label: `Line ${index + 1} ${label}` }); }}
                              field={{label: `Line ${index + 1} ${label}`, value: line[property] == null ? null : String(line[property]),
                                original, rawValue: line.evidence?.[key]?.map(e => e.text).filter(Boolean).join(" | ") || null,
                                confidence: null, state: line.fieldStates?.[key], evidence: line.evidence?.[key],
                                candidates: line.candidates?.[key],
                                method: line.methods?.[key] ?? "Method not provided",
                                correctedBy: correction?.corrected_by, correctedAt: correction?.corrected_at, correctedByName: correction?.corrected_by_name,
                                confirmationRequired: !correction, warnings: guidance?.warnings?.map(w => ({...w, reviewed: !!correction}))}}
                              onDirtyChange={markDirty}
                              onSave={value => run(() => updateExtractedLineItem(user, documentId, line.id!, key, value, extraction.contentRevision!), "Line correction saved with a new revision.", true)} />;
                          })}
                        </div>)}
                        {!!extraction.lineCorrections?.length && <details><summary>Line correction history</summary>
                          {extraction.lineCorrections.map((item, index) => <p key={index}>{item.field_key}: {item.old_value ?? "Not provided"} → {item.new_value ?? "Not provided"} | {item.corrected_by_name ?? item.corrected_by} | {item.corrected_at}</p>)}
                        </details>}
                      </details>
                      <details><summary>Line item source evidence</summary>{extraction.lineItems.map((line, i) => <div key={line.id ?? i}><strong>Line {i + 1}</strong>{Object.entries(line.evidence ?? {}).map(([key, evidence]) => <div key={key}><p>{key}</p><SourceEvidenceList evidence={evidence} documentId={documentId} /></div>)}</div>)}</details>
                    </div>
                  )}
                  {notFound.length > 0 && <details ref={notFoundRef} className="review-field-group review-not-found" open={notFoundOpen} onToggle={event => setNotFoundOpen(event.currentTarget.open)}><summary><span>Not found on the document</span><b>{notFound.length}</b></summary>
                    <p className="review-section-help">No check needs these. Fill one only if it is printed on the original.</p>
                    <div className="shoebox-fields">{notFound.map(entry => renderField([entry.key, extraction.fields[entry.key]]))}</div></details>}
                  {!readonly && <AddMissingInfo busy={busy}
                    fieldKeys={extraction.contentRevision ? addableFields(kind, Object.keys(extraction.fields)) : []}
                    onAddField={(key, value) => run(() => updateExtractedField(user, documentId, key, value, extraction.contentRevision!),
                      "Field added with a new revision. Run the checks again before submitting.", true)}
                    lineForm={canRevalidate ? <MissingLineForm embedded revision={data.doc.contentRevision ?? 1} disabled={busy || unsaved.length !== 0}
                      onSave={input => run(() => addExtractedLineItem(documentId, input), "Printed item saved and revalidated.", true)} /> : null} />}
                  {/* The full review status, below the fields (25 Nov redesign): the strip above the fields opens it. */}
                  <details ref={statusDetailsRef} id={statusDetailsId} className="review-field-group review-status-details" open={statusOpen} onToggle={event => setStatusOpen(event.currentTarget.open)}>
                    <summary><span>Review status</span><small>{stripParts.map(part => part.text).join(" · ") || "Nothing read yet"}</small></summary>
                    {allFieldCount > 0 && <ul className="review-summary-list">
                      <li className="is-warning"><b>{counts.check}</b><span>{counts.check === 1 ? "field says" : "fields say"} &quot;Please check&quot;</span></li>
                      <li className="is-info"><b>{counts.read}</b><span>read from the document or corrected by a person</span></li>
                      <li className="is-danger"><b>{counts.missing}</b><span>not found on the document</span></li>
                      <li className="is-neutral"><b>{counts.suggestion}</b><span>{counts.suggestion === 1 ? "field has" : "fields have"} a suggested value; nothing is applied until you accept it</span></li>
                    </ul>}
                    {data.validationReport && <p className="review-status-checks"><strong>Checks</strong> {summary.passed} passed · {summary.failed} failed · {summary.notChecked} not checked · {summary.notApplicable} not applicable{summary.blocking ? ` · ${summary.blocking} must be fixed before approval` : ""}
                      {" "}<button type="button" className="text-link" onClick={viewIssues}>Open the Checks tab</button></p>}
                    {!!extraction.warnings?.length && <div className="review-status-reading-notes" aria-label="Reading notes"><strong>Reading notes</strong>
                      <p className="review-section-help">How the document was read. They are separate from the accounting checks.</p>
                      <ul>{extraction.warnings.map((warning, index) => <li key={warning.code + index}>{warning.message}</li>)}</ul>
                    </div>}
                    {readingsElsewhere.length > 0 && <div className="review-status-readings"><strong>Second readings of fields not shown above</strong>
                      {readingsElsewhere.map(row => <SecondReadingResult key={row.stored_key} reading={secondReading} storedKey={row.stored_key} label={fieldLabel(kind, row.stored_key, extraction.fields[row.stored_key]?.label)} readonly={readonly} onShowSource={showAssistSource} />)}</div>}
                    <ProcessingPanel trace={extraction.raw?.processing_trace as ProcessingTrace | undefined} type={extraction.classification?.value} status={extraction.classification?.status}
                      labelFor={(key) => fieldLabel(kind, key, extraction.fields[key]?.label)} />
                  </details>
                  {(editable || adminDeciding) && <div className="review-note"><Field label="Review note · Optional">
                    <textarea disabled={readonly} rows={2}
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="Add context for the approver or explain a correction…"
                    />
                  </Field></div>}
                  {/* Roadmap P10: what approval would do to the books, before the admin decides. */}
                  {adminDeciding && <PostingPreviewPanel documentId={documentId} revision={revision} version={accountVersion} />}
                </div>

                <div className="review-action-bar" role="group" aria-label="Review actions">
                  <BlockingChecksNotice reasons={blockerReasons} items={blockerItems}
                    labelFor={(name) => fieldLabel(kind, fieldForCheck(name) ?? name, extraction.fields[fieldForCheck(name) ?? name]?.label)}
                    onOpenChecks={(item) => openCheck(item.rule, item.field)}
                    onFill={(name) => { const key = fieldForCheck(name); if (key) focusField(key); else viewIssues(); }}
                    documentHref={(id) => `${base}/documents/${encodeURIComponent(id)}`}
                    onSetAside={canSetAside ? openSetAside : undefined} />
                  {/* The reason a save or submit was refused, next to the buttons. */}
                  {failure && <p className="notice danger" role="alert">{failure}
                    <button type="button" className="text-link" onClick={() => setFailure("")}>Dismiss</button></p>}
                  {setAside ? <p className="notice warning review-set-aside-readonly" role="status">
                    This document is set aside, so it cannot be edited, submitted or approved.{" "}
                    {user.role === "LOCAL_ADMIN" ? "Restore it with the banner at the top to work on it again." : "A local admin can restore it from the Set aside list at the bottom of All documents."}
                  </p> : lockedLine && <p className="review-locked-line" role="status">{approved && <ApprovalTick label="Approved" />}{lockedLine}</p>}
                  <div className="review-action-row">
                    {editable && <div className={`review-save-state ${unsaved.length ? "is-dirty" : "is-saved"}`} role="status">
                      <span aria-hidden="true" />{unsaved.length ? `Unsaved changes: ${unsaved.length}` : "All changes saved"}
                    </div>}
                    <div className="review-action-buttons">
                      {editable && <button type="button" className="btn" disabled={busy} onClick={() => run(() => saveDocumentDraft(documentId), "Draft saved.")}>Save draft</button>}
                      {canSetAside &&
                        <span ref={setAsideRef} className="review-set-aside-holder"><SetAsideControl documentId={documentId} busy={busy} onDone={(message) => void refresh().then(() => setToast(message))} /></span>}
                      {editable && (canSubmit && !blocked
                        ? <button ref={submitButton} type="button" className="btn primary review-main-action" disabled={busy} aria-keyshortcuts="Control+Enter" onClick={() => void saveAndSubmit()}>
                          Save, check and submit <kbd>Ctrl+Enter</kbd></button>
                        : <button ref={submitButton} type="button" className="btn primary review-main-action" disabled={busy} onClick={() => void saveAndSubmit(false)}>
                          <CheckCircle2 size={16} aria-hidden="true" /> Save and check again</button>)}
                      {adminDeciding && <>
                        <button type="button" className="btn" disabled={busy || !canDecide} onClick={() => decide("returned", "Returned for changes", "Document returned to the accountant.")}>Return</button>
                        <button type="button" className="btn danger" disabled={busy || !canDecide} onClick={() => decide("rejected", "Rejected", "Document rejected.")}>Reject</button>
                        {/* Fraud flags advise, they never block: approving past one asks for a reason, kept on the decision's note. */}
                        <button type="button" className="btn primary review-main-action" disabled={busy || approveReasons.length > 0}
                          onClick={() => hasFraudWarnings(shield) ? setAnywayOpen(true) : decide("approved", "Approved", "Document approved and saved to records.")}>Approve document</button>
                      </>}
                    </div>
                  </div>
                  {adminDeciding && anywayOpen && hasFraudWarnings(shield) && <ApproveAnywayDialog flags={shield.flags} prefix={base.slice(1)} busy={busy}
                    onCancel={() => setAnywayOpen(false)}
                    onConfirm={(reason) => { setAnywayOpen(false); decide("approved", `Approved anyway: ${reason.trim().slice(0, 300)}`, "Document approved and saved to records.",
                      // The same reason also becomes the decision's note (unless a note was typed), so it shows in the review history.
                      // A refused acknowledgement (422: a flag changed, or the reason is too short) re-reads the flags.
                      () => acknowledgeFraud(documentId, approveAnywayCodes(shield.flags), reason).catch((error) => { shield.refresh(); throw error; })); }} />}
                </div>
              </div>
              {phone && sourceOpen && <Modal title="Original document" onClose={closeSource}><div className="review-doc is-dialog">{source}</div></Modal>}
            </div>
          )}

          {panel !== "review" && (
          <div className="review-tab-panel" id="review-tabpanel" role="tabpanel" aria-labelledby={`review-tab-${panel}`}>
          {failure && <ErrorState message={failure} dismissible onClose={() => setFailure("")} />}
          {setAsideBanner}
          {panel === "validation" && (
            <Panel title="Checks" subtitle="What to fix before this document can be approved.">
              {data.validationReport && <div className="validation-overview">
                <div className={`validation-score ${summary.failed ? "has-fail" : ""}`}><StatusBadge status={data.validationReport.validationStatus} /><strong>{summary.blocking}</strong><span>must be fixed</span></div>
                <div className="validation-overview-copy"><strong>A person approves every document</strong><p>Compare each value with the document. Passing checks does not approve anything by itself.</p></div>
                <div className="validation-stat is-pass"><strong>{summary.passed}</strong><span>Passed</span></div>
                <div className="validation-stat is-fail"><strong>{summary.failed}</strong><span>Failed</span></div>
                <div className="validation-stat is-pending"><strong>{summary.notChecked}</strong><span>Not checked</span></div>
                <div className="validation-stat"><strong>{summary.notApplicable}</strong><span>Not applicable</span></div>
              </div>}
              {data.validationReport?.transactionAnomaly && <TransactionAnomalyVisual result={data.validationReport.transactionAnomaly} />}
              {current && <SuggestedFixes key={`${data.doc.contentRevision ?? extraction.contentRevision}:${checksRefresh}`}
                documentId={documentId} fieldForCheck={fieldForCheck} disabled={readonly || busy || unsaved.length > 0} onApply={(field, value) => {
                  // A header field is saved and checked in one click; a line-item value fills that line's editor,
                  // which the reviewer saves with the line as usual.
                  if (field in extraction.fields && data.extraction.contentRevision) {
                    void run(async () => {
                      await updateExtractedField(user, documentId, field, value, data.extraction.contentRevision!);
                      await revalidateDocument(user, documentId);
                    }, "Suggestion saved and the document checked again.");
                    return;
                  }
                  setAppliedSuggestion({ field, value });
                  focusField(field);
                }} />}
              <div className="validation-results-head" ref={validationHeadingRef} tabIndex={-1}><div><strong>All checks</strong><span>{validation.length} checks on this version</span></div><StatusBadge status={data.doc.status} /></div>
              <DataTable
                rows={[...validation].sort((a, b) => validationRank(a) - validationRank(b))}
                rowKey={(v) => JSON.stringify([v.rule, v.field ?? null, validation.indexOf(v)])}
                columns={[
                  { label: "Check", render: (v) => <div className="validation-rule" data-check={`${v.rule}:${v.field ?? ""}`} tabIndex={-1}><span className={`validation-icon ${v.result.toLowerCase()}`}>{v.result === "PASS" ? <CheckCircle2 size={16} /> : v.result === "WARNING" ? <AlertTriangle size={16} /> : <CircleX size={16} />}</span><strong>{checkSentence(v)}</strong></div> },
                  { label: "Result", render: (v) => <><StatusBadge status={validationState(v)} />{v.preventsApproval && !typePendingCheck(v.rule) && <small> Must be fixed before approval</small>}</> },
                  { label: "Field", render: (v) => v.field ? fieldLabel(kind, v.field, extraction.fields[v.field]?.label) : "Whole document" },
                  { label: "Priority", render: (v) => v.severity ? v.severity[0].toUpperCase() + v.severity.slice(1).toLowerCase() : "Normal" },
                  { label: "What to do", render: (v) => <div><span className={v.result === "FAIL" ? "validation-message fail-text" : "validation-message"}>{typePendingCheck(v.rule) ? "This check runs once the document type is chosen." : v.message}</span>
                    {ruleCode(v.rule) === "EX-002" && v.field === "document_type" && canChooseType && <ChooseTypeControl current={chosenKind} busy={busy} onChoose={chooseType} />}
                    <details className="validation-details"><summary>Details</summary><small>Rule {ruleCode(v.rule)}{v.causeLabel ? ` · ${v.causeLabel}` : ""}</small></details>
                    {v.rule === "EX-008" && (v.field === "customer" || receivable) && !readonly && user.role === "LOCAL_ADMIN" && extraction.fields.customer?.value && <p><button type="button" className="btn small" disabled={busy} onClick={() => run(async () => { await addedOrExisting(createCustomer(extraction.fields.customer!.value!)); await revalidateDocument(user, documentId); }, "Customer added and document revalidated.")}>Add {extraction.fields.customer.value} as a customer</button></p>}
                    {reviewableFinding(v) && !readonly && canRevalidate && extraction.contentRevision && <ValidationReviewForm rule={v.rule} busy={busy} onSubmit={note => run(() => acceptValidationReview(user, documentId, v.rule, note, extraction.contentRevision!), "Review recorded and document revalidated.")} />}
                    {v.rule === "EX-008" && v.field !== "customer" && !receivable && !readonly && user.role === "LOCAL_ADMIN" && newSupplier && <p><button type="button" className="btn small" disabled={busy} onClick={() => run(async () => { await addedOrExisting(createSupplier(newSupplier)); await revalidateDocument(user, documentId); }, "Supplier added and document revalidated.")}>Add {newSupplier} as a supplier</button></p>}
                    {v.rule === "EX-008" && !readonly && user.role !== "LOCAL_ADMIN" && <p className="validation-hint">Only a local admin can add this name to the {v.field === "customer" || receivable ? "customer" : "supplier"} list. Ask them to add it from this document; it is then revalidated. Approval also needs a local admin.</p>}
                    {v.duplicate_of && <p><Link href={`${base}/documents/${encodeURIComponent(v.duplicate_of)}`}>Open the other document</Link></p>}
                    {ruleCode(v.rule) === "BUYER-NOT-COMPANY" && v.result === "FAIL" && canSetAside && <p><button type="button" className="btn small" onClick={openSetAside}>Set aside…</button></p>}
                    {v.vendor_candidate && <p>Did you mean: {v.vendor_candidate.vendor_name ?? "Not provided"}?</p>}
                    {v.vendor_candidate && <details className="validation-details"><summary>Details</summary><small>Name similarity {v.vendor_candidate.similarity ?? "not provided"} (name matching, not extraction confidence) · method {v.vendor_candidate.score_method ?? "not provided"}</small></details>}
                  </div> },
                  // Task B4b: jump from a failed check to the field it concerns, on the Review tab with its source highlighted.
                  { label: "Fix", render: (v) => { const key = (v.result === "FAIL" || duplicateState(v) === "not-run") && v.field ? fieldForCheck(v.field) : undefined;
                    const label = key && (resolveLineItemField(key, extraction.lineItems)?.label ?? fieldLabel(kind, key, extraction.fields[key]?.label));
                    return key ? <button type="button" className="btn small" onClick={() => focusField(key)} aria-label={`Fix ${label}`}>Fix</button> : null; } },
                ]}
              />
              <div className="panel-body actions validation-actions">
                {!readonly && canRevalidate && (
                  <button
                    disabled={busy || unsaved.length > 0}
                    className="btn"
                    onClick={() => run(() => revalidateDocument(user, documentId), "Checks run again.")}
                  >
                    <RefreshCw size={15} /> Run checks again
                  </button>
                )}
                <button
                  disabled={busy || !canStandardise}
                  className="btn primary"
                  onClick={() => run(async () => { await standardiseDocument(user, documentId); setPanel("record"); }, "Saved to records.")}
                >
                  <FileCheck2 size={16} /> Save to records
                </button>
                {unsaved.length > 0 && <p className="review-unsaved-hint">Revalidation uses saved values only. Save changes before revalidating.</p>}
              </div>
            </Panel>
          )}

          {panel === "record" && (
            record ? <>
              <RecordDetail record={record} />
              {/* Audit 24 Nov: a saved bill must show its journal, payments and bank line, not only its fields. */}
              <TracePanel base={base} type="record" id={record.id} title="Journal, payments and bank lines for this record" />
            </> : <Panel title="Saved record" subtitle="The record is saved only after the checks pass and you confirm the document.">
              <div className="panel-body record-empty-state">
                <FileCheck2 size={28} aria-hidden="true" />
                <strong>Not saved to records yet</strong>
                <p>Correct any values that are wrong, then run the checks again. When nothing must be fixed, save it to records here.</p>
                <button type="button" className="btn primary" disabled={busy || !canStandardise} onClick={() => run(async () => { await standardiseDocument(user, documentId); setPanel("record"); }, "Saved to records.")}>
                  <FileCheck2 size={16} /> Save to records
                </button>
                {!canStandardise && <small>Fix the problems on the Checks tab first.</small>}
              </div>
            </Panel>
          )}

          {panel === "activity" && (
            <>
            <Panel title="How this document was read">
              <DocumentDetailPreview doc={data.doc} extraction={extraction} />
            </Panel>
            <Panel title="Document activity">
              <div className="panel-body">
                <Field label="Correction comment">
                  <textarea
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    placeholder="Add context for the next reviewer…"
                  />
                </Field>
                <button
                  className="btn primary"
                  disabled={busy || !comment.trim()}
                  onClick={() =>
                    run(
                      async () => {
                        await addDocumentComment(documentId, comment.trim());
                        setComment("");
                      },
                      "Comment added.",
                    )
                  }
                >
                  Add comment
                </button>
              </div>
              {comments.length > 0 && (
                <DataTable
                  rows={comments as DocumentComment[]}
                  rowKey={(c) => c.id}
                  columns={[
                    { label: "Comment", render: (c) => c.comment },
                    { label: "Author", render: (c) => c.author },
                    { label: "Created", render: (c) => formatDateTime(c.createdAt) },
                  ]}
                />
              )}
              <DataTable
                rows={audit.filter(
                  (a) => a.resource === data.doc.name || a.resource === documentId || a.resource === record?.id,
                )}
                rowKey={(a) => a.id}
                columns={[
                  { label: "Timestamp", render: (a) => formatDateTime(a.timestamp) },
                  { label: "User", render: (a) => a.user },
                  { label: "Action", render: (a) => a.action.replaceAll("_", " ") },
                  { label: "Details", render: (a) => a.details },
                ]}
              />
            </Panel>
            </>
          )}
          </div>
          )}
        </>
      )}
      <Toast message={toast} />
      {leaveBox}
    </div>
  );
}
