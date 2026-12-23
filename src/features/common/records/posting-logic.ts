import { amountInCents, decimalAmount } from "@/features/common/erp/document-logic";
import type { JournalPreview, PostingAccount } from "@/lib/api/erp.service";
import type { ChartAccount } from "@/lib/api/ledger.service";

export function previewAccountReason(line: Pick<JournalPreview["lines"][number], "reason" | "description">) {
  return line.reason?.trim() || line.description.match(/\((supplier default)\)$/i)?.[1];
}

export function previewTotals(preview: Pick<JournalPreview, "totalDebit" | "totalCredit" | "balanced">) {
  const debit = amountInCents(preview.totalDebit);
  const credit = amountInCents(preview.totalCredit);
  return {
    debit: decimalAmount(debit),
    credit: decimalAmount(credit),
    balanced: preview.balanced && debit === credit,
  };
}

/**
 * The accounts a receipt can be paid from (LED-01): an active asset or liability account that is not the company's
 * receivable, payable or tax account. The server checks it again.
 */
export function paidFromAccounts(chart: readonly ChartAccount[], posting: readonly Pick<PostingAccount, "purpose" | "accountId">[]) {
  const control = new Set(posting.filter(({ purpose }) => ["receivable", "payable", "tax_input", "tax_output"].includes(purpose)).map(({ accountId }) => accountId));
  return chart.filter((account) => account.isActive && ["asset", "liability"].includes(String(account.accountClass).toLowerCase()) && !control.has(account.id))
    .sort((a, b) => a.code.localeCompare(b.code));
}

export function postingSelectionTotals(rows: readonly { amount?: string | null; currency?: string | null }[]) {
  const totals = new Map<string, bigint>();
  let missing = 0;
  for (const { amount, currency } of rows) {
    if (amount == null || !/^-?\d+(?:\.\d+)?$/.test(amount)) {
      missing++;
      continue;
    }
    const code = currency?.trim().toUpperCase() || "MYR";
    totals.set(code, (totals.get(code) ?? 0n) + amountInCents(amount));
  }
  return { missing, totals: [...totals].map(([currency, amount]) => ({ currency, amount: decimalAmount(amount) })) };
}
