"use client";
import { currencyCode, formatDate, formatMoney, formatNumber } from "@/lib/format";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { PAGE_PURPOSE, otherPageHref } from "@/lib/page-purpose";
import { useSearchParams } from "next/navigation";
import { Trash2 } from "lucide-react";
import { BankAnomalyChart } from "@/features/common/money/bank-anomaly-chart";
import { BankLineActions, BankLineDocumentLink, bankLineMoney } from "./bank-line-actions";
import { TracePanel } from "@/features/common/trace/trace-panel";
import { BANK_MATCH_LABELS, bankLineStatusLabel, bankMatchStatus, canReviewBankCandidate, initialBankCandidateId, isUnallocated } from "./allocation-logic";
import type { User } from "@/types";
import type {
  BankMoneyTransactionDetail,
  BankTransactionAnomalyStatus,
  MatchStatus,
  MoneyDirection,
} from "@/types/money";
import { useResource } from "@/features/common/hooks/use-resource";
import {
  decideMatch,
  discardBankImportPreview,
  confirmBankImport,
  getCashSummary,
  getMoneyTransactionDetail,
  getMoneyTransactions,
  getCodingAccounts,
  getCodingCostCentres,
  codeBankTransaction,
  clearBankTransactionCoding,
  searchMatchRecords,
  createManualMatchCandidate,
  ignoreBankTransaction,
  previewBankImport,
  type BankImportPreview,
} from "@/lib/api/money.service";
import { decimalDisplay as money } from "@/lib/api/document-contract";
import {
  Badge,
  DataTable,
  ErrorState,
  LoadingState,
  Modal,
  PageHeader,
  Panel,
  SearchInput,
} from "@/components/common/ui";
import { matchReasonText } from "./match-reasons";
import { LIST_PAGE_SIZES, sortDate, sortNumber } from "@/components/common/ui/data-table-model";
import { bankTotals, sumDecimals } from "./bank-totals";

type ImportColumn = "posted_date" | "value_date" | "description" | "reference" | "debit" | "credit" | "currency";
const IMPORT_COLUMNS: Array<{ key: ImportColumn; label: string; required: boolean }> = [
  { key: "posted_date", label: "Posted date", required: true },
  { key: "value_date", label: "Value date", required: false },
  { key: "description", label: "Description", required: true },
  { key: "reference", label: "Reference", required: false },
  { key: "debit", label: "Debit (Money Out)", required: true },
  { key: "credit", label: "Credit (Money In)", required: true },
  { key: "currency", label: "Currency", required: false },
];

type AmountReviewFilter = BankTransactionAnomalyStatus | "not_checked" | "";

function amountReviewLabel(status: BankTransactionAnomalyStatus | null | undefined): string {
  if (status === "anomaly") return "Flagged for review";
  if (status === "normal") return "No amount alert";
  if (status === "insufficient_baseline") return "Needs more history";
  return "Not assessed";
}

export function MoneyFlowPage({
  user,
  direction,
}: {
  user: User;
  direction: MoneyDirection;
}) {
  const base = user.role === "LOCAL_ADMIN" ? "/company" : "/workspace";
  const canManageBankLine = user.role === "LOCAL_ADMIN" || user.role === "ACCOUNTANT";
  const [search, setSearch] = useState("");
  const [month, setMonth] = useState("");
  const [statusFilter, setStatusFilter] = useState<MatchStatus | "">("");
  const [amountReviewFilter, setAmountReviewFilter] = useState<AmountReviewFilter>("");
  const [detail, setDetail] = useState<BankMoneyTransactionDetail | null>(null);
  const [selectedCandidateId, setSelectedCandidateId] = useState("");
  const selectedCandidate = detail?.candidates?.find((candidate) => candidate.id === selectedCandidateId);
  const [decisionReason, setDecisionReason] = useState("");
  const [detailLoading, setDetailLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [actionError, setActionError] = useState("");
  const [codingAccounts, setCodingAccounts] = useState<Array<{ id: string; code: string; name: string }>>([]);
  const [costCentres, setCostCentres] = useState<Array<{ id: string; code: string; name: string }>>([]);
  const [selectedAccountId, setSelectedAccountId] = useState("");
  const [selectedCostCentreId, setSelectedCostCentreId] = useState("");
  const [matchSearch, setMatchSearch] = useState("");
  const [matchResults, setMatchResults] = useState<Array<{ recordId: string; recordCode: string; party: string | null; reference: string | null; currency: string | null; totalAmount: string | null; allocatedAmount: string; remainingAmount: string }>>([]);
  const [refreshKey, setRefreshKey] = useState(0);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importHeaders] = useState<string[]>([]);
  const [importMapping, setImportMapping] = useState<Record<ImportColumn, string>>({
    posted_date: "", value_date: "", description: "", reference: "", debit: "", credit: "", currency: "",
  });
  const [accountRef, setAccountRef] = useState("");
  const [dateFormat, setDateFormat] = useState<"" | "iso" | "dmy" | "mdy">("");
  const [defaultCurrency, setDefaultCurrency] = useState("MYR");
  const [importPreview, setImportPreview] = useState<BankImportPreview | null>(null);
  const autoOpenedTransaction = useRef("");
  const searchParams = useSearchParams();

  const { data: rows, error, loading, refresh } = useResource(
    () => getMoneyTransactions(user, direction),
    `${user.id}:${direction}:${refreshKey}`,
  );
  const { data: summary } = useResource(
    () => getCashSummary(user),
    `${user.id}:cash:${refreshKey}`,
  );

  const reload = () => setRefreshKey((k) => k + 1);
  const updateDetail = (updated: BankMoneyTransactionDetail) => {
    setDetail(updated);
    setSelectedCandidateId(initialBankCandidateId(updated));
    reload();
  };

  const openDetail = useCallback(async (id: string) => {
    setActionError("");
    setDecisionReason("");
    setDetailLoading(true);
    try {
      const d = await getMoneyTransactionDetail(user, id);
      setDetail(d ?? null);
      setSelectedAccountId(d?.accountId ?? "");
      setSelectedCostCentreId(d?.costCentreId ?? "");
      setSelectedCandidateId(initialBankCandidateId(d));
      setMatchSearch(""); setMatchResults([]);
      if (!codingAccounts.length) {
        const [accounts, centres] = await Promise.all([getCodingAccounts(), getCodingCostCentres()]);
        setCodingAccounts(accounts);
        setCostCentres(centres);
      }
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Unable to load the bank row.");
    } finally {
      setDetailLoading(false);
    }
  }, [codingAccounts.length, user]);

  useEffect(() => {
    const transactionId = searchParams.get("transaction");
    if (!transactionId || !rows || autoOpenedTransaction.current === transactionId) return;
    if (rows.some((row) => row.id === transactionId)) {
      autoOpenedTransaction.current = transactionId;
      void openDetail(transactionId);
    }
  }, [openDetail, rows, searchParams]);

  const onCode = async () => {
    if (!detail || !selectedAccountId) return;
    setBusy(true);
    setActionError("");
    try {
      await codeBankTransaction(user, detail.id, { accountId: selectedAccountId, costCentreId: selectedCostCentreId || undefined });
      const updated = await getMoneyTransactionDetail(user, detail.id);
      setDetail(updated ?? detail);
      setNotice("Transaction coded and saved.");
      reload();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Unable to save the transaction code.");
    } finally {
      setBusy(false);
    }
  };

  const onClearCode = async () => {
    if (!detail) return;
    setBusy(true);
    setActionError("");
    try {
      await clearBankTransactionCoding(user, detail.id);
      const updated = await getMoneyTransactionDetail(user, detail.id);
      setDetail(updated ?? detail);
      setSelectedAccountId("");
      setSelectedCostCentreId("");
      setNotice("Coding cleared.");
      reload();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Unable to clear the coding.");
    } finally {
      setBusy(false);
    }
  };

  const onSearchMatches = async () => {
    if (!detail) return;
    try { setMatchResults(await searchMatchRecords(detail.id, matchSearch)); }
    catch (error) { setActionError(error instanceof Error ? error.message : "Unable to search approved records."); }
  };
  const onSelectManualMatch = async (recordId: string) => {
    if (!detail) return;
    setBusy(true); setActionError("");
    try {
      const created = await createManualMatchCandidate(detail.id, recordId);
      const updated = await getMoneyTransactionDetail(user, detail.id);
      if (!updated) throw new Error("Unable to reload the selected record.");
      updateDetail(updated);
      if (updated.candidates?.some((candidate) => candidate.id === created.id)) setSelectedCandidateId(created.id);
      setNotice("Approved record selected. Confirm the match to save it.");
    }
    catch (error) { setActionError(error instanceof Error ? error.message : "Unable to select the approved record."); }
    finally { setBusy(false); }
  };

  const onDecide = async (decision: "confirm" | "reject") => {
    if (busy || !detail || !selectedCandidate || !canReviewBankCandidate(detail, selectedCandidate)) return;
    if (decision === "confirm" && !isUnallocated(detail)) return;
    if (decision === "reject" && !decisionReason.trim()) {
      setActionError("Enter a reason before rejecting a proposed match.");
      return;
    }
    setBusy(true);
    setActionError("");
    try {
      await decideMatch(user, selectedCandidate.id, decision, selectedCandidate.revision, decisionReason);
      const updated = await getMoneyTransactionDetail(user, detail.id).catch(() => undefined);
      setDecisionReason("");
      setNotice(decision === "confirm" ? "Match confirmed." : "Match rejected.");
      if (updated) {
        updateDetail(updated);
      } else {
        // The decision is saved; keep the dialog open so the next step (posting the payment) is not lost.
        setActionError("The decision was saved, but these details could not be refreshed. Close and reopen the transaction to continue.");
        reload();
      }
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "The reconciliation decision was not saved.");
    } finally {
      setBusy(false);
    }
  };

  const onDelete = async (id: string) => {
    setBusy(true);
    setActionError("");
    try {
      const ok = await ignoreBankTransaction(user, id);
      if (!ok) throw new Error("The bank row was not marked as ignored.");
      setNotice("Bank row ignored. Its imported evidence is retained.");
      setDetail(null);
      reload();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Unable to ignore the bank row.");
    } finally {
      setBusy(false);
    }
  };

  const prepareImport = async () => {
    if (!importFile || !dateFormat || !accountRef.trim()) return;
    setBusy(true);
    setActionError("");
    try {
      const mapping = Object.fromEntries(Object.entries(importMapping).filter(([, header]) => header)) as Record<string, string>;
      const preview = await previewBankImport(user, importFile, accountRef.trim(), mapping, dateFormat, defaultCurrency);
      setImportPreview(preview);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Unable to preview the bank statement.");
    } finally {
      setBusy(false);
    }
  };

  const finishImport = async (confirm: boolean) => {
    if (!importPreview) return;
    setBusy(true);
    setActionError("");
    try {
      if (confirm) {
        const result = await confirmBankImport(user, importPreview.importId);
        setNotice(`Imported ${result.rowCount} bank rows. ${result.candidatesProposed} exact match candidates need review.`);
      } else {
        await discardBankImportPreview(user, importPreview.importId);
        setNotice("Bank import preview discarded. No rows were imported, and the discarded import stays on record.");
      }
      setImportFile(null);
      setImportPreview(null);
      reload();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Unable to complete the bank import.");
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <LoadingState />;
  if (error || !rows) return <ErrorState message={error} retry={refresh} />;

  const q = search.toLowerCase();
  const matchingRows = rows.filter((r) => {
    const searchable = [
      r.description,
      r.reference ?? "",
      r.relatedRecordCode ?? "",
      r.relatedDocumentCode ?? "",
      r.recordedDocumentNumber ?? "",
      r.bankAccountRef ?? "",
      r.postedDate,
      String(r.amount),
    ]
      .join(" ")
      .toLowerCase();
    if (q && !searchable.includes(q)) return false;
    if (statusFilter && bankMatchStatus(r) !== statusFilter) return false;
    if (month && !r.postedDate.startsWith(month)) return false;
    return true;
  });
  const filtered = matchingRows.filter((r) => {
    if (amountReviewFilter === "not_checked") return !r.anomaly;
    return !amountReviewFilter || r.anomaly?.status === amountReviewFilter;
  });
  const matched = filtered.filter((r) => bankMatchStatus(r) === "matched").length;
  const anomalyCount = matchingRows.filter((r) => r.anomaly?.status === "anomaly").length;
  const insufficientBaselineCount = matchingRows.filter((r) => r.anomaly?.status === "insufficient_baseline").length;
  const notCheckedCount = matchingRows.filter((r) => !r.anomaly).length;
  // UI-11: one line per currency, from the company's cash summary and the rows now shown, added exactly.
  const shownTotals = new Map(filtered.length ? bankTotals(filtered).map((total) => [total.currency, direction === "money_in" ? total.moneyIn : total.moneyOut]) : []);
  const cash = new Map((summary?.currencies ?? []).map((item) => [currencyCode(item.currency), item]));
  const summaryCurrencies = [...new Set([...cash.keys(), ...shownTotals.keys()])];
  const mixed = summaryCurrencies.length > 1;
  const amountText = (value: string | undefined, currency: string) => formatMoney(value, { currency, mixed });

  const canMatchSingle = !!detail && canManageBankLine && !detail.recordedDocumentId && isUnallocated(detail) &&
    detail.status !== "matched" && detail.status !== "ignored";
  const title = direction === "money_in" ? "Money In" : "Money Out";
  // Audit R4: this page lists what came in or went out; matching and reconciling happen on Reconciliation.
  const purpose = direction === "money_in" ? "moneyIn" : "moneyOut";
  const description = PAGE_PURPOSE[purpose].description;

  return (
    <>
      <PageHeader
        title={title}
        description={description}
        actions={<Link className="btn" href={otherPageHref(base, purpose)}>{PAGE_PURPOSE[purpose].other.label}</Link>}
      />

      {notice && (
        <div className="notice success" role="status">{notice}</div>
      )}

      {actionError && !detail && !importFile && <p role="alert" className="notice danger">{actionError}</p>}

      <Panel className="money-summary">
        {summaryCurrencies.length ? <table className="money-summary-table">
          <thead><tr><th scope="col">Currency</th><th scope="col">Money In</th><th scope="col">Money Out</th><th scope="col">Net movement</th><th scope="col">Total of rows shown</th></tr></thead>
          <tbody>{summaryCurrencies.map((currency) => {
            const item = cash.get(currency);
            return <tr key={currency}>
              <th scope="row">{currency}</th>
              <td data-label="Money In">{amountText(item?.moneyIn, currency)}</td>
              <td data-label="Money Out">{amountText(item?.moneyOut, currency)}</td>
              <td data-label="Net movement">{amountText(item ? sumDecimals([item.moneyIn, `-${item.moneyOut}`]) : undefined, currency)}</td>
              <td data-label="Total of rows shown">{amountText(shownTotals.get(currency), currency)}</td>
            </tr>;
          })}</tbody>
        </table> : null}
        <p className="money-summary-note">{summaryCurrencies.length
          ? "Cash movement only; this is not a profit and loss statement."
          : rows.length ? "Cash summary is unavailable for the bank rows shown." : "No imported bank transactions yet."}</p>
      </Panel>

      <Panel>
        <div className="money-filters">
          <SearchInput value={search} onChange={setSearch} placeholder="Description, reference, bank, record…" />
          <input aria-label="Month" type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
          <select aria-label="Verification" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as MatchStatus | "")}>
            {(["", "matched", "partially_matched", "proposed", "unmatched", "ignored"] as const).map((value) => <option key={value || "all"} value={value}>{value ? BANK_MATCH_LABELS[value] : "All statuses"}</option>)}
          </select>
          <select aria-label="Amount review" value={amountReviewFilter} onChange={(event) => setAmountReviewFilter(event.target.value as AmountReviewFilter)}>
            <option value="">All amount checks</option>
            <option value="anomaly">Flagged for review</option>
            <option value="normal">No amount alert</option>
            <option value="insufficient_baseline">Needs more history</option>
            <option value="not_checked">Not assessed</option>
          </select>
          {(search || month || statusFilter || amountReviewFilter) && (
            <button className="btn small" type="button" onClick={() => { setSearch(""); setMonth(""); setStatusFilter(""); setAmountReviewFilter(""); }}>Clear filters</button>
          )}
        </div>
        <div className="money-flow-review-summary" role="status" aria-label="Amount review summary">
          <span className="money-flow-review-summary-count">
            Showing <strong>{filtered.length}</strong> of <strong>{rows.length}</strong> bank rows · <strong>{matched}</strong> verified
          </span>
          <span className={`money-flow-review-chip${anomalyCount > 0 ? " money-flow-review-chip-flagged" : ""}`}>
            <strong>{anomalyCount}</strong> flagged for review
          </span>
          <span className={`money-flow-review-chip${insufficientBaselineCount > 0 ? " money-flow-review-chip-history" : ""}`}>
            <strong>{insufficientBaselineCount}</strong> need more history
          </span>
          {notCheckedCount > 0 && (
            <span className="money-flow-review-chip">
              <strong>{notCheckedCount}</strong> not assessed
            </span>
          )}
          {month && <span className="money-flow-review-summary-note">Month uses bank row date</span>}
        </div>
        <DataTable
          rows={filtered}
          rowKey={(r) => r.id}
          pageSizes={LIST_PAGE_SIZES}
          className="money-lines"
          emptyMessage={rows.length
            ? "No bank transactions match these filters. Clear a filter to see more transactions."
            : "No bank transactions yet. Import a statement to see transactions here."}
          columns={[
            { label: "Date", className: "max-sm:hidden", sortValue: (r) => sortDate(r.postedDate), render: (r) => formatDate(r.postedDate) },
            {
              label: "Description",
              className: "money-desc",
              sortValue: (r) => r.description,
              render: (r) => <>
                <strong>{r.description}</strong>
                <small>{r.reference || "No reference"} · {r.bankAccountRef || "No bank account"}</small>
                <small className="sm:hidden">{formatDate(r.postedDate)} · {r.status === "needs_review" ? BANK_MATCH_LABELS[bankMatchStatus(r)] : bankLineStatusLabel(r)}{r.anomaly?.status === "anomaly" ? " · Flagged for review" : ""}</small>
              </>,
            },
            {
              label: "Amount",
              align: "right",
              sortValue: (r) => sortNumber(r.amount),
              render: (r) => <strong>{money(r.amount, r.currency)}</strong>,
            },
            {
              label: "Status",
              className: "money-status max-sm:hidden",
              render: (r) => <>
                <Badge>{r.status === "needs_review" ? BANK_MATCH_LABELS[bankMatchStatus(r)] : bankLineStatusLabel(r)}</Badge>
                {r.paymentPosted && <> <Badge>Payment posted</Badge></>}
                <small>{r.codingDecision ? "Coded" : "Uncoded"}</small>
              </>,
            },
            {
              label: "Amount review",
              className: "max-sm:hidden",
              render: (r) => (
                <span title={r.anomaly?.reason || "No amount assessment is available for this row."}>
                  <Badge>{amountReviewLabel(r.anomaly?.status)}</Badge>
                </span>
              ),
            },
            {
              label: "Record · document",
              className: "max-sm:hidden",
              render: (r) => <>
                {r.relatedRecordId
                  ? <Link href={`${base}/records/${r.relatedRecordId}`}>{r.relatedRecordCode || "Record"}</Link>
                  : r.relatedRecordCode || "—"}
                <small><BankLineDocumentLink line={r} base={base} /></small>
              </>,
            },
            {
              label: "Action",
              render: (r) => (
                <button className="btn small" type="button" onClick={() => void openDetail(r.id)}>Review</button>
              ),
            },
          ]}
        />
      </Panel>

      {importFile && (
        <Modal title={importPreview ? "Review bank statement import" : "Map bank statement columns"} onClose={() => {
          if (busy) return;
          if (importPreview) setActionError("Choose Confirm import or Discard preview to close this review.");
          else setImportFile(null);
        }}>
          <div className="panel-body" style={{ maxHeight: "70vh", overflowY: "auto" }}>
            {!importPreview ? <>
              <p>CSV only. Check the column mapping and choose the date format used by this statement. The account label should be a name such as “Main current account”, not an account number.</p>
              <p><strong>File:</strong> {importFile.name}</p>
              <label style={{ display: "block", margin: "12px 0" }}>Bank account label
                <input value={accountRef} onChange={(event) => setAccountRef(event.target.value)} maxLength={64} placeholder="Main current account" style={{ display: "block", width: "100%", marginTop: 4 }} />
              </label>
              <label style={{ display: "block", margin: "12px 0" }}>Date format
                <select value={dateFormat} onChange={(event) => setDateFormat(event.target.value as typeof dateFormat)} style={{ display: "block", width: "100%", marginTop: 4 }}>
                  <option value="">Choose date format</option><option value="iso">YYYY-MM-DD</option><option value="dmy">DD/MM/YYYY</option><option value="mdy">MM/DD/YYYY</option>
                </select>
              </label>
              <label style={{ display: "block", margin: "12px 0" }}>Default currency (used when the CSV has no currency column)
                <input value={defaultCurrency} onChange={(event) => setDefaultCurrency(event.target.value.toUpperCase())} maxLength={3} placeholder="MYR" style={{ display: "block", width: "100px", marginTop: 4 }} />
              </label>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: 10 }}>
                {IMPORT_COLUMNS.map(({ key, label, required }) => <label key={key}>{label}{required ? " *" : " (optional)"}
                  <select value={importMapping[key]} onChange={(event) => setImportMapping((current) => ({ ...current, [key]: event.target.value }))} style={{ display: "block", width: "100%", marginTop: 4 }}>
                    <option value="">{required ? "Choose column" : "Not mapped"}</option>
                    {importHeaders.map((header) => <option key={header} value={header}>{header}</option>)}
                  </select>
                </label>)}
              </div>
              <div className="modal-actions" style={{ marginTop: 18 }}>
                <button className="btn" type="button" disabled={busy} onClick={() => setImportFile(null)}>Cancel</button>
                <button className="btn primary" type="button" disabled={busy || !accountRef.trim() || !dateFormat || IMPORT_COLUMNS.some(({ key, required }) => required && !importMapping[key])} onClick={() => void prepareImport()}>{busy ? "Reading statement…" : "Preview rows"}</button>
              </div>
            </> : <>
              <p>{importPreview.rowCount} new rows; {importPreview.duplicateRowsSkipped} duplicates skipped; {importPreview.needsReviewCount} rows need review. Confirming imports the rows and proposes only exact candidate matches.</p>
              {importPreview.sampleRows.length > 0 && <div className="bank-import-preview-scroll"><table className="bank-import-preview-table"><thead><tr><th>Row</th><th>Date</th><th>Description</th><th>Debit</th><th>Credit</th><th>Currency</th><th>Import state</th></tr></thead><tbody>
                {importPreview.sampleRows.map((row) => <tr key={row.sourceRow}><td>{row.sourceRow}</td><td>{row.postedDate ?? "—"}</td><td>{row.description || "—"}</td><td>{row.debit ?? "—"}</td><td>{row.credit ?? "—"}</td><td>{row.currency ?? "—"}</td><td>{row.status === "needs_review" ? `Needs review: ${row.reviewReasons.join(", ")}` : row.direction === "money_in" ? "Money In" : "Money Out"}</td></tr>)}
              </tbody></table></div>}
              <div className="modal-actions" style={{ marginTop: 18 }}>
                <button className="btn" type="button" disabled={busy} onClick={() => void finishImport(false)}>Discard preview</button>
                <button className="btn primary" type="button" disabled={busy || !importPreview.canConfirm} onClick={() => void finishImport(true)}>{busy ? "Saving…" : "Confirm import"}</button>
              </div>
            </>}
            {actionError && <p role="alert" className="notice danger" style={{ marginTop: 12 }}>{actionError}</p>}
          </div>
        </Modal>
      )}

      {detail && (
        <Modal key={detail.id} title={detail.description} onClose={() => setDetail(null)} closeDisabled={busy}>
          <div
            className="panel-body"
            style={{ maxHeight: "70vh", overflowY: "auto", paddingBottom: 24 }}
          >
            {detailLoading && <LoadingState />}
            <p style={{ marginBottom: 12, color: "var(--muted)" }}>
              Bank statement row. Compare it with the related standardised record, then confirm or reject.
            </p>
            <div className="detail-list">
              <div>
                <span>Date</span>
                <strong>{detail.postedDate}</strong>
              </div>
              <div>
                <span>Direction</span>
                <strong>{detail.direction === "money_in" ? "Money In (credit)" : "Money Out (debit)"}</strong>
              </div>
              <div>
                <span>Amount</span>
                <strong>{detail.amount ? bankLineMoney(detail.amount, detail.currency) : "Not provided"}</strong>
              </div>
              <div>
                <span>Reference</span>
                <strong>{detail.reference || "—"}</strong>
              </div>
              <div>
                <span>Bank account</span>
                <strong>{detail.bankAccountRef || "—"}</strong>
              </div>
              <div>
                <span>Verification</span>
                <Badge>{detail.status === "needs_review" ? BANK_MATCH_LABELS[bankMatchStatus(detail)] : bankLineStatusLabel(detail)}</Badge>
              </div>
              <div>
                <span>Related record</span>
                <strong>{detail.relatedRecordCode || "Not matched yet"}</strong>
              </div>
              <div>
                <span>Original document</span>
                <strong><BankLineDocumentLink line={detail} base={base} /></strong>
              </div>
            </div>

            {detail.anomaly && (
              <BankAnomalyChart anomaly={detail.anomaly} direction={detail.direction} />
            )}

            <BankLineActions user={user} line={detail} busy={busy} onBusyChange={setBusy} onLineLoaded={updateDetail} />

            <section className="transaction-review-section">
              <div className="transaction-review-section-heading"><h3>Code transaction</h3><span>{detail.codingDecision ? "Coding confirmed" : "Ledger posting remains separate"}</span></div>
              <p style={{ marginTop: 0, color: "var(--muted)" }}>Save the account classification for this bank row. This records the decision; it does not post a ledger journal.</p>
              <label style={{ display: "block", fontWeight: 600 }}>Chart of Accounts code
                <select value={selectedAccountId} onChange={(event) => setSelectedAccountId(event.target.value)} style={{ display: "block", width: "100%", marginTop: 4 }}>
                  <option value="">Choose an account</option>
                  {codingAccounts.map((account) => <option key={account.id} value={account.id}>{account.code} · {account.name}</option>)}
                </select>
              </label>
              <label style={{ display: "block", fontWeight: 600, marginTop: 10 }}>Cost centre (optional)
                <select value={selectedCostCentreId} onChange={(event) => setSelectedCostCentreId(event.target.value)} style={{ display: "block", width: "100%", marginTop: 4 }}>
                  <option value="">No cost centre</option>
                  {costCentres.map((centre) => <option key={centre.id} value={centre.id}>{centre.code} · {centre.name}</option>)}
                </select>
              </label>
              <button className="btn primary" type="button" disabled={busy || !selectedAccountId} onClick={() => void onCode()} style={{ marginTop: 12 }}>Save code</button>
              {detail.codingDecision && <button className="btn" type="button" disabled={busy} onClick={() => void onClearCode()} style={{ marginTop: 12, marginLeft: 8 }}>Clear coding</button>}
              <p style={{ color: "var(--muted)", marginBottom: 0 }}>Status: <strong>{detail.codingDecision ? "Coded" : "Uncoded"}</strong></p>
            </section>

            {(detail.candidates?.length ?? 0) > 0 && <div style={{ marginTop: 14 }}>
              <label style={{ display: "block", fontWeight: 600 }}>Reconciliation candidate
                <select value={selectedCandidateId} onChange={(event) => setSelectedCandidateId(event.target.value)} style={{ display: "block", width: "100%", marginTop: 4 }}>
                  {detail.candidates?.map((candidate) => <option key={candidate.id} value={candidate.id}>
                    {candidate.recordCode} — {candidate.category.replace(/_/g, " ")} — {candidate.amount == null ? "amount unavailable" : candidate.currency ? formatMoney(candidate.amount, { currency: candidate.currency }) : `${formatNumber(candidate.amount, { fractionDigits: 2 })} (unknown currency)`} ({candidate.status})
                  </option>)}
                </select>
              </label>
              {selectedCandidate && <div className="detail-list" style={{ marginTop: 10 }}>
                <div><span>Record reference</span><strong>{selectedCandidate.reference ?? "—"}</strong></div>
                <div><span>Party</span><strong>{selectedCandidate.party ?? "—"}</strong></div>
                <div><span>Candidate amount</span><strong>{money(selectedCandidate.amount, selectedCandidate.currency)}</strong></div>
                <div><span>Amount difference</span><strong>{money(selectedCandidate.amountDelta, selectedCandidate.currency)}</strong></div>
                <div><span>Match evidence</span><strong>{matchReasonText(selectedCandidate.reasons, "No reason supplied")}</strong></div>
                {selectedCandidate.dateDeltaDays !== null && <div><span>Date difference</span><strong>{selectedCandidate.dateDeltaDays} days</strong></div>}
              </div>}
            </div>}

            {canMatchSingle && <section className="transaction-review-section">
              <div className="transaction-review-section-heading"><h3>Match existing</h3><span>Approved records only</span></div>
              <p style={{ marginTop: 0, color: "var(--muted)" }}>Search approved standardised records by invoice/reference or counterparty. Remaining amount is shown when prior allocations exist.</p>
              <div className="transaction-match-search"><input aria-label="Search for a single approved record" value={matchSearch} onChange={(e) => setMatchSearch(e.target.value)} placeholder="INV1042 or Harbour Design" /><button className="btn" type="button" disabled={busy} onClick={() => void onSearchMatches()}>Search</button></div>
              {matchResults.map((record) => <div key={record.recordId} className="detail-list" style={{ marginTop: 10, borderTop: "1px solid var(--line)", paddingTop: 8 }}><div><span>Record</span><strong>{record.recordCode}</strong></div><div><span>Party</span><strong>{record.party || "—"}</strong></div><div><span>Total / remaining</span><strong>{formatMoney(record.totalAmount || null, { currency: record.currency })} / {formatMoney(record.remainingAmount, { currency: record.currency })}</strong></div><button className="btn small" type="button" disabled={busy || Number(record.remainingAmount) <= 0} onClick={() => void onSelectManualMatch(record.recordId)}>Select record</button></div>)}
            </section>}

            <label style={{ display: "block", marginTop: 14 }}>Decision note{selectedCandidateId ? " (required when rejecting)" : ""}
              <textarea value={decisionReason} onChange={(event) => setDecisionReason(event.target.value)} maxLength={2000} rows={3} style={{ display: "block", width: "100%", marginTop: 4 }} placeholder="Explain the review decision" />
            </label>
            {actionError && <p role="alert" className="notice danger">{actionError}</p>}

            <div style={{ display: "flex", gap: 8, marginTop: 16, flexWrap: "wrap" }}>
              <button
                className="btn primary"
                type="button"
                disabled={busy || !canMatchSingle || !canReviewBankCandidate(detail, selectedCandidate)}
                onClick={() => void onDecide("confirm")}
              >
                Confirm match
              </button>
              <button
                className="btn"
                type="button"
                disabled={busy || !canReviewBankCandidate(detail, selectedCandidate) || !decisionReason.trim()}
                onClick={() => void onDecide("reject")}
              >
                Reject
              </button>
              <button
                className="btn"
                type="button"
                disabled={busy || !(detail.status === "imported" || detail.status === "needs_review")}
                onClick={() => void onDelete(detail.id)}
                style={{ marginLeft: "auto", color: "#b42318" }}
              >
                <Trash2 size={14} /> Ignore row
              </button>
            </div>
            {detail.status === "matched" && <TracePanel base={base} type="bank-transaction" id={detail.id} />}
          </div>
        </Modal>
      )}
    </>
  );
}
