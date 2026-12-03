/**
 * What each overlapping page is for, in one place (audit 29 Nov, R3–R5, R7). Pages that list similar things say in
 * their header which one they are and link to the other, so a reader never wonders which list is the real one.
 * Pure data: the pages and the tests read the same words.
 */

export interface PagePurpose {
  /** The page header's description. */
  description: string;
  /** The page it is easily confused with: its label and the page segment under the role's area. */
  other?: { label: string; page: string; query?: string };
}

export const PAGE_PURPOSE = {
  // R7: Exceptions lists exceptions (one row per failed check); Needs fixing lists documents.
  exceptions: {
    description: "One row per failed check or problem on a document, until it is resolved. For the documents themselves, open Needs fixing.",
    other: { label: "Needs fixing (documents)", page: "documents", query: "lane=needs-fixing" },
  },
  needsFixing: {
    description: "Documents with at least one failed check, to open and correct. Each failed check is listed in Exceptions.",
    other: { label: "Exceptions (each check)", page: "exceptions" },
  },
  // R4: Reconciliation is where bank lines are matched; Money in / out list what was received and paid.
  moneyIn: {
    description: "Money received into the bank, from the imported statements, with the record each line belongs to. Match and reconcile lines on Reconciliation.",
    other: { label: "Reconciliation", page: "reconciliation" },
  },
  moneyOut: {
    description: "Money paid out of the bank, from the imported statements, with the record each line belongs to. Match and reconcile lines on Reconciliation.",
    other: { label: "Reconciliation", page: "reconciliation" },
  },
  reconciliation: {
    description: "Import bank statements, match each line to its invoice, bill or record, and complete the reconciliation. Money in and Money out list the lines by direction.",
    other: { label: "Money in", page: "money-in" },
  },
  // R5: Purchases › Bills is the bill list; the Documents tab holds bills still being read or checked.
  billsToCheck: {
    description: "Supplier bills still being read or checked. Once approved, a bill is in Purchases › Bills.",
    other: { label: "Purchases › Bills", page: "purchases", query: "type=bill" },
  },
  purchaseBills: {
    description: "Every supplier bill: typed here or approved from a scan. Bills still being read or checked are in Documents › Bills to check.",
    other: { label: "Bills to check", page: "documents", query: "tab=purchase-bills" },
  },
} satisfies Record<string, PagePurpose>;

export type PagePurposeKey = keyof typeof PAGE_PURPOSE;

/** The link to the page it is easily confused with, under `base` (`/workspace` or `/company`). */
export function otherPageHref(base: string, key: PagePurposeKey): string {
  const other = (PAGE_PURPOSE[key] as PagePurpose).other;
  if (!other) return base;
  return `${base}/${other.page}${other.query ? `?${other.query}` : ""}`;
}

/**
 * Audit #22: a bank account reference as people read it, "Account …9901", not the raw "000026119901". The full
 * reference stays in the option's title. Anything without four digits is shown as it is.
 */
export function bankAccountLabel(ref: string | null | undefined): string {
  const value = (ref ?? "").trim();
  const digits = value.replace(/\D/g, "");
  return digits.length >= 4 && /^[\d\s-]+$/.test(value) ? `Account …${digits.slice(-4)}` : value || "Unnamed account";
}
