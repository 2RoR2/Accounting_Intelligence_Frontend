"use client";

import { useState } from "react";
import { DataTable, Field, LoadingState, Modal, formatDate, money } from "@/components/common/ui";
import { useResource } from "@/features/common/hooks/use-resource";
import { ApiError } from "@/lib/api/client";
import { getPostingAccounts, getScannedPostPreview, postScannedRecord } from "@/lib/api/erp.service";
import { getChartAccounts } from "@/lib/api/ledger.service";
import { isUnknownOutcome } from "@/features/common/agents/supervision-logic";
import { paidFromAccounts, previewAccountReason, previewTotals } from "./posting-logic";

export function JournalPostingPreview({ recordId, canPost, receipt = false, onClose, onPosted }: {
  recordId: string;
  canPost: boolean;
  /** FE-02: a receipt is paid on the spot, so a person says which account the money left (LED-01). */
  receipt?: boolean;
  onClose: () => void;
  onPosted: () => void;
}) {
  const [paidFrom, setPaidFrom] = useState("");
  const load = async () => ({ ...(await getScannedPostPreview(recordId, paidFrom || undefined)), paidFrom });
  const { data, error, loading, refresh, setData } = useResource(load, `${recordId}:${paidFrom}`);
  const accounts = useResource(async () => receipt ? paidFromAccounts(await getChartAccounts(), await getPostingAccounts()) : [], `paid-from:${receipt}`);
  // While another account's journal loads, the one on screen is the old one: it can be read but not posted.
  const current = data?.paidFrom === paidFrom;
  const [posting, setPosting] = useState(false);
  const [postError, setPostError] = useState("");
  const [reloadState, setReloadState] = useState<"idle" | "loading" | "failed">("idle");
  const [previewNotice, setPreviewNotice] = useState("");
  const totals = data ? previewTotals(data) : undefined;
  // With no choice made, the server uses the company's saved account, or says in `problem` that there is none.
  const saved = receipt && current && !paidFrom && !!data?.lines.length && !data.problem;
  const ready = current && (!receipt || !!paidFrom || saved) && !!data?.planHash && !!totals?.balanced && !data.alreadyPosted && !data.problem && reloadState === "idle";

  async function reloadChangedPreview() {
    setReloadState("loading");
    setPreviewNotice("Reloading the journal preview…");
    try {
      const updated = await load();
      if (!updated.lines) throw new Error("No journal preview was returned.");
      setData(updated);
      setReloadState("idle");
      setPreviewNotice("Journal preview refreshed. Review it before posting.");
    } catch {
      setReloadState("failed");
      setPreviewNotice("Unable to refresh the journal preview. Reload it before posting.");
    }
  }

  async function post() {
    if (!data?.planHash || !ready || !canPost || posting) return;
    setPosting(true);
    setPostError("");
    try {
      await postScannedRecord(recordId, { expectedPlanHash: data.planHash, ...(receipt && paidFrom ? { paidFromAccountId: paidFrom } : {}) });
      onPosted();
    } catch (e) {
      // A lost answer may be a posted journal: the preview says whether it is, before anyone can post again.
      const unknown = isUnknownOutcome(e);
      setPostError(unknown ? "The answer did not arrive. Check below whether the journal is posted before you try again."
        : e instanceof Error ? e.message : "Unable to post this journal.");
      if (unknown || (e instanceof ApiError && e.status === 409)) await reloadChangedPreview();
    } finally {
      setPosting(false);
    }
  }

  return (
    <Modal title="Preview journal" onClose={onClose} closeDisabled={posting}>
      <div className="panel-body journal-preview-body">
        {!canPost && <p>A company admin posts approved documents.</p>}
        {receipt && !data?.alreadyPosted && <div className="agents-paid-from">
          <Field label={saved ? "Paid from" : "Paid from *"} hint={saved ? "The journal below uses the account saved in the settings. Choose another if the money left a different one." : "The cash, bank, card or director's account the money left."}>
            <select value={paidFrom} disabled={posting || !accounts.data?.length} onChange={(event) => { setPaidFrom(event.target.value); setPostError(""); setPreviewNotice(""); }}>
              <option value="">{saved ? "The account saved in the settings" : "Choose an account"}</option>
              {accounts.data?.map((account) => <option key={account.id} value={account.id}>{account.code} {account.name}</option>)}
            </select>
          </Field>
          {accounts.error && <p className="notice danger" role="alert">The accounts could not be loaded. <button className="text-link" type="button" onClick={() => void accounts.refresh()}>Try again</button></p>}
        </div>}
        {loading && <LoadingState />}
        {error && <>
          <p className="notice danger" role="alert">{error}</p>
          <button className="btn" type="button" onClick={() => void refresh()}>Retry preview</button>
        </>}
        {previewNotice && <p role="status">{previewNotice}</p>}
        {reloadState === "failed" && <button className="btn" type="button" onClick={() => void reloadChangedPreview()}>Reload preview</button>}
        {data && totals && reloadState === "idle" && <>
          <p>Journal date {formatDate(data.journalDate)}</p>
          {data.lines.length > 0 && <DataTable
            rows={data.lines.map((line, index) => ({ ...line, index }))}
            rowKey={(line) => String(line.index)}
            columns={[
              { label: "Account", render: (line) => {
                const reason = previewAccountReason(line);
                return <>{line.code} {line.name}{reason && <> · {reason}</>}</>;
              } },
              { label: "Description", render: (line) => line.description },
              { label: "Debit", render: (line) => money(line.debit) },
              { label: "Credit", render: (line) => money(line.credit) },
            ]}
          />}
          <dl className="detail-list">
            <div><dt>Total debit</dt><dd>{money(totals.debit)}</dd></div>
            <div><dt>Total credit</dt><dd>{money(totals.credit)}</dd></div>
          </dl>
          <p className={totals.balanced ? "notice success" : "notice danger"}>{totals.balanced ? "Balanced" : "Not balanced"}</p>
          {data.alreadyPosted && <p>This journal is already posted.</p>}
          {data.previouslyReversed && <p>Previously reversed - posting creates a new journal</p>}
          {data.problem && !(receipt && !paidFrom && data.problem.startsWith("Choose the account")) && <p className="notice danger" role="alert">{data.problem}</p>}
        </>}
        {postError && <p className="notice danger" role="alert">{postError}</p>}
        {canPost && <div className="modal-actions">
          <button type="button" className="btn primary" disabled={!ready || posting} onClick={() => void post()}>
            {posting ? "Posting…" : !current && !error ? "Loading…" : "Post"}
          </button>
        </div>}
      </div>
    </Modal>
  );
}
