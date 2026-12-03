/**
 * A stand-in for BE-B's endpoints, used only when NEXT_PUBLIC_AI_INBOX_MOCK=1 (local checks without the backend
 * feature). It returns the contract's raw JSON shapes (docs/api/insights-fraud-inbox.md) and is never reached in a
 * normal build. The items copy what services/insights/inbox.py writes for the KNT demo cases (titles, evidence
 * labels and value formats), so the page can be checked against the real wording without a backend.
 */
const SELADAH_DRAFT_BODY = "Dear Seladah Utilities Sdn Bhd accounts team,\n\n"
  + "We received your document BL-0098 dated 2026-11-18 for MYR 462.00. The bank account printed on it ends in 4417, which is different from the account we have paid before (ending 2093).\n\n"
  + "Before we make any payment, please confirm your bank details by replying from your usual email address or by calling us on a number you already have for us. We will not pay into a new account until it is confirmed.\n\n"
  + "Thank you,\nKetapang Nibong Trading Sdn. Bhd.";

const seed = () => [
  { id: "a1d2c3b4e5f60718293a", kind: "FRAUD_SHIELD", severity: "high", title: "Fraud Shield · Possible duplicate · Hup Seng Stationery Sdn Bhd HS1001",
    why: "INVOICE_100011 from Hup Seng Stationery Sdn Bhd has number HS-1001, the same as HS1001 apart from punctuation or look-alike characters.",
    evidence: [{ label: "This document", value: "HS1001 · MYR 1,284.60 · 2026-11-12", href: null },
      { label: "INVOICE_100011", value: "HS-1001 · MYR 1,284.60 · 2026-11-09", href: "documents/doc-100011" },
      { label: "Status of the other document", value: "completed", href: null }],
    actions: [{ label: "Open document", method: "LINK", path: "documents/doc-100015", body: null }], basis: null, draft: null },
  { id: "a3f9c2e1b07d4c5e8f10", kind: "FRAUD_SHIELD", severity: "high", title: "Fraud Shield · Bank account changed · Seladah Utilities Sdn Bhd BL-0098",
    why: "The bank account printed on this document (…4417) differs from the one on Seladah Utilities Sdn Bhd's last 3 approved documents (…2093).",
    evidence: [{ label: "Printed on this document", value: "…4417", href: null },
      { label: "On approved documents", value: "…2093 (3 documents, latest 2026-10-18)", href: "documents/doc-100007" },
      { label: "Read from", value: "Extracted field", href: null }],
    actions: [{ label: "Open document", method: "LINK", path: "documents/doc-100010", body: null }], basis: null, draft: null },
  { id: "b4a0d3f2c18e5d6f9a21", kind: "SUPPLIER_QUERY_DRAFT", severity: "high", title: "Draft: ask Seladah Utilities Sdn Bhd to confirm the bank change",
    why: "A drafted email to copy into your own mail. AccordAI does not send it.",
    evidence: [{ label: "Document", value: "INVOICE_100010 · BL-0098", href: "documents/doc-100010" },
      { label: "To", value: "No email on the supplier list; add the address yourself", href: null }],
    actions: [{ label: "Copy email", method: "COPY", path: null, body: null }, { label: "Open in mail app", method: "MAILTO", path: null, body: null },
      { label: "Open document", method: "LINK", path: "documents/doc-100010", body: null }], basis: null,
    draft: { to: null, subject: "Please confirm your bank details for BL-0098", wording: "template", body: SELADAH_DRAFT_BODY } },
  { id: "c5b1e4a3d29f6e7a0b32", kind: "EXCEPTION_GROUP", severity: "medium", title: "2 documents: supplier \"Pakar Aircond Services\" is not on your list",
    why: "The supplier check (EX-008) could not find \"Pakar Aircond Services\" in your supplier list. Add it once and check the 2 documents again.",
    evidence: [{ label: "INVOICE_100013", value: "Pakar Aircond Services · 2026-11-06", href: "documents/doc-100013" },
      { label: "INVOICE_100014", value: "Pakar Aircond Services · 2026-11-14", href: "documents/doc-100014" }],
    actions: [{ label: "Add supplier", method: "POST", path: "/api/erp/contacts", body: { kind: "supplier", legalName: "Pakar Aircond Services" },
      then: [{ method: "POST", path: "/api/documents/doc-100013/revalidate", body: null }, { method: "POST", path: "/api/documents/doc-100014/revalidate", body: null }],
      confirm: "Add \"Pakar Aircond Services\" to your suppliers and check 2 documents again?" },
    { label: "Open first document", method: "LINK", path: "documents/doc-100013", body: null }], basis: null, draft: null },
  { id: "c6e2f5b4a3a07f8b1c44", kind: "EXCEPTION_GROUP", severity: "medium", title: "3 documents: the purchase order or reference was not found",
    why: "3 documents share the same open exception (EX-009). Fix them together from the Exceptions page.",
    evidence: [{ label: "INVOICE_100016", value: "Pauh Builders Supply Sdn. Bhd. · 2026-11-20", href: "documents/doc-100016" },
      { label: "INVOICE_100004", value: "Meranti Hardware Sdn Bhd · 2026-08-04", href: "documents/doc-100004" },
      { label: "INVOICE_100002", value: "Meranti Hardware Sdn Bhd · 2026-07-15", href: "documents/doc-100002" }],
    actions: [{ label: "Open exceptions", method: "LINK", path: "exceptions", body: null },
      { label: "Open first document", method: "LINK", path: "documents/doc-100016", body: null }], basis: null, draft: null },
  { id: "d6c2f5b4e30a7f8b1c43", kind: "BANK_MATCH", severity: "medium", title: "Bank match · 2026-11-20 MYR 462.35 → INVOICE_100009 (BL-0090)",
    why: "Suggested because: same amount and currency; the matching rules already proposed it; a reference number on the record appears on the bank line; a similar name or a date within 7 days. Confirming only matches; post the payment as usual.",
    evidence: [{ label: "Bank line", value: "2026-11-20 · MYR 462.35 · IBG SELADAH UTILITIES SDN BHD BL-0090", href: "reconciliation?status=unmatched" },
      { label: "INVOICE_100009", value: "Seladah Utilities Sdn Bhd · BL-0090 · outstanding MYR 462.35", href: "documents/doc-100009" },
      { label: "Why", value: "Rule, Match, Similar", href: null }],
    actions: [{ label: "Confirm match", method: "POST", path: "/api/bank/reconciliation/decisions",
      body: { candidateId: "cand-0090", decision: "confirmed", expectedRevision: 2, postPayment: false },
      confirm: "Match this bank line to INVOICE_100009? Posting stays a separate step." },
    { label: "Review on Reconcile page", method: "LINK", path: "reconciliation?status=unmatched", body: null }], basis: ["Rule", "Match", "Similar"], draft: null },
  { id: "d7e3a6c5f41b8a9c2d55", kind: "BANK_MATCH", severity: "medium", title: "Bank match · 2026-11-21 MYR 1,284.60 → INVOICE_100011 (HS-1001)",
    why: "Suggested because: same amount and currency; a similar name or a date within 7 days. Confirming only matches; post the payment as usual.",
    evidence: [{ label: "Bank line", value: "2026-11-21 · MYR 1,284.60 · DUITNOW HUP SENG STATIONERY", href: "reconciliation?status=unmatched" },
      { label: "INVOICE_100011", value: "Hup Seng Stationery Sdn Bhd · HS-1001 · outstanding MYR 1,284.60", href: "documents/doc-100011" },
      { label: "Why", value: "Similar", href: null }],
    actions: [{ label: "Confirm match", method: "POST", path: "/api/bank/transactions/bt-1121/match-many",
      body: { expectedAllocated: "0.00", allocations: [{ recordId: "rec-100011", amount: "1284.60" }] },
      confirm: "Match this bank line to INVOICE_100011? Posting stays a separate step." },
    { label: "Review on Reconcile page", method: "LINK", path: "reconciliation?status=unmatched", body: null }], basis: ["Similar"], draft: null },
  { id: "e7d3a6c5f41b8a9c2d54", kind: "CLOSE_BLOCKER", severity: "medium",
    // Since the audit of 29 Nov (R1) this card comes from the close assistant: its period, score and blocking checks.
    title: "Close October 2026: 3 checks block · 6 of 9 checks pass",
    why: "These checks stop the month from being signed off. The close page lists every check.",
    evidence: [{ label: "Nothing approved but unposted", value: "2 approved records not posted. Post them so the ledger is complete.", href: "records?posting=to-post" },
      { label: "Every bank line matched", value: "1 bank line in October 2026 still to match, classify or ignore.", href: "reconciliation?status=unmatched&period=2026-10" },
      { label: "Bank reconciliation completed", value: "Account …9901 (1 Oct 2026 to 31 Oct 2026) is not completed.", href: "reconciliation" }],
    actions: [{ label: "Post records", method: "LINK", path: "records?posting=to-post", body: null },
      { label: "Match bank lines", method: "LINK", path: "reconciliation?status=unmatched&period=2026-10", body: null },
      { label: "Open reconciliation", method: "LINK", path: "reconciliation", body: null },
      { label: "Open close assistant", method: "LINK", path: "close?period=2026-10", body: null }], basis: null, draft: null,
    close: { period: { code: "2026-10", label: "October 2026", startsOn: "2026-10-01", endsOn: "2026-10-31", status: "open" },
      passed: 6, total: 9, percent: 67, scoreLabel: "6 of 9 checks pass", blocking: 3, ready: false, missingDocuments: 1,
      headline: "Close October 2026: 3 checks block · 6 of 9 checks pass", link: { page: "close", query: "period=2026-10" } } },
];

let items = seed();
export const mockInbox = {
  list: async () => ({ generatedAt: new Date().toISOString(), count: items.length, items: items.map((item) => ({ ...item })) }),
  dismiss: async (id: string) => { items = items.filter((item) => item.id !== id); },
  /** Running an accepted action removes the proposal that listed it, as the backend does once the cause is fixed. */
  run: async (path: string) => { const match = items.find((item) => item.actions.some((action) => action.path === path)); if (match) items = items.filter((item) => item !== match); return { ok: true }; },
  reset: () => { items = seed(); },
};

const flags = [
  { code: "FS-BANK-CHANGE", severity: "high", title: "Bank account changed",
    message: "The bank account printed on this document (…4417) differs from the one on Seladah Utilities' last 5 approved documents (…2093).",
    evidence: [{ label: "Printed on this document", value: "…4417", href: null }, { label: "On approved documents", value: "…2093 (5 documents, latest 2026-10-18)", href: "documents/doc-101" }, { label: "Read from", value: "Extracted field", href: null }],
    action: "Call the supplier on a phone number you already have (not one printed on this document) and confirm the new account before paying." },
  { code: "FS-ROUND", severity: "low", title: "Round amount",
    message: "The total is a whole multiple of RM 1,000 and none of this supplier's earlier approved totals were round.",
    evidence: [{ label: "Total", value: "MYR 4,000.00", href: null }], action: "Check the amount against the supplier's quotation or contract." },
];
/** Roughly half the document ids are flagged, so both the green and the warning chip show. */
export const mockFraud = (documentId: string) => ({ documentId, documentCode: documentId, checkedAt: new Date().toISOString(),
  flags: [...documentId].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % 2 === 1 ? flags : [], acknowledgedCodes: [], acknowledgements: [] });
