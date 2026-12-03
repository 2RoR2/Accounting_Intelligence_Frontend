"use client";
/**
 * Suggested expense account on the review page (AI_ASSIST). Shows which expense account this supplier's posted bills
 * used, how sure that is and why, next to what this bill posts to now. "Apply" makes it the supplier's default expense
 * account (the field on the contact page), which is what a scanned bill posts to. A person always clicks; nothing is
 * applied or posted automatically. Hidden when AI_ASSIST is off or there is nothing to suggest.
 */
import { useEffect, useState } from "react";
import { Check, Sparkles } from "lucide-react";
import {
  applyAccountSuggestion, getAccountSuggestions, type AccountSuggestions, type SuggestedAccount, type SuggestionConfidence,
} from "@/lib/api/account-suggestions.service";

const CONFIDENCE_TEXT: Record<SuggestionConfidence, string> = {
  high: "High confidence", medium: "Medium confidence", low: "Low confidence",
};
const SOURCE_TEXT = { supplier_default: "the supplier default", company_default: "the company default" } as const;

export const accountLabel = (account: { code: string; name: string }) => `${account.code} ${account.name}`;

export type SuggestionView =
  | { show: false }
  | {
    show: true; tone: "suggested" | "applied"; account: SuggestedAccount; chip: string; confidence: string;
    reason: string; moreReasons: string[]; note: string; applyLabel: string | null;
    alternatives: Array<{ account: SuggestedAccount; label: string; reason: string }>;
  };

/** What the panel shows for one server answer. Pure, so the states can be unit tested. */
export function suggestionView(result: AccountSuggestions | null | undefined, lineCount = 0): SuggestionView {
  if (!result || !result.suggestion || (result.status !== "suggested" && result.status !== "applied")) return { show: false };
  const account = result.suggestion;
  const supplier = result.supplier?.name ?? "this supplier";
  const applied = result.status === "applied";
  const current = result.currentAccount;
  const note = applied
    ? "This bill posts to this account."
    : `${current ? `Posts to ${accountLabel(current)} now (${SOURCE_TEXT[current.source]}). ` : ""}`
      + `Apply makes ${accountLabel(account)} ${supplier}'s default expense account, so this bill and its other unposted bills post there.`;
  const [reason = "", ...moreReasons] = account.reasons;
  return {
    show: true, tone: applied ? "applied" : "suggested", account, chip: `Suggested: ${accountLabel(account)}`,
    confidence: CONFIDENCE_TEXT[account.confidence] ?? account.confidence, reason, moreReasons, note,
    // A scanned bill posts to one expense account, so the suggestion always covers every line.
    applyLabel: applied ? null : lineCount > 1 ? `Apply to all ${lineCount} lines` : "Apply",
    alternatives: result.alternatives.map(entry => ({ account: entry, label: accountLabel(entry), reason: entry.reasons[0] ?? "" })),
  };
}

export function AccountSuggestionView({ view, busy, error, onApply }: {
  view: SuggestionView; busy: boolean; error: string; onApply: (account: SuggestedAccount) => void;
}) {
  if (!view.show) return null;
  return (
    <section className={`account-suggestion is-${view.tone}`} aria-label="Suggested expense account">
      <div className="account-suggestion-head">
        <span className="account-suggestion-chip"><Sparkles size={14} aria-hidden="true" /> {view.chip}</span>
        <span className={`account-suggestion-confidence is-${view.account.confidence}`}>{view.confidence}</span>
        {view.tone === "applied" && <span className="account-suggestion-applied"><Check size={14} aria-hidden="true" /> Applied</span>}
      </div>
      <p className="account-suggestion-reason">{view.reason}</p>
      {view.moreReasons.map(reason => <p key={reason} className="account-suggestion-reason is-more">{reason}</p>)}
      <p className="review-section-help">{view.note}</p>
      {view.applyLabel && <div className="account-suggestion-actions">
        <button type="button" className="btn primary" disabled={busy} onClick={() => onApply(view.account)}>{view.applyLabel}</button>
      </div>}
      {view.alternatives.length > 0 && <ul className="account-suggestion-alternatives" aria-label="Other accounts">
        {view.alternatives.map(({ account, label, reason }) => <li key={account.accountId}>
          <span><strong>{label}</strong>{reason && ` · ${reason}`}</span>
          {!account.isSupplierDefault && <button type="button" className="text-link" disabled={busy} onClick={() => onApply(account)}>Use instead</button>}
        </li>)}
      </ul>}
      {error && <p className="notice danger" role="alert">{error}</p>}
      <p className="account-suggestion-basis">Counted from your own posted bills. You decide: nothing changes until you apply, and nothing is posted.</p>
    </section>
  );
}

/** Loads the suggestion for this version of the document and applies one on request. */
export function AccountSuggestionPanel({ documentId, revision, lineCount, onApplied }: {
  documentId: string; revision: number; lineCount: number; onApplied: (message: string) => void;
}) {
  const [result, setResult] = useState<AccountSuggestions | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let current = true;
    setResult(null);
    setError("");
    // A failed read hides the panel: the suggestion is optional and the page works without it.
    getAccountSuggestions(documentId).then(value => { if (current) setResult(value); }, () => { if (current) setResult(null); });
    return () => { current = false; };
  }, [documentId, revision]);
  const apply = async (account: SuggestedAccount) => {
    setBusy(true);
    setError("");
    try {
      const next = await applyAccountSuggestion(documentId, account.accountId);
      setResult(next);
      onApplied(`${accountLabel(account)} is now ${next.supplier?.name ?? "the supplier"}'s default expense account.`);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The account could not be applied.");
    } finally {
      setBusy(false);
    }
  };
  return <AccountSuggestionView view={suggestionView(result, lineCount)} busy={busy} error={error} onApply={account => void apply(account)} />;
}
