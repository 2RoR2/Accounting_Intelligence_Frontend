"use client";
import { formatDate, formatMoney, formatMonth } from "@/lib/format";
import Link from "next/link";
import { PAGE_PURPOSE, bankAccountLabel } from "@/lib/page-purpose";
import { Landmark, UploadCloud } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { bankLineToMatch } from "@/lib/today";
import { Badge, DataTable, Modal, PageHeader, Panel, SearchInput, type Column } from "@/components/common/ui";
import { sortDate, sortNumber } from "@/components/common/ui/data-table-model";
import { bankTotals, newestFirst } from "./bank-totals";
import { useResource } from "@/features/common/hooks/use-resource";
import {
  confirmBankImport,
  decideMatch,
  discardBankImportPreview,
  getBankPaymentPreview,
  inspectBankStatement,
  getMoneyTransactionDetail,
  getMoneyTransactions,
  previewBankImport,
  getReconciliationPeriods,
  createReconciliationPeriod,
  completeReconciliationPeriod,
  type BankImportPreview,
  type BankPaymentPosting,
  type BankPaymentPreview,
} from "@/lib/api/money.service";
import type { BankReconciliationCandidate, BankMoneyTransactionDetail, User } from "@/types";
import { decimalDisplay as money } from "@/lib/api/document-contract";

/** A bank line's amount signed by its direction: money out has a minus, money in none. Colour is only a cue. */
const bankAmount = (row: { amount: string | null; direction: string; currency?: string | null }) =>
  formatMoney(row.direction === "money_out" && row.amount ? `-${row.amount.replace(/^-/, "")}` : row.amount, { currency: row.currency });
import { BankLineActions, BankLineDocumentLink, PaymentJournalTable } from "./bank-line-actions";
import {
  bankLineNeedsAttention, bankLineStatusLabel, bankPaymentNotPosted, canReviewBankCandidate, isUnallocated,
  PAYMENT_NOT_POSTED, PAYMENT_WAITING_FOR_ADMIN,
} from "./allocation-logic";
import { autoMapColumns, headerMatchesField, IMPORT_COLUMNS, importMappingForPreview, type ImportColumn } from "./import-mapping";
import { matchReasonText } from "./match-reasons";
function csvHeaders(text: string): string[] {
  const firstLine = text.replace(/^\uFEFF/, "").split(/\r?\n/, 1)[0] ?? "";
  const headers: string[] = [];
  let value = "";
  let quoted = false;
  for (let i = 0; i < firstLine.length; i += 1) {
    const char = firstLine[i];
    if (char === '"' && quoted && firstLine[i + 1] === '"') { value += '"'; i += 1; }
    else if (char === '"') quoted = !quoted;
    else if (char === "," && !quoted) { headers.push(value.trim()); value = ""; }
    else value += char;
  }
  headers.push(value.trim());
  if (quoted || headers.some((header) => !header) || new Set(headers).size !== headers.length) {
    throw new Error("The CSV needs one header row with unique, non-empty column names.");
  }
  return headers;
}

function detectDateFormat(text: string, dateHeader: string): "iso" | "dmy" | "mdy" | "" {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter(Boolean);
  if (lines.length < 2) return "";
  const headers = lines[0].split(",").map((item) => item.trim().replace(/^"|"$/g, ""));
  const dateIndex = headers.indexOf(dateHeader);
  if (dateIndex < 0) return "";
  const value = (lines[1].split(",")[dateIndex] ?? "").replace(/^"|"$/g, "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return "iso";
  if (/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(value)) return Number(value.split("/")[0]) > 12 ? "dmy" : "dmy";
  return "";
}


type MatchPreview = { candidateId: string; preview?: BankPaymentPreview; error?: string };

/** A month from a link (?period=2026-10); anything else is ignored. */
export const linkedPeriod = (value: string | null) => (value && /^\d{4}-(0[1-9]|1[0-2])$/.test(value) ? value : "");

export function ReconciliationPage({ user }: { user: User }) {
  const admin = user.role === "LOCAL_ADMIN";
  const base = admin ? "/company" : "/workspace";
  const searchParams = useSearchParams();
  const fileRef = useRef<HTMLInputElement>(null);
  const { data, loading, error, refresh } = useResource(
    () => Promise.all([getMoneyTransactions(user, "money_in"), getMoneyTransactions(user, "money_out")]),
    "reconciliation",
  );
  const { data: periods, refresh: refreshPeriods } = useResource(() => getReconciliationPeriods(), "bank-reconciliation-periods");
  const [busy, setBusy] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [actionError, setActionError] = useState("");
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importHeaders, setImportHeaders] = useState<string[]>([]);
  const [importMapping, setImportMapping] = useState<Record<ImportColumn, string>>({
    posted_date: "", value_date: "", description: "", reference: "", debit: "", credit: "", currency: "",
  });
  const [accountRef, setAccountRef] = useState("");
  const [dateFormat, setDateFormat] = useState<"" | "iso" | "dmy" | "mdy">("");
  const [defaultCurrency, setDefaultCurrency] = useState("MYR");
  const [importPreview, setImportPreview] = useState<BankImportPreview | null>(null);
  const [periodForm, setPeriodForm] = useState({ bankAccountRef: "", startsOn: "", endsOn: "", openingBalance: "", closingBalance: "", bookBalance: "", statementAdjustment: "0", bookAdjustment: "0", adjustmentEvidence: "" });
  const [activeTab, setActiveTab] = useState<"transactions" | "period">("transactions");
  const [transactionSearch, setTransactionSearch] = useState("");
  const [transactionView, setTransactionView] = useState<"all" | "money_in" | "money_out">("all");
  const [accountFilter, setAccountFilter] = useState("");
  // ?period=YYYY-MM and ?line=<id> come from the close assistant's "Match bank lines" / "Open bank line" (audit 2026-11-29).
  const [periodFilter, setPeriodFilter] = useState(() => linkedPeriod(searchParams.get("period")));
  const [selectedRowId, setSelectedRowId] = useState<string | null>(() => searchParams.get("line"));
  const [reviewRow, setReviewRow] = useState<BankMoneyTransactionDetail | null>(null);
  const [openingReview, setOpeningReview] = useState(false);
  // The journal "Confirm and post payment" would write for the proposed match (local admins only).
  const [matchPreview, setMatchPreview] = useState<MatchPreview | null>(null);
  const [postedPayment, setPostedPayment] = useState<{ lineId: string; payment: BankPaymentPosting } | null>(null);
  // Show every confirmed bank row. Rows without an exact candidate still need
  // to be visible so the user can see what was imported and review it.
  const rows = useMemo(() => newestFirst((data ?? []).flat()), [data]);
  // Opened from Today's "Bank lines to match" tile (?status=unmatched): rows not yet matched or ignored.
  const unmatchedOnly = searchParams.get("status") === "unmatched";
  // Opened from the Dashboard's "Bank payments to post" tile (?status=to-post): matched lines whose payment waits.
  const toPostOnly = searchParams.get("status") === "to-post";
  const visibleRows = useMemo(() => rows.filter((row) => {
    const text = `${row.description} ${row.reference ?? ""} ${row.postedDate}`.toLowerCase();
    return (!transactionSearch || text.includes(transactionSearch.toLowerCase())) && (transactionView === "all" || row.direction === transactionView) && (!accountFilter || row.bankAccountRef === accountFilter) && (!periodFilter || (row.postedDate ? row.postedDate.startsWith(periodFilter) : false))
      && (!unmatchedOnly || bankLineToMatch(row)) && (!toPostOnly || bankPaymentNotPosted(row));
  }), [rows, transactionSearch, transactionView, accountFilter, periodFilter, unmatchedOnly, toPostOnly]);
  // Only a line the filters show can stay selected, so no action is ever offered for a hidden one.
  const selectedRow = visibleRows.find((row) => row.id === selectedRowId);
  if (data && selectedRowId && !selectedRow) setSelectedRowId(null);
  const totals = useMemo(() => bankTotals(visibleRows), [visibleRows]);
  const mixed = totals.length > 1;
  const reviewCandidates = reviewRow?.candidates ?? [];

  async function onImport(file: File | undefined) {
    if (!file) return;
    setActionError("");
    if (!/\.(csv|xlsx|pdf)$/i.test(file.name)) {
      setActionError("Choose a CSV, Excel (.xlsx), or PDF bank statement.");
      return;
    }
    try {
      let headers: string[];
      let detectedDate = "" as "" | "iso" | "dmy" | "mdy";
      if (/\.csv$/i.test(file.name)) {
        const text = await file.text();
        headers = csvHeaders(text);
        const detectedDateHeader = headers.find((header) => headerMatchesField(header, "posted_date"));
        detectedDate = detectedDateHeader ? detectDateFormat(text, detectedDateHeader) : "";
      } else {
        const inspected = await inspectBankStatement(file);
        headers = inspected.headers;
      }
      setImportFile(file);
      setImportHeaders(headers);
      setImportMapping(autoMapColumns(headers));
      setImportPreview(null);
      setAccountRef("");
      setDateFormat(detectedDate);
    } catch (e) {
      setActionError(e instanceof Error ? e.message : "Unable to inspect the bank statement.");
    }
  }

  async function prepareImport() {
    if (!importFile || !dateFormat || !accountRef.trim()) return;
    setBusy(true);
    setActionError("");
    try {
      const effectiveMapping = importMappingForPreview(importMapping, importHeaders);
      const missing = IMPORT_COLUMNS.filter(({ key, required }) => required && !effectiveMapping[key]).map(({ label }) => label);
      if (missing.length) throw new Error(`Choose a column for: ${missing.join(", ")}.`);
      const mapping = Object.fromEntries(Object.entries(effectiveMapping).filter(([, header]) => header)) as Record<string, string>;
      setImportPreview(await previewBankImport(user, importFile, accountRef.trim(), mapping, dateFormat, defaultCurrency));
    } catch (e) {
      setActionError(e instanceof Error ? e.message : "Unable to preview the bank statement.");
    } finally {
      setBusy(false);
    }
  }

  async function finishImport(confirm: boolean) {
    if (!importPreview) return;
    setBusy(true);
    setActionError("");
    try {
      if (confirm) {
        const result = await confirmBankImport(user, importPreview.importId);
        setNotice(`Imported ${result.rowCount} bank rows. Credits went to Money In and debits to Money Out. ${result.candidatesProposed} exact matches need review.`);
      } else {
        await discardBankImportPreview(user, importPreview.importId);
        setNotice("Bank import preview discarded.");
      }
      setImportFile(null);
      setImportPreview(null);
      await refresh();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : "Unable to complete the bank import.");
    } finally {
      setBusy(false);
    }
  }

  async function openReview(id: string) {
    setOpeningReview(true);
    setActionError("");
    try {
      const line = await getMoneyTransactionDetail(user, id);
      if (!line) throw new Error("The bank line could not be found.");
      setReviewRow(line);
      setPostedPayment(null);
      void loadMatchPreview(line);
    } catch (e) {
      setActionError(e instanceof Error ? e.message : "Unable to load the bank line.");
    } finally {
      setOpeningReview(false);
    }
  }

  async function loadMatchPreview(line: BankMoneyTransactionDetail) {
    const candidate = (line.candidates ?? []).find((item) => canReviewBankCandidate(line, item));
    setMatchPreview(admin && candidate ? { candidateId: candidate.id } : null);
    if (!admin || !candidate) return;
    try {
      const preview = await getBankPaymentPreview(line.id, candidate.id);
      setMatchPreview({ candidateId: candidate.id, preview });
    } catch (e) {
      setMatchPreview({ candidateId: candidate.id, error: e instanceof Error ? e.message : "Unable to load the payment journal." });
    }
  }

  async function decide(candidate: BankReconciliationCandidate, decision: "confirm" | "reject", postPayment = false) {
    if (busy || busyId) return;
    setBusyId(candidate.id); setNotice(""); setActionError("");
    try {
      const result = await decideMatch(user, candidate.id, decision, candidate.revision,
        decision === "reject" ? "Rejected during reconciliation review" : undefined, { postPayment });
      if (postPayment && reviewRow && result?.payment) setPostedPayment({ lineId: reviewRow.id, payment: result.payment });
      setNotice(decision === "reject" ? "Candidate rejected."
        : postPayment ? "Match confirmed and payment posted to the ledger."
          : admin ? `Match confirmed. ${PAYMENT_NOT_POSTED}: post the payment below when you are ready.`
            : `Match confirmed. ${PAYMENT_WAITING_FOR_ADMIN}.`);
      if (reviewRow && decision === "confirm") {
        const updated = await getMoneyTransactionDetail(user, reviewRow.id).catch(() => undefined);
        setReviewRow(updated ?? null);
        if (!updated) setActionError("Match confirmed. Reopen the bank line to load the latest details.");
      } else {
        setReviewRow(null);
        setSelectedRowId(null);
      }
      await refresh();
    } catch (e) { setActionError(e instanceof Error ? e.message : "Unable to save reconciliation decision."); }
    finally { setBusyId(null); }
  }

  async function createPeriod() {
    setBusy(true); setActionError("");
    try { await createReconciliationPeriod(periodForm); setNotice("Reconciliation period created."); setPeriodForm({ bankAccountRef: "", startsOn: "", endsOn: "", openingBalance: "", closingBalance: "", bookBalance: "", statementAdjustment: "0", bookAdjustment: "0", adjustmentEvidence: "" }); await refreshPeriods(); }
    catch (e) { setActionError(e instanceof Error ? e.message : "Unable to create reconciliation period."); }
    finally { setBusy(false); }
  }

  type Line = (typeof rows)[number];
  const signed = (row: Line) => (row.direction === "money_out" && row.amount ? `-${row.amount.replace(/^-/, "")}` : row.amount);
  const columns: Column<Line>[] = [
    { label: "Date", className: "max-sm:hidden", sortValue: (row) => sortDate(row.postedDate), render: (row) => formatDate(row.postedDate) },
    { label: "Description", className: "bank-desc", sortValue: (row) => row.description, render: (row) => <>
      <button type="button" className={`bank-transaction-row${bankLineNeedsAttention(row) ? " is-attention" : ""}`}
        aria-pressed={selectedRowId === row.id} disabled={openingReview} onClick={() => setSelectedRowId(row.id)}>
        {row.description || "Bank transaction"}
      </button>
      <small className="sm:hidden">{formatDate(row.postedDate)}</small>
    </> },
    { label: "Amount", align: "right", sortValue: (row) => sortNumber(signed(row)), render: (row) => <>
      <span className={`bank-amount ${row.direction === "money_in" ? "in" : "out"}`}>{bankAmount(row)}</span>
      <small className="sm:hidden">{bankLineStatusLabel(row)}</small>
    </> },
    { label: "Status", className: "max-sm:hidden", render: (row) => <Badge>{bankLineStatusLabel(row)}</Badge> },
  ];
  // The side panel on a wide screen, and the same content under the tapped line on a narrow one.
  const lineDetail = (line: Line) => <>
    <div className="bank-detail-heading"><h3>{line.description || "Bank transaction"}</h3><Badge>{line.direction === "money_in" ? "MONEY IN" : "MONEY OUT"}</Badge></div>
    <p>{formatDate(line.postedDate)} · {line.reference || "No reference"}</p>
    <div className="bank-detail-amount"><span>Amount</span><strong>{money(line.amount, line.currency)}</strong></div>
    <div className="bank-detail-actions">
      <button className="btn primary" type="button" disabled={openingReview} onClick={() => void openReview(line.id)}>
        {openingReview ? "Opening review…" : "Open review"}
      </button>
      <span>{bankLineStatusLabel(line)}</span>
      {line.paymentPosted && <Badge>Payment posted</Badge>}
      {bankPaymentNotPosted(line) && <Badge>{admin ? "Ready to post" : PAYMENT_WAITING_FOR_ADMIN}</Badge>}
    </div>
  </>;

  return <div className="reconciliation-page">
    <PageHeader
      eyebrow="BANKING"
      title="Bank reconciliation"
      description={PAGE_PURPOSE.reconciliation.description}
      actions={
        <>
          <Link className="btn" href={`${base}/money-in`}>Money in</Link>
          <Link className="btn" href={`${base}/money-out`}>Money out</Link>
          <input ref={fileRef} hidden type="file" accept=".csv,.xlsx,.pdf,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/pdf" onChange={(e) => { void onImport(e.target.files?.[0]); e.target.value = ""; }} />
          <button className="btn primary" type="button" disabled={busy} onClick={() => fileRef.current?.click()}><UploadCloud size={16} /> Upload bank statement</button>
        </>
      }
    />
    <div className="bank-reconciliation-tabs"><button className={activeTab === "transactions" ? "active" : ""} onClick={() => setActiveTab("transactions")}>Transactions</button><button className={activeTab === "period" ? "active" : ""} onClick={() => setActiveTab("period")}>Period reconciliation</button></div>
    {activeTab === "transactions" && data && totals.map((total) => <div className="bank-reconciliation-summary" key={total.currency}>
      <div><span>Money In</span><strong>{formatMoney(total.moneyIn, { currency: total.currency, mixed })}</strong></div>
      <div><span>Money Out</span><strong>{formatMoney(total.moneyOut, { currency: total.currency, mixed })}</strong></div>
      <div><span>Net movement</span><strong>{formatMoney(total.net, { currency: total.currency, mixed })}</strong></div>
    </div>)}
    {notice && <div className="notice success" role="status">{notice}</div>}
    {actionError && !reviewRow && <p className="error-text" role="alert">{actionError}</p>}
    {activeTab === "period" && <Panel title="Period reconciliation" subtitle="Enter the statement balances for one bank account. The checks below determine whether sign-off is available.">
      <div className="period-form">
        <div className="period-form-section"><div className="period-form-heading"><span>Statement</span><small>Identify the account and statement dates</small></div><div className="period-form-grid period-form-grid-statement">
          {([['bankAccountRef','Bank account'],['startsOn','Start date'],['endsOn','End date'],['openingBalance','Opening balance'],['closingBalance','Statement closing']] as const).map(([key,label]) => <label key={key}>{label}<input type={key.includes('On') ? 'date' : 'text'} value={periodForm[key]} onChange={(e) => setPeriodForm((p) => ({ ...p, [key]: e.target.value }))} /></label>)}
        </div></div>
        <div className="period-form-section"><div className="period-form-heading"><span>Book comparison</span><small>Use the book balance at the statement closing date</small></div><div className="period-form-grid period-form-grid-balances">
          {([['bookBalance','Book balance'],['statementAdjustment','Statement adjustment'],['bookAdjustment','Book adjustment']] as const).map(([key,label]) => <label key={key}>{label}<input type="text" value={periodForm[key]} onChange={(e) => setPeriodForm((p) => ({ ...p, [key]: e.target.value }))} /></label>)}
        </div></div>
        <label className="period-evidence">Adjustment evidence<textarea value={periodForm.adjustmentEvidence} onChange={(e) => setPeriodForm((p) => ({ ...p, adjustmentEvidence:e.target.value }))} placeholder="Required for timing or other adjustments" /></label>
        <div className="period-form-actions"><button className="btn primary" type="button" disabled={busy || !periodForm.bankAccountRef || !periodForm.startsOn || !periodForm.endsOn} onClick={() => void createPeriod()}>Create period</button></div>
      </div>
      {(periods ?? []).map((period) => <div key={period.id} className="reconciliation-card" style={{ marginTop:12 }}><div className="reconciliation-card-heading"><strong title={period.bankAccountRef}>{bankAccountLabel(period.bankAccountRef)} · {period.startsOn} to {period.endsOn}</strong><Badge>{period.status.toUpperCase()}</Badge></div><div className="reconciliation-card-grid"><div><span>Statement check</span><strong>{period.statementDifference} difference</strong></div><div><span>Adjusted balance check</span><strong>{period.unexplainedDifference} unexplained</strong></div><div><span>Unaccounted lines</span><strong>{period.unaccountedLines}</strong></div></div>{period.status === 'open' && <button className="btn primary" type="button" disabled={busy || period.statementDifference !== '0.00' || period.unexplainedDifference !== '0.00' || period.unaccountedLines !== 0} onClick={async () => { setBusy(true); try { await completeReconciliationPeriod(period.id); await refreshPeriods(); setNotice('Reconciliation completed.'); } catch (e) { setActionError(e instanceof Error ? e.message : 'Unable to complete reconciliation.'); } finally { setBusy(false); } }}>Complete reconciliation</button>}</div>)}
    </Panel>}
    {activeTab === "transactions" && <Panel className="bank-lines-panel">
      {unmatchedOnly && <p className="today-filter-note" role="status">Showing: <strong>bank lines not matched or classified yet</strong>. <Link href={`${base}/reconciliation`}>Show all bank lines</Link></p>}
      {toPostOnly && <p className="today-filter-note" role="status">Showing: <strong>matched bank lines whose payment is not posted yet</strong>. <Link href={`${base}/reconciliation`}>Show all bank lines</Link></p>}
      <div className="bank-reconciliation-toolbar">
        <select aria-label="Account" value={accountFilter} onChange={(event) => setAccountFilter(event.target.value)}><option value="">All bank accounts</option>{[...new Set(rows.map((row) => row.bankAccountRef).filter(Boolean))].map((account) => <option key={String(account)} value={String(account)} title={String(account)}>{bankAccountLabel(String(account))}</option>)}</select>
        <select aria-label="Period" value={periodFilter} onChange={(event) => setPeriodFilter(event.target.value)}><option value="">All periods</option>{[...new Set(rows.map((row) => row.postedDate ? row.postedDate.slice(0, 7) : "").filter(Boolean))].map((period) => <option key={period} value={period}>{formatMonth(period, period)}</option>)}</select>
        <SearchInput value={transactionSearch} onChange={setTransactionSearch} placeholder="Search transactions" />
        <div className="bank-transaction-filters">{([['all','All'],['money_in','Money In'],['money_out','Money Out']] as const).map(([value,label]) => <button key={value} type="button" aria-pressed={transactionView === value} className={transactionView === value ? "active" : ""} onClick={() => setTransactionView(value)}>{label}</button>)}</div>
        <span className="bank-transaction-count">{visibleRows.length} transactions</span>
      </div>
      {loading && <p className="loading-state">Loading bank lines…</p>}
      {error && <div className="notice danger" role="alert">{error} <button type="button" className="btn small" onClick={() => void refresh()}>Try again</button></div>}
      {data && <div className="bank-transaction-workspace">
        <div className="bank-transaction-list">
          <DataTable columns={columns} rows={visibleRows} rowKey={(row) => row.id} pageSizes={[25, 50, 100]} className="bank-lines max-h-none"
            emptyMessage={rows.length ? "No bank lines match these filters." : "No bank lines yet. Upload a bank statement to start."}
            rowBelow={(row) => row.id === selectedRowId ? <div className="bank-row-detail">{lineDetail(row)}</div> : null} />
        </div>
        <aside className="bank-transaction-detail">{selectedRow ? lineDetail(selectedRow)
          : <div className="bank-detail-empty"><Landmark size={28} /><strong>Select a transaction</strong><span>Choose a bank line to review its amount, reference, and matching options.</span></div>}</aside>
      </div>}
    </Panel>}

    {reviewRow && (
      <Modal key={reviewRow.id} title="Review reconciliation match" onClose={() => setReviewRow(null)} closeDisabled={busy || !!busyId}>
        <div className="panel-body reconciliation-review-modal">
          <div className="reconciliation-review-summary">
            <div>
              <span>Bank transaction</span>
              <strong>{reviewRow.description || "Bank transaction"}</strong>
              <small>{formatDate(reviewRow.postedDate)} · {reviewRow.reference || "No reference"}</small>
            </div>
            <div>
              <span>{reviewRow.direction === "money_in" ? "Money In" : "Money Out"}</span>
              <strong>{money(reviewRow.amount, reviewRow.currency)}</strong>
              <small>{bankLineStatusLabel(reviewRow)}</small>
            </div>
          </div>

          {reviewCandidates.length ? reviewCandidates.map((reviewCandidate) => <section key={reviewCandidate.id} className="reconciliation-match-record">
            <div className="transaction-review-section-heading">
              <h3>Suggested standardised record</h3>
              <Badge>{reviewCandidate.status === "confirmed" ? "MATCHED" : reviewCandidate.status.toUpperCase()}</Badge>
            </div>
            <div className="reconciliation-match-record-grid">
              <div><span>Record</span><strong>{reviewCandidate.recordCode}</strong></div>
              <div><span>Category</span><strong>{reviewCandidate.category.replace(/_/g, " ")}</strong></div>
              <div><span>Reference</span><strong>{reviewCandidate.reference || "—"}</strong></div>
              <div><span>Party</span><strong>{reviewCandidate.party || "—"}</strong></div>
              <div><span>Record amount</span><strong>{money(reviewCandidate.amount, reviewCandidate.currency)}</strong></div>
              <div><span>Difference</span><strong>{money(reviewCandidate.amountDelta, reviewCandidate.currency)}</strong></div>
              <div className="reconciliation-match-record-wide"><span>Match evidence</span><strong>{matchReasonText(reviewCandidate.reasons, "Suggested match")}</strong></div>
            </div>
            <div className="reconciliation-review-links">
              <Link className="btn small" href={`${base}/records/${reviewCandidate.recordId}`}>View standardised record</Link>
              {reviewCandidate.documentId && <Link className="btn small" href={`${base}/documents/${reviewCandidate.documentId}`}>View original document</Link>}
            </div>
            {canReviewBankCandidate(reviewRow, reviewCandidate) && <>
              <MatchPaymentPreview admin={admin} currency={reviewRow.currency}
                preview={matchPreview?.candidateId === reviewCandidate.id ? matchPreview : undefined} />
              <div className="reconciliation-review-actions">
                {admin && <button className="btn primary" type="button"
                  disabled={busy || !!busyId || !isUnallocated(reviewRow) || matchPreview?.candidateId !== reviewCandidate.id || !matchPreview.preview?.canPost}
                  onClick={() => void decide(reviewCandidate, "confirm", true)}>Confirm and post payment</button>}
                <button className={admin ? "btn" : "btn primary"} type="button" disabled={busy || !!busyId || !isUnallocated(reviewRow)}
                  onClick={() => void decide(reviewCandidate, "confirm")}>{admin ? "Confirm match only" : "Confirm match"}</button>
                <button className="btn" type="button" disabled={busy || !!busyId} onClick={() => void decide(reviewCandidate, "reject")}>Reject match</button>
              </div>
            </>}
          </section>) : <section className="reconciliation-match-record">
            <div className="transaction-review-section-heading"><h3>No suggested standardised record</h3></div>
            <p className="reconciliation-review-empty-copy">This bank row is available for review, but no approved standardised record has been suggested yet.</p>
          </section>}

          {postedPayment?.lineId === reviewRow.id && <section className="transaction-review-section">
            <div className="transaction-review-section-heading"><h3>Posted payment journal</h3></div>
            <PaymentJournalTable lines={postedPayment.payment.lines} currency={reviewRow.currency} />
          </section>}
          {reviewRow.recordedDocumentId && <p>Original document <BankLineDocumentLink line={reviewRow} base={base} /></p>}
          <BankLineActions user={user} line={reviewRow} busy={busy || !!busyId} onBusyChange={setBusy}
            onLineLoaded={(line) => { setReviewRow(line); void refresh(); }} />

          {actionError && <p className="notice danger" role="alert">{actionError}</p>}
        </div>
      </Modal>
    )}

    {importFile && (
      <Modal title={importPreview ? "Review bank statement import" : "Map bank statement columns"} onClose={() => {
        if (busy) return;
        if (importPreview) setActionError("Choose Confirm import or Discard preview to close this review.");
        else setImportFile(null);
      }}>
        <div className="panel-body" style={{ maxHeight: "70vh", overflowY: "auto" }}>
          {!importPreview ? <>
            <p>Upload a CSV, Excel, or PDF statement once. Credits are separated into Money In and debits into Money Out.</p>
            <p><strong>File:</strong> {importFile.name}</p>
            <label style={{ display: "block", margin: "12px 0" }}>Bank account label
              <input value={accountRef} onChange={(event) => setAccountRef(event.target.value)} maxLength={64} placeholder="Main current account" style={{ display: "block", width: "100%", marginTop: 4 }} />
            </label>
            <label style={{ display: "block", margin: "12px 0" }}>Date format
              <select value={dateFormat} onChange={(event) => setDateFormat(event.target.value as typeof dateFormat)} style={{ display: "block", width: "100%", marginTop: 4 }}>
                <option value="">Choose date format</option><option value="iso">YYYY-MM-DD</option><option value="dmy">DD/MM/YYYY</option><option value="mdy">MM/DD/YYYY</option>
              </select>
            </label>
            <label style={{ display: "block", margin: "12px 0" }}>Default currency
              <input value={defaultCurrency} onChange={(event) => setDefaultCurrency(event.target.value.toUpperCase())} maxLength={3} placeholder="MYR" style={{ display: "block", width: "100px", marginTop: 4 }} />
            </label>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: 10 }}>
              {IMPORT_COLUMNS.map(({ key, label, required }) => {
                const availableHeaders = importHeaders.filter((header) => headerMatchesField(header, key));
                const selected = importMapping[key];
                const singleHeader = availableHeaders.length === 1 ? availableHeaders[0] : "";
                const displayValue = selected || singleHeader || (!required ? "Not mapped" : "Choose column");
                return <label key={key}>{label}{required ? " *" : " (optional)"}
                  {availableHeaders.length <= 1 ? <input value={displayValue} readOnly aria-label={`${label} detected column`} style={{ display: "block", width: "100%", marginTop: 4, background: "#f5f8fc" }} /> :
                    <select value={selected} onChange={(event) => setImportMapping((current) => ({ ...current, [key]: event.target.value }))} style={{ display: "block", width: "100%", marginTop: 4 }}>
                      <option value="">{required ? "Choose column" : "Not mapped"}</option>
                      {availableHeaders.map((header) => <option key={header} value={header} disabled={Object.entries(importMapping).some(([otherKey, value]) => otherKey !== key && value === header && !((key === "debit" || key === "credit") && (otherKey === "debit" || otherKey === "credit")))}>{header}</option>)}
                    </select>}
                </label>;
              })}
            </div>
            <div className="modal-actions" style={{ marginTop: 18 }}>
              <button className="btn" type="button" disabled={busy} onClick={() => setImportFile(null)}>Cancel</button>
              <button className="btn primary" type="button" disabled={busy || !accountRef.trim() || !dateFormat} onClick={() => void prepareImport()}>{busy ? "Reading statement…" : "Preview rows"}</button>
            </div>
          </> : <>
            <p>{importPreview.rowCount} new rows; {importPreview.duplicateRowsSkipped} duplicates skipped; {importPreview.needsReviewCount} rows need review. Confirming separates the rows into Money In and Money Out.</p>
            {importPreview.sampleRows.length > 0 && <div className="bank-import-preview-scroll"><table className="bank-import-preview-table"><thead><tr><th>Row</th><th>Date</th><th>Description</th><th>Debit</th><th>Credit</th><th>Currency</th><th>Goes to</th></tr></thead><tbody>
              {importPreview.sampleRows.map((row) => <tr key={row.sourceRow}><td>{row.sourceRow}</td><td>{formatDate(row.postedDate)}</td><td>{row.description || "—"}</td><td>{row.debit ?? "—"}</td><td>{row.credit ?? "—"}</td><td>{row.currency ?? "—"}</td><td>{row.direction === "money_in" ? "Money In" : "Money Out"}</td></tr>)}
            </tbody></table></div>}
            <div className="modal-actions" style={{ marginTop: 18 }}>
              <button className="btn" type="button" disabled={busy} onClick={() => void finishImport(false)}>Discard preview</button>
              <button className="btn primary" type="button" disabled={busy || !importPreview.canConfirm} onClick={() => void finishImport(true)}>{busy ? "Importing…" : "Confirm import"}</button>
            </div>
          </>}
        </div>
      </Modal>
    )}
  </div>;
}

/** The confirm step: the journal "Confirm and post payment" writes (admins), or who posts it (accountants). */
function MatchPaymentPreview({ admin, currency, preview }: { admin: boolean; currency: string | null; preview?: MatchPreview }) {
  if (!admin) {
    return <p className="reconciliation-review-empty-copy">After you confirm, the payment waits for a local admin to post it
      to the ledger. The line then shows &quot;{PAYMENT_WAITING_FOR_ADMIN}&quot;.</p>;
  }
  return <section className="transaction-review-section">
    <div className="transaction-review-section-heading"><h3>Payment journal</h3></div>
    {!preview?.preview && !preview?.error && <p role="status">Loading the payment journal…</p>}
    {preview?.error && <p className="notice danger" role="alert">{preview.error}</p>}
    {preview?.preview && !preview.preview.canPost && <p className="notice danger" role="alert">
      Cannot post this payment now: {preview.preview.blockedReason} You can still confirm the match only; the line then
      waits in &quot;Bank payments to post&quot;.</p>}
    {preview?.preview?.canPost && <>
      <p>&quot;Confirm and post payment&quot; saves the match and posts this journal on {preview.preview.journalDate} (period {preview.preview.periodCode}).</p>
      <PaymentJournalTable lines={preview.preview.lines} currency={currency} />
    </>}
  </section>;
}
