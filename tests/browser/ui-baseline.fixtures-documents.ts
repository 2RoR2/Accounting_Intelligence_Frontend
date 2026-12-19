/**
 * Synthetic API answers for the UI-01 baseline (documents): documents, review, records, exceptions, AI Inbox and audit.
 * Everything here is invented: a fictional Malaysian SME, fictional suppliers and customers, made-up people and
 * addresses on example.test. Fixed ids and dates (none after 15 December 2026); nothing reads the clock or a random
 * source. Return undefined for a request this group does not answer.
 */
export type ApiRequest = { method: string; path: string; query: URLSearchParams; body: unknown };
type Json = Record<string, unknown>;

// ---------------------------------------------------------------- People and company

const TENANT = "11111111-1111-4111-8111-111111111111";
const AINA = "22222222-2222-4222-8222-222222222201";
const FARID = "22222222-2222-4222-8222-222222222202";
const COMPANY = "Synthetic Trading Sdn Bhd";
const docId = (n: number) => `33333333-3333-4333-8333-3333333333${String(n).padStart(2, "0")}`;
const REVIEW_ID = docId(1);

// ---------------------------------------------------------------- The original file of the review document

/** One line of text on the synthetic bill; `field` ties it to the extracted field it is evidence for. */
type PdfText = { x: number; top: number; size: number; bold?: boolean; text: string; align?: "right"; field?: string };
const PAGE = { width: 595, height: 842 };

/** Helvetica advance widths, close enough to place evidence boxes over the printed text. */
function textWidth(text: string, size: number, bold = false): number {
  let units = 0;
  for (const ch of text) {
    if (/[0-9]/.test(ch)) units += 556;
    else if (ch === " ") units += 278;
    else if (/[A-Z]/.test(ch)) units += bold ? 722 : 667;
    else if (/[a-z]/.test(ch)) units += bold ? 556 : 500;
    else if (/[.,:;'|]/.test(ch)) units += 278;
    else units += 333;
  }
  return (units / 1000) * size;
}

const LINES = [
  { description: "A4 copier paper 80gsm, box of 5 reams", quantity: "40", unitPrice: "68.00", amount: "2720.00" },
  { description: "Toner cartridge TN-2480 (compatible)", quantity: "12", unitPrice: "145.00", amount: "1740.00" },
  { description: "Delivery to Kuching office", quantity: "1", unitPrice: "45.00", amount: "45.00" },
];
const money2 = (value: string) => Number(value).toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const BILL_TEXT: PdfText[] = [
  { x: 50, top: 56, size: 18, bold: true, text: "Example Supplies Sdn Bhd", field: "supplier" },
  { x: 50, top: 80, size: 9, text: "No. 12, Jalan Contoh 3, Taman Sampel, 93350 Kuching, Sarawak", field: "supplier_address" },
  { x: 50, top: 93, size: 9, text: "Tel 082-000 0000 | accounts@example-supplies.example.test" },
  { x: 50, top: 106, size: 9, text: "SST No. X00-0000-00000000 (fictional)", field: "supplier_tax_id" },
  { x: 545, top: 58, size: 16, bold: true, text: "TAX INVOICE", align: "right" },
  { x: 50, top: 146, size: 9, bold: true, text: "BILL TO" },
  { x: 50, top: 160, size: 10, bold: true, text: COMPANY, field: "customer" },
  { x: 50, top: 174, size: 9, text: "Lot 7, Jalan Sintetik 2, 93000 Kuching, Sarawak" },
  { x: 360, top: 146, size: 9, bold: true, text: "Invoice No." },
  { x: 545, top: 146, size: 9, text: "ES-INV-26-1187", align: "right", field: "invoice" },
  { x: 360, top: 160, size: 9, bold: true, text: "Invoice date" },
  { x: 545, top: 160, size: 9, text: "15/11/2026", align: "right", field: "date" },
  { x: 360, top: 174, size: 9, bold: true, text: "Terms" },
  { x: 545, top: 174, size: 9, text: "30 days", align: "right", field: "payment_terms" },
  { x: 360, top: 188, size: 9, bold: true, text: "Due date" },
  { x: 545, top: 188, size: 9, text: "15/12/2026", align: "right", field: "due" },
  { x: 360, top: 202, size: 9, bold: true, text: "Your PO" },
  { x: 545, top: 202, size: 9, text: "PO-2026-0311", align: "right", field: "purchase_order_number" },
  { x: 56, top: 244, size: 9, bold: true, text: "Description" },
  { x: 350, top: 244, size: 9, bold: true, text: "Qty", align: "right" },
  { x: 440, top: 244, size: 9, bold: true, text: "Unit price (RM)", align: "right" },
  { x: 539, top: 244, size: 9, bold: true, text: "Amount (RM)", align: "right" },
  ...LINES.flatMap((line, index): PdfText[] => {
    const top = 268 + index * 22;
    return [
      { x: 56, top, size: 9, text: line.description, field: `line_items.${index}.description` },
      { x: 350, top, size: 9, text: line.quantity, align: "right", field: `line_items.${index}.quantity` },
      { x: 440, top, size: 9, text: money2(line.unitPrice), align: "right", field: `line_items.${index}.unit_price` },
      { x: 539, top, size: 9, text: money2(line.amount), align: "right", field: `line_items.${index}.amount` },
    ];
  }),
  { x: 440, top: 352, size: 9, text: "Subtotal", align: "right" },
  { x: 539, top: 352, size: 9, text: "4,505.00", align: "right", field: "subtotal" },
  { x: 440, top: 368, size: 9, text: "Sales tax 10%", align: "right" },
  { x: 539, top: 368, size: 9, text: "450.50", align: "right", field: "tax" },
  { x: 440, top: 388, size: 11, bold: true, text: "TOTAL (RM)", align: "right" },
  { x: 539, top: 388, size: 11, bold: true, text: "4,955.50", align: "right", field: "total" },
  { x: 50, top: 440, size: 9, bold: true, text: "Payment details" },
  { x: 50, top: 454, size: 9, text: "Bank Contoh Berhad, account 8000-1234-4417 (fictional)" },
  { x: 50, top: 468, size: 9, text: "Please quote the invoice number with your payment." },
  { x: 50, top: 780, size: 8, text: "This is a synthetic document made for software testing. Every name and number on it is invented." },
];

const leftOf = (item: PdfText) => item.align === "right" ? item.x - textWidth(item.text, item.size, item.bold) : item.x;

/** Evidence boxes in document points, top-left origin, over the printed text of one field. */
function evidenceFor(field: string): Json[] {
  return BILL_TEXT.filter((item) => item.field === field).map((item) => {
    const left = leftOf(item);
    return {
      page: 1, text: item.text, source_ref: `#/texts/${BILL_TEXT.indexOf(item)}`,
      bbox: { l: Math.round((left - 2) * 10) / 10, t: item.top - 2, r: Math.round((left + textWidth(item.text, item.size, item.bold) + 2) * 10) / 10, b: item.top + item.size + 2, coord_origin: "TOPLEFT" },
      page_size: PAGE, coordinate_units: "document_points",
    };
  });
}

/** A one-page PDF (Helvetica, A4) drawn from BILL_TEXT, with the table rules. Built byte for byte so the xref is exact. */
function billPdf(): Buffer {
  const escape = (text: string) => text.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
  const ops: string[] = [
    "0.93 0.95 0.97 rg 50 586 495 22 re f",
    "0.2 0.25 0.3 RG 0.6 w 50 608 m 545 608 l S 50 586 m 545 586 l S",
    "0.85 0.87 0.9 RG 0.4 w 50 552 m 545 552 l S 50 530 m 545 530 l S 50 508 m 545 508 l S",
    "0.2 0.25 0.3 RG 0.6 w 360 466 m 545 466 l S",
    "0.2 0.25 0.3 RG 1 w 50 760 m 545 760 l S",
    "0 0 0 rg",
  ];
  for (const item of BILL_TEXT) {
    const baseline = PAGE.height - item.top - item.size * 0.8;
    ops.push(`BT /${item.bold ? "F2" : "F1"} ${item.size} Tf ${leftOf(item).toFixed(2)} ${baseline.toFixed(2)} Td (${escape(item.text)}) Tj ET`);
  }
  const stream = ops.join("\n");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE.width} ${PAGE.height}] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>",
    `<< /Length ${Buffer.byteLength(stream, "latin1")} >>\nstream\n${stream}\nendstream`,
  ];
  let body = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((object, index) => {
    offsets.push(Buffer.byteLength(body, "latin1"));
    body += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xref = Buffer.byteLength(body, "latin1");
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("")}`;
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(body, "latin1");
}

/** A plain picture of a receipt or bill for the other documents' "Open original" links. */
const placeholderSvg = (title: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800" viewBox="0 0 600 800">`
  + `<rect width="600" height="800" fill="#ffffff"/><rect x="40" y="40" width="520" height="720" fill="none" stroke="#c8cdd3"/>`
  + `<text x="60" y="100" font-family="Arial" font-size="24" fill="#1f2933">${title}</text>`
  + `<text x="60" y="140" font-family="Arial" font-size="14" fill="#52606d">Synthetic document for software testing.</text></svg>`;

// ---------------------------------------------------------------- Documents

type DocSpec = {
  n: number; name: string; displayName: string; code: string; kind: string; category: "ACCOUNTS_PAYABLE" | "ACCOUNTS_RECEIVABLE";
  status: string; createdAt: string; party: string; total: string | null; totalSource: "record" | "read" | null;
  dueDate: string | null; revision: number; readyToSubmit?: boolean; number: string | null; date: string | null; mimeType: string;
};

const DOCS: DocSpec[] = [
  { n: 1, name: "ES-INV-26-1187.pdf", displayName: "ES-INV-26-1187.pdf", code: "PB-0147", kind: "INVOICE", category: "ACCOUNTS_PAYABLE", status: "EXCEPTION",
    createdAt: "2026-12-12T02:14:00Z", party: "Example Supplies Sdn Bhd", total: "4955.50", totalSource: "read", dueDate: "2026-12-15", revision: 3,
    number: "ES-INV-26-1187", date: "2026-11-15", mimeType: "application/pdf" },
  { n: 2, name: "contoh-utilities-nov-2026.pdf", displayName: "CU-BL-202611-0458.pdf", code: "BL-0061", kind: "BILL", category: "ACCOUNTS_PAYABLE", status: "EXTRACTED",
    createdAt: "2026-12-11T06:40:00Z", party: "Contoh Utilities Sdn Bhd", total: "268.40", totalSource: "read", dueDate: "2026-12-14", revision: 1,
    number: "CU-BL-202611-0458", date: "2026-11-30", mimeType: "application/pdf" },
  { n: 3, name: "receipt-kedai-contoh-1206.jpg", displayName: "KCE-R-88213.jpg", code: "RC-0212", kind: "RECEIPT", category: "ACCOUNTS_PAYABLE", status: "EXTRACTED",
    createdAt: "2026-12-10T03:05:00Z", party: "Kedai Contoh Enterprise", total: "86.50", totalSource: "read", dueDate: null, revision: 2, readyToSubmit: true,
    number: "KCE-R-88213", date: "2026-12-06", mimeType: "image/jpeg" },
  { n: 4, name: "sample-hardware-SH-00912.pdf", displayName: "SH-00912.pdf", code: "PB-0145", kind: "INVOICE", category: "ACCOUNTS_PAYABLE", status: "IN_REVIEW",
    createdAt: "2026-12-09T01:22:00Z", party: "Sample Hardware Trading", total: "2380.00", totalSource: "read", dueDate: "2026-12-09", revision: 4,
    number: "SH-00912", date: "2026-11-09", mimeType: "application/pdf" },
  { n: 5, name: "demo-logistics-DL-7734.pdf", displayName: "DL-7734.pdf", code: "PB-0146", kind: "INVOICE", category: "ACCOUNTS_PAYABLE", status: "IN_REVIEW",
    createdAt: "2026-12-09T02:48:00Z", party: "Demo Logistics Sdn Bhd", total: "940.00", totalSource: "read", dueDate: "2026-12-12", revision: 2,
    number: "DL-7734", date: "2026-11-27", mimeType: "application/pdf" },
  { n: 6, name: "contoh-telecom-dec.pdf", displayName: "CT-2026-12-3310.pdf", code: "BL-0060", kind: "BILL", category: "ACCOUNTS_PAYABLE", status: "IN_REVIEW",
    createdAt: "2026-12-08T08:15:00Z", party: "Contoh Telecom Sdn Bhd", total: "189.00", totalSource: "read", dueDate: "2026-12-15", revision: 2,
    number: "CT-2026-12-3310", date: "2026-12-01", mimeType: "application/pdf" },
  { n: 7, name: "SI-2026-0418.pdf", displayName: "SI-2026-0418.pdf", code: "SI-0418", kind: "INVOICE", category: "ACCOUNTS_RECEIVABLE", status: "VALIDATED",
    createdAt: "2026-12-04T05:30:00Z", party: "Pelanggan Contoh Sdn Bhd", total: "4200.00", totalSource: "record", dueDate: "2026-12-04", revision: 2,
    number: "SI-2026-0418", date: "2026-11-04", mimeType: "application/pdf" },
  { n: 8, name: "ES-INV-26-1102.pdf", displayName: "ES-INV-26-1102.pdf", code: "PB-0139", kind: "INVOICE", category: "ACCOUNTS_PAYABLE", status: "COMPLETED",
    createdAt: "2026-11-21T03:10:00Z", party: "Example Supplies Sdn Bhd", total: "1320.00", totalSource: "record", dueDate: "2026-12-10", revision: 3,
    number: "ES-INV-26-1102", date: "2026-11-10", mimeType: "application/pdf" },
  { n: 9, name: "receipt-kedai-contoh-1118.jpg", displayName: "KCE-R-87940.jpg", code: "RC-0205", kind: "RECEIPT", category: "ACCOUNTS_PAYABLE", status: "COMPLETED",
    createdAt: "2026-11-19T09:02:00Z", party: "Kedai Contoh Enterprise", total: "54.20", totalSource: "record", dueDate: null, revision: 2,
    number: "KCE-R-87940", date: "2026-11-18", mimeType: "image/jpeg" },
  { n: 10, name: "scan_20261215_0918.jpg", displayName: "scan_20261215_0918.jpg", code: "DOC-0233", kind: "INVOICE", category: "ACCOUNTS_PAYABLE", status: "PROCESSING",
    createdAt: "2026-12-15T01:18:00Z", party: "", total: null, totalSource: null, dueDate: null, revision: 1, number: null, date: null, mimeType: "image/jpeg" },
  { n: 11, name: "photo_receipt_blurred.jpg", displayName: "photo_receipt_blurred.jpg", code: "DOC-0229", kind: "RECEIPT", category: "ACCOUNTS_PAYABLE", status: "FAILED",
    createdAt: "2026-12-13T07:44:00Z", party: "", total: null, totalSource: null, dueDate: null, revision: 1, number: null, date: null, mimeType: "image/jpeg" },
  { n: 12, name: "SI-2026-0402.pdf", displayName: "SI-2026-0402.pdf", code: "SI-0402", kind: "INVOICE", category: "ACCOUNTS_RECEIVABLE", status: "COMPLETED",
    createdAt: "2026-11-12T02:00:00Z", party: "Kedai Contoh Enterprise", total: "1150.00", totalSource: "record", dueDate: "2026-12-11", revision: 2,
    number: "SI-2026-0402", date: "2026-11-11", mimeType: "application/pdf" },
  { n: 13, name: "KCE-INV-5521.pdf", displayName: "KCE-INV-5521.pdf", code: "PB-0148", kind: "INVOICE", category: "ACCOUNTS_PAYABLE", status: "EXCEPTION",
    createdAt: "2026-12-14T05:12:00Z", party: "Kedai Contoh Enterprise", total: "312.00", totalSource: "read", dueDate: null, revision: 1,
    number: "KCE-INV-5521", date: "2026-12-08", mimeType: "application/pdf" },
];

function documentJson(spec: DocSpec): Json {
  const receivable = spec.category === "ACCOUNTS_RECEIVABLE";
  return {
    id: docId(spec.n), tenantId: TENANT, ownerId: AINA, assignedTo: AINA, name: spec.name, displayName: spec.displayName,
    code: spec.code, kind: spec.kind, type: spec.kind, category: spec.category, direction: receivable ? "sales" : "purchase", directionWarning: null,
    mimeType: spec.mimeType, kindDetected: !["PROCESSING", "QUEUED"].includes(spec.status), jobId: `44444444-4444-4444-8444-4444444444${String(spec.n).padStart(2, "0")}`,
    queueJobId: null, status: spec.status, createdAt: spec.createdAt, contentRevision: spec.revision, dueDate: spec.dueDate,
    seconds: spec.status === "PROCESSING" ? 0 : 14, scenario: "standard", totalAmount: spec.total, totalSource: spec.totalSource,
    readyToSubmit: spec.readyToSubmit ?? false,
    supplier: receivable ? null : spec.party || null, customer: receivable ? spec.party : null, excludedAt: null, excludedReason: null,
  };
}

/** Each review lane in the server's risk order. */
const LANES: Record<string, number[]> = { "to-review": [1, 13, 2], ready: [3], "needs-fixing": [1, 13], "waiting-approval": [4, 5, 6] };

function listDocuments(query: URLSearchParams): Json[] {
  const lane = query.get("lane");
  // The plain list is newest first; a lane keeps its own order.
  let docs = lane ? (LANES[lane] ?? []).flatMap((n) => DOCS.filter((doc) => doc.n === n))
    : [...DOCS].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const status = query.get("status");
  if (status) docs = docs.filter((doc) => doc.status === status.toUpperCase());
  const q = query.get("q")?.toLowerCase();
  if (q) docs = docs.filter((doc) => `${doc.code} ${doc.displayName} ${doc.party}`.toLowerCase().includes(q));
  return docs.map(documentJson);
}

// ---------------------------------------------------------------- Extraction of the review document

type FieldSpec = { key: string; label: string; value: string | null; raw?: string | null; signal: "verified" | "check" | "suggestion" | "missing";
  warnings?: Json[]; candidates?: Json[]; corrected?: { from: string; at: string } };

function fieldJson(spec: FieldSpec, withEvidence: boolean): Json {
  const evidence = withEvidence ? evidenceFor(spec.key) : [];
  const status = spec.corrected ? "human_corrected" : spec.signal === "missing" ? "missing" : spec.signal === "suggestion" ? "model_suggested" : spec.signal === "check" ? "conflicting" : "source_backed";
  return {
    key: spec.key, label: spec.label, value: spec.value, original: spec.corrected?.from ?? spec.value, normalizedValue: spec.corrected?.from ?? spec.value,
    rawValue: spec.corrected?.from ?? spec.raw ?? spec.value, currentValue: spec.value, confidence: null,
    evidenceStatus: status, reviewSignal: spec.corrected ? "verified" : spec.signal, state: spec.signal === "missing" ? "missing" : "resolved",
    method: spec.signal === "missing" ? "none" : "pdf_text_layout", modelName: null, modelVersion: null,
    evidence, candidates: spec.candidates ?? [], warnings: spec.warnings ?? [], confirmationRequired: spec.signal !== "verified",
    reviewRequired: spec.signal === "check", ocrEngineScore: null,
    correctedBy: spec.corrected ? AINA : null, correctedByName: spec.corrected ? "Aina Rahman" : null, correctedAt: spec.corrected?.at ?? null,
  };
}

const REVIEW_FIELDS: FieldSpec[] = [
  { key: "supplier", label: "Supplier", value: "Example Supplies Sdn Bhd", signal: "verified" },
  { key: "supplier_address", label: "Supplier address", value: "No. 12, Jalan Contoh 3, Taman Sampel, 93350 Kuching, Sarawak", signal: "verified" },
  { key: "supplier_tax_id", label: "Supplier tax ID", value: "X00-0000-00000000", raw: "SST No. X00-0000-00000000 (fictional)", signal: "verified" },
  { key: "customer", label: "Customer", value: COMPANY, signal: "verified" },
  { key: "invoice", label: "Invoice number", value: "ES-INV-26-1187", signal: "verified" },
  { key: "date", label: "Invoice date", value: "2026-11-15", raw: "15/11/2026", signal: "verified" },
  { key: "due", label: "Due date", value: "2026-12-15", raw: "15/12/2026", signal: "check",
    warnings: [{ code: "DATE_FROM_TERMS", message: "The due date was printed as 15/12/2026; it agrees with 30 days from the invoice date. Confirm it." }] },
  { key: "payment_terms", label: "Payment terms", value: "30 days", signal: "verified" },
  { key: "purchase_order_number", label: "Purchase order number", value: "PO-2026-0311", signal: "check",
    warnings: [{ code: "PO_NOT_FOUND", message: "PO-2026-0311 is printed, but no purchase order with this number was found." }] },
  { key: "currency", label: "Currency", value: "MYR", raw: "RM", signal: "verified" },
  { key: "subtotal", label: "Subtotal", value: "4505.00", raw: "4,505.00", signal: "verified" },
  { key: "tax", label: "Tax", value: "450.50", raw: "450.50", signal: "verified" },
  { key: "total", label: "Total", value: "4955.50", raw: "4,955.50", signal: "verified" },
  { key: "discount", label: "Discount", value: null, signal: "missing" },
];

const LINE_IDS = ["55555555-5555-4555-8555-555555555501", "55555555-5555-4555-8555-555555555502", "55555555-5555-4555-8555-555555555503"];

const reviewExtraction = (): Json => ({
  documentId: REVIEW_ID, contentRevision: 3,
  classification: { value: "invoice", status: "classified", method: "heading", reason: "The heading TAX INVOICE is printed at the top of page 1.", classifier_version: "2026.11" },
  kindDecision: null, currencyReview: null, lineCorrections: [],
  warnings: [{ code: "TERMS_DUE_DATE", message: "The due date was compared with the printed 30-day terms." }],
  raw: {
    document_type: { value: "invoice", status: "classified", method: "heading" },
    processing_trace: { text_lines: 41, ocr_lines: 0, runner: "langgraph", stages: ["read", "map", "normalise", "check"], final_route: "ACCOUNTANT_ACTION_REQUIRED", qwen: { attempted: false, status: "skipped" } },
    line_items: LINES.map((line) => ({ description: { value: line.description }, quantity: { value: line.quantity }, unit_price: { value: line.unitPrice }, amount: { value: line.amount } })),
  },
  fields: REVIEW_FIELDS.map((field) => fieldJson(field, true)),
  lineItems: LINES.map((line, index) => ({
    id: LINE_IDS[index], description: line.description, quantity: line.quantity, unit_price: line.unitPrice, amount: line.amount,
    methods: { description: "pdf_text_layout", quantity: "pdf_text_layout", unit_price: "pdf_text_layout", amount: "pdf_text_layout" },
    fieldStates: { description: "resolved", quantity: "resolved", unit_price: "resolved", amount: "resolved" },
    evidence: Object.fromEntries(["description", "quantity", "unit_price", "amount"].map((key) => [key, evidenceFor(`line_items.${index}.${key}`)])),
  })),
});

const reviewValidation = (): Json => {
  const results: Json[] = [
    { rule: "EX-010", result: "FAIL", field: "total", severity: "high", code: "EX-010", required: false, preventsApproval: true,
      message: "MYR 4,955.50 is 3.8 times this supplier's usual bill (median MYR 1,320.00 over the last 6 approved bills).",
      actualValue: "4955.50", expectedValue: "2640.00",
      transaction_anomaly: { transaction_id: REVIEW_ID, amount: "4955.50", currency: "MYR", is_anomaly: true, status: "anomaly", anomaly_score: "3.75",
        baseline_median: "1320.00", upper_bound: "2640.00", baseline_count: 6, reason: "Above the usual range for Example Supplies Sdn Bhd." } },
    { rule: "EX-009", result: "WARNING", field: "purchase_order_number", severity: "medium", code: "EX-009", preventsApproval: false,
      message: "PO-2026-0311 is printed on the invoice, but no purchase order with this number was found." },
    { rule: "EX-001", result: "PASSED", field: "supplier", message: "Supplier is present.", preventsApproval: false },
    { rule: "EX-001", result: "PASSED", field: "invoice", message: "Invoice number is present.", preventsApproval: false },
    { rule: "EX-003", result: "PASSED", field: "line_items", message: "Each line: quantity × unit price equals the amount.", preventsApproval: false },
    { rule: "EX-004", result: "PASSED", field: "subtotal", message: "Lines add up to the subtotal (4,505.00).", preventsApproval: false },
    { rule: "EX-005", result: "PASSED", field: "total", message: "Subtotal + tax = total (4,505.00 + 450.50 = 4,955.50).", preventsApproval: false },
    { rule: "EX-006", result: "PASSED", field: "due", message: "Due date is after the invoice date.", preventsApproval: false },
    { rule: "EX-007", result: "PASSED", field: "invoice", message: "No other invoice from this supplier has this number.", preventsApproval: false },
    { rule: "EX-008", result: "PASSED", field: "supplier", message: "Example Supplies Sdn Bhd is on your supplier list.", preventsApproval: false },
    { rule: "BUYER-NOT-COMPANY", result: "PASSED", field: "customer", message: "Addressed to this company.", preventsApproval: false },
  ];
  return {
    documentId: REVIEW_ID, contentRevision: 3, status: "EXCEPTION", validationStatus: "FAIL", reviewRequired: true, accountingApprovalPerformed: false,
    coverageComplete: true, validationPassed: false, notApplicable: 0, passed: 9, warnings: 1, failed: 1, blocking: true, results,
    transactionAnomaly: (results[0] as { transaction_anomaly: Json }).transaction_anomaly,
  };
};

// ---------------------------------------------------------------- The other documents' extractions and checks

function otherFields(spec: DocSpec): FieldSpec[] {
  if (!spec.number) return [];
  const receivable = spec.category === "ACCOUNTS_RECEIVABLE";
  const total = spec.total ?? "0.00";
  const taxed = spec.kind === "INVOICE" && !receivable;
  const subtotal = taxed ? (Number(total) / 1.1).toFixed(2) : total;
  const tax = taxed ? (Number(total) - Number(subtotal)).toFixed(2) : "0.00";
  const fields: FieldSpec[] = [
    { key: "supplier", label: "Supplier", value: receivable ? COMPANY : spec.party, signal: "verified" },
    { key: "customer", label: "Customer", value: receivable ? spec.party : COMPANY, signal: "verified" },
    { key: spec.kind === "INVOICE" ? "invoice" : "reference", label: spec.kind === "INVOICE" ? "Invoice number" : "Reference", value: spec.number, signal: "verified" },
    { key: "date", label: "Date", value: spec.date, signal: "verified" },
    ...(spec.dueDate ? [{ key: "due", label: "Due date", value: spec.dueDate, signal: "verified" as const }] : []),
    { key: "currency", label: "Currency", value: "MYR", signal: "verified" },
    { key: "subtotal", label: "Subtotal", value: subtotal, signal: "verified" },
    { key: "tax", label: "Tax", value: tax, signal: "verified" },
    { key: "total", label: "Total", value: total, signal: "verified" },
  ];
  // The accountant corrected one misread character on SH-00912 before submitting it (shown in the approval queue).
  if (spec.n === 4) fields[2] = { ...fields[2], corrected: { from: "SH-0O912", at: "2026-12-09T03:12:00Z" } };
  return fields;
}

function otherExtraction(spec: DocSpec): Json {
  const fields = otherFields(spec);
  const total = spec.total ?? "0.00";
  return {
    documentId: docId(spec.n), contentRevision: spec.revision,
    classification: spec.number ? { value: spec.kind.toLowerCase(), status: "classified", method: "heading", reason: "Printed heading names the type." } : { status: "not_classified", method: "none", reason: "NO_AUTOMATIC_MAPPING" },
    kindDecision: null, currencyReview: null, lineCorrections: [], warnings: [],
    raw: { processing_trace: { text_lines: 22, ocr_lines: spec.mimeType.startsWith("image/") ? 22 : 0, runner: "langgraph", stages: ["read", "map", "normalise", "check"], qwen: { attempted: false } } },
    fields: fields.map((field) => fieldJson(field, false)),
    lineItems: spec.number ? [{ id: `66666666-6666-4666-8666-6666666666${String(spec.n).padStart(2, "0")}`, description: spec.kind === "RECEIPT" ? "Pantry supplies" : spec.kind === "BILL" ? "Charges for the period" : "Goods and services as quoted",
      quantity: "1", unit_price: fields.find((field) => field.key === "subtotal")?.value ?? total, amount: fields.find((field) => field.key === "subtotal")?.value ?? total }] : [],
  };
}

function otherValidation(spec: DocSpec): Json {
  const passed = ["IN_REVIEW", "VALIDATED", "COMPLETED", "CORRECTED"].includes(spec.status) || spec.readyToSubmit;
  const results: Json[] = [
    { rule: "EX-001", result: "PASSED", field: "supplier", message: "Supplier is present.", preventsApproval: false },
    { rule: "EX-005", result: "PASSED", field: "total", message: "Subtotal + tax = total.", preventsApproval: false },
    { rule: "EX-007", result: "PASSED", field: "invoice", message: "No other document from this party has this number.", preventsApproval: false },
    passed
      ? { rule: "EX-008", result: "PASSED", field: "supplier", message: "The party is on your contact list.", preventsApproval: false }
      : { rule: "EX-001", result: "FAIL", field: "due", severity: "medium", preventsApproval: true, message: "The due date is not printed; fill it in from the document." },
  ];
  return {
    documentId: docId(spec.n), contentRevision: spec.revision, status: spec.status, validationStatus: passed ? "PASS" : "FAIL", reviewRequired: !passed,
    accountingApprovalPerformed: ["VALIDATED", "COMPLETED"].includes(spec.status), coverageComplete: true, validationPassed: passed, notApplicable: 0,
    passed: passed ? 4 : 3, warnings: 0, failed: passed ? 0 : 1, blocking: !passed, results, transactionAnomaly: null,
  };
}

function reviewsFor(spec: DocSpec): Json {
  const submitted = ["IN_REVIEW", "VALIDATED", "COMPLETED"].includes(spec.status);
  const at = spec.n === 4 ? "2026-12-09T03:20:00Z" : spec.n === 5 ? "2026-12-10T02:05:00Z" : spec.n === 6 ? "2026-12-11T01:40:00Z" : spec.createdAt;
  return {
    submissions: submitted ? [{ id: `77777777-7777-4777-8777-7777777777${String(spec.n).padStart(2, "0")}`, submittedBy: AINA, decision: "SUBMITTED",
      note: spec.n === 4 ? "Invoice number corrected from the scan (O read for 0)." : "Ready for approval", createdAt: at }] : [],
    decisions: ["VALIDATED", "COMPLETED"].includes(spec.status) ? [{ id: `88888888-8888-4888-8888-8888888888${String(spec.n).padStart(2, "0")}`, reviewedBy: FARID,
      decision: "APPROVED", note: "Approved from the approval queue.", approvedRevision: spec.revision, createdAt: spec.createdAt }] : [],
  };
}

// ---------------------------------------------------------------- Review side panels

const REVIEW_COMMENTS: Json[] = [
  { id: "99999999-9999-4999-8999-999999999901", comment: "Much larger than the usual monthly order. Asked purchasing whether the 40 boxes were agreed.",
    author: "Aina Rahman", pageNumber: 1, fieldKey: "total", resolved: false, createdAt: "2026-12-12T03:02:00Z" },
];

const accountSuggestions = (): Json => ({
  documentId: REVIEW_ID, contentRevision: 3, scope: "document", status: "suggested", message: null,
  supplier: { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa01", name: "Example Supplies Sdn Bhd" }, outOf: 6,
  suggestion: { accountId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb01", code: "6110", name: "Printing and stationery", confidence: "high",
    reasons: ["Used on 5 of this supplier's last 6 posted bills.", "Last used on 20 Nov 2026."], usedOn: 5, lastUsed: "2026-11-20", isSupplierDefault: false },
  alternatives: [{ accountId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb02", code: "6120", name: "Office equipment upkeep", confidence: "low",
    reasons: ["Used on 1 of this supplier's last 6 posted bills."], usedOn: 1, lastUsed: "2026-09-14", isSupplierDefault: false }],
  currentAccount: { accountId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb03", code: "6000", name: "General expenses", source: "company_default" },
});

const postingPreview = (): Json => ({
  documentId: REVIEW_ID, contentRevision: 3, date: "2026-11-15", problem: null,
  basis: "Proposed from the values on revision 3. Nothing is posted until the bill is approved and posted.",
  lines: [
    { code: "6000", name: "General expenses", description: "ES-INV-26-1187 Example Supplies Sdn Bhd", debit: "4505.00", credit: null },
    { code: "2310", name: "Sales tax paid", description: "Sales tax 10%", debit: "450.50", credit: null },
    { code: "2100", name: "Trade payables", description: "Example Supplies Sdn Bhd", debit: null, credit: "4955.50" },
  ],
  sentences: [
    "Debit 6000 General expenses RM 4,505.00 for the goods on the invoice.",
    "Debit 2310 Sales tax paid RM 450.50.",
    "Credit 2100 Trade payables RM 4,955.50: owed to Example Supplies Sdn Bhd.",
  ],
});

const aiAssist = (): Json => ({
  available: true,
  supportedFields: [{ field: "invoice_number", storedKey: "invoice" }, { field: "invoice_date", storedKey: "date" }, { field: "due_date", storedKey: "due" },
    { field: "total_amount", storedKey: "total" }, { field: "purchase_order_number", storedKey: "purchase_order_number" }],
  latest: null, decisions: [],
});

const LANES_RESPONSE = (): Json => ({
  lanes: Object.fromEntries(Object.entries(LANES).filter(([lane]) => lane !== "needs-fixing").map(([lane, numbers]) => [lane, numbers.map((n) => ({
    id: docId(n),
    risk: n === 1 ? { score: 0.74, level: "medium", why: ["The total is 3.8 times this supplier's usual bill.", "The purchase order number was not found."] }
      : { score: 0.12, level: "low", why: [] },
    spotCheck: false,
  }))])),
});

// ---------------------------------------------------------------- Records

const RECORDED = [7, 8, 9, 12];

function recordJson(n: number): Json {
  const spec = DOCS.find((doc) => doc.n === n)!;
  const extraction = otherExtraction(spec) as { fields: Json[]; lineItems: Json[] };
  const receivable = spec.category === "ACCOUNTS_RECEIVABLE";
  return {
    id: `cccccccc-cccc-4ccc-8ccc-cccccccccc${String(n).padStart(2, "0")}`, code: spec.code.replace(/^(PB|RC|SI)-/, "REC-"), displayName: spec.displayName,
    documentId: docId(n), tenantId: TENANT, createdAt: spec.n === 7 ? "2026-12-05T02:10:00Z" : spec.createdAt.replace(/T.*/, "T08:00:00Z"),
    category: spec.category, validation: "PASSED", status: "COMPLETED",
    supplier: receivable ? COMPANY : spec.party, customer: receivable ? spec.party : COMPANY, invoiceNumber: spec.kind === "INVOICE" ? spec.number : null,
    referenceNumber: spec.kind === "INVOICE" ? null : spec.number, invoiceDate: spec.date, dueDate: spec.dueDate, totalAmount: spec.total, currency: "MYR",
    snapshot: { contentRevision: spec.revision, fieldPredictions: extraction.fields, lineItems: extraction.lineItems },
  };
}

// ---------------------------------------------------------------- Exceptions and audit

const EXCEPTIONS: Json[] = [
  { id: "dddddddd-dddd-4ddd-8ddd-dddddddddd01", documentId: REVIEW_ID, tenantId: TENANT, type: "VALIDATION:EX-010", rule: "EX-010", severity: "HIGH", assignedTo: AINA,
    createdAt: "2026-12-12T02:15:00Z", status: "OPEN", message: "MYR 4,955.50 is 3.8 times this supplier's usual bill.", documentCode: "PB-0147", field: "total" },
  { id: "dddddddd-dddd-4ddd-8ddd-dddddddddd02", documentId: REVIEW_ID, tenantId: TENANT, type: "VALIDATION:EX-009", rule: "EX-009", severity: "MEDIUM", assignedTo: AINA,
    createdAt: "2026-12-12T02:15:00Z", status: "OPEN", message: "PO-2026-0311 is printed, but no purchase order with this number was found.", documentCode: "PB-0147", field: "purchase_order_number" },
  { id: "dddddddd-dddd-4ddd-8ddd-dddddddddd03", documentId: docId(2), tenantId: TENANT, type: "VALIDATION:EX-001", rule: "EX-001", severity: "MEDIUM", assignedTo: AINA,
    createdAt: "2026-12-11T06:41:00Z", status: "OPEN", message: "The due date is not printed; fill it in from the document.", documentCode: "BL-0061", field: "due" },
  { id: "dddddddd-dddd-4ddd-8ddd-dddddddddd04", documentId: docId(13), tenantId: TENANT, type: "VALIDATION:EX-001", rule: "EX-001", severity: "MEDIUM", assignedTo: AINA,
    createdAt: "2026-12-14T05:13:00Z", status: "OPEN", message: "The due date is not printed; fill it in from the document.", documentCode: "PB-0148", field: "due" },
];

const AUDIT: Json[] = [
  { id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeee01", tenantId: TENANT, user: "Aina Rahman", role: "ACCOUNTANT", action: "DOCUMENT_UPLOADED", resource: REVIEW_ID,
    details: "ES-INV-26-1187.pdf uploaded as a supplier invoice.", timestamp: "2026-12-12T02:14:00Z" },
  { id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeee02", tenantId: TENANT, user: "System", role: "SYSTEM", action: "DOCUMENT_EXTRACTED", resource: REVIEW_ID,
    details: "14 fields and 3 lines read from the PDF text.", timestamp: "2026-12-12T02:14:20Z" },
  { id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeee03", tenantId: TENANT, user: "System", role: "SYSTEM", action: "VALIDATION_COMPLETED", resource: REVIEW_ID,
    details: "9 passed, 1 warning, 1 failed (EX-010 unusual amount).", timestamp: "2026-12-12T02:14:22Z" },
  { id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeee04", tenantId: TENANT, user: "Aina Rahman", role: "ACCOUNTANT", action: "COMMENT_ADDED", resource: REVIEW_ID,
    details: "Comment on Total.", timestamp: "2026-12-12T03:02:00Z" },
  { id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeee05", tenantId: TENANT, user: "Aina Rahman", role: "ACCOUNTANT", action: "REVIEW_SUBMITTED", resource: docId(4),
    details: "SH-00912 submitted for approval.", timestamp: "2026-12-09T03:20:00Z" },
  { id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeee06", tenantId: TENANT, user: "Farid Ismail", role: "LOCAL_ADMIN", action: "REVIEW_APPROVED", resource: docId(7),
    details: "SI-2026-0418 approved and saved to records.", timestamp: "2026-12-05T02:10:00Z" },
];

// ---------------------------------------------------------------- AI Inbox

const INBOX = (): Json => ({
  generatedAt: "2026-12-15T01:25:00Z",
  items: [
    { id: "f1a2b3c4d5e6f7a8b901", kind: "FRAUD_SHIELD", severity: "high", title: "Fraud Shield · Bank account changed · Contoh Utilities Sdn Bhd CU-BL-202611-0458",
      why: "The bank account printed on this bill (…7781) differs from the one on Contoh Utilities Sdn Bhd's last 4 approved bills (…2093).",
      evidence: [{ label: "Printed on this document", value: "…7781", href: null },
        { label: "On approved documents", value: "…2093 (4 documents, latest 2026-10-31)", href: `documents/${docId(8)}` },
        { label: "Read from", value: "Extracted field", href: null }],
      actions: [{ label: "Open document", method: "LINK", path: `documents/${docId(2)}`, body: null }], basis: null, draft: null },
    { id: "f1a2b3c4d5e6f7a8b902", kind: "SUPPLIER_QUERY_DRAFT", severity: "high", title: "Draft: ask Contoh Utilities Sdn Bhd to confirm the bank change",
      why: "A drafted email to copy into your own mail. AccordAI does not send it.",
      evidence: [{ label: "Document", value: "BL-0061 · CU-BL-202611-0458", href: `documents/${docId(2)}` },
        { label: "To", value: "billing@contoh-utilities.example.test", href: null }],
      actions: [{ label: "Copy email", method: "COPY", path: null, body: null }, { label: "Open document", method: "LINK", path: `documents/${docId(2)}`, body: null }],
      basis: null,
      draft: { to: "billing@contoh-utilities.example.test", subject: "Please confirm your bank details for CU-BL-202611-0458", wording: "template",
        body: "Dear Contoh Utilities Sdn Bhd accounts team,\n\nWe received your bill CU-BL-202611-0458 dated 2026-11-30 for MYR 268.40. The bank account printed on it ends in 7781, which is different from the account we have paid before (ending 2093).\n\nBefore we make any payment, please confirm your bank details by replying from your usual email address or by calling us on a number you already have for us.\n\nThank you,\nSynthetic Trading Sdn Bhd" } },
    { id: "f1a2b3c4d5e6f7a8b903", kind: "SENIOR_REVIEW", severity: "medium", title: "Senior review · Example Supplies Sdn Bhd ES-INV-26-1187: 3.8× their usual bill",
      why: "MYR 4,955.50 is 3.8× the median (MYR 1,320.00) of their last 6 approved bills.",
      evidence: [{ label: "Bill", value: "ES-INV-26-1187 · 15 Nov 2026 · MYR 4,955.50", href: `documents/${REVIEW_ID}` },
        { label: "Next step", value: "Check the quantities against the purchase order.", href: null }],
      actions: [{ label: "Open record", method: "LINK", path: `documents/${REVIEW_ID}`, body: null },
        { label: "Looks fine", method: "POST", path: "/api/anomalies/findings/f1a2b3c4d5e6f7a8b903/decision", body: { decision: "looks_fine", period: "2026-11" }, confirm: "Mark this as checked and fine?" },
        { label: "Needs follow-up", method: "POST", path: "/api/anomalies/findings/f1a2b3c4d5e6f7a8b903/decision", body: { decision: "needs_follow_up", period: "2026-11" } }],
      basis: null, draft: null,
      review: { findingId: "f1a2b3c4d5e6f7a8b903", check: "SR-AMOUNT", checkName: "Unusual amount for this supplier", period: "2026-11",
        record: { label: "Bill", number: "ES-INV-26-1187", party: "Example Supplies Sdn Bhd", date: "2026-11-15", amount: "4955.50", currency: "MYR", href: `documents/${REVIEW_ID}` },
        comparison: { type: "amount", currency: "MYR", this: "4955.50", usual: "1320.00", ratio: "3.8", outOf: 6, basis: "median of the last 6 approved bills",
          history: [{ number: "ES-INV-26-0961", date: "2026-08-12", amount: "1185.00" }, { number: "ES-INV-26-1014", date: "2026-09-10", amount: "1298.40" },
            { number: "ES-INV-26-1058", date: "2026-10-09", amount: "1341.60" }, { number: "ES-INV-26-1102", date: "2026-11-10", amount: "1320.00" }] },
        nextStep: "Check the quantities against the purchase order.", decision: null } },
    { id: "f1a2b3c4d5e6f7a8b904", kind: "EXCEPTION_GROUP", severity: "medium", title: "2 documents: the due date is not printed",
      why: "2 documents share the same open exception (EX-001). Fill the due date once you have checked each document.",
      evidence: [{ label: "BL-0061", value: "Contoh Utilities Sdn Bhd · 2026-11-30", href: `documents/${docId(2)}` },
        { label: "PB-0148", value: "Kedai Contoh Enterprise · 2026-12-08", href: `documents/${docId(13)}` }],
      actions: [{ label: "Open exceptions", method: "LINK", path: "exceptions", body: null },
        { label: "Open first document", method: "LINK", path: `documents/${docId(2)}`, body: null }], basis: null, draft: null },
    { id: "f1a2b3c4d5e6f7a8b905", kind: "BANK_MATCH", severity: "medium", title: "Bank match · 2026-12-08 MYR 1,320.00 → ES-INV-26-1102",
      why: "Suggested because: same amount and currency; a reference number on the record appears on the bank line. Confirming only matches; post the payment as usual.",
      evidence: [{ label: "Bank line", value: "2026-12-08 · MYR 1,320.00 · IBG EXAMPLE SUPPLIES ES-INV-26-1102", href: "reconciliation?status=unmatched" },
        { label: "PB-0139", value: "Example Supplies Sdn Bhd · ES-INV-26-1102 · outstanding MYR 1,320.00", href: `documents/${docId(8)}` },
        { label: "Why", value: "Rule, Match", href: null }],
      actions: [{ label: "Confirm match", method: "POST", path: "/api/bank/reconciliation/decisions",
        body: { candidateId: "abababab-abab-4bab-8bab-abababababab", decision: "confirmed", expectedRevision: 1, postPayment: false },
        confirm: "Match this bank line to ES-INV-26-1102? Posting stays a separate step." },
        { label: "Review on Reconcile page", method: "LINK", path: "reconciliation?status=unmatched", body: null }], basis: ["Rule", "Match"], draft: null },
    { id: "f1a2b3c4d5e6f7a8b906", kind: "CLOSE_BLOCKER", severity: "medium", title: "Close November 2026: 2 checks block · 7 of 9 checks pass",
      why: "These checks stop the month from being signed off. The close page lists every check.",
      evidence: [{ label: "Nothing waiting for review", value: "1 November document still has an open exception.", href: "exceptions" },
        { label: "Every bank line matched", value: "1 bank line in November 2026 still to match, classify or ignore.", href: "reconciliation?status=unmatched&period=2026-11" }],
      actions: [{ label: "Open exceptions", method: "LINK", path: "exceptions", body: null },
        { label: "Open close assistant", method: "LINK", path: "close?period=2026-11", body: null }], basis: null, draft: null,
      close: { period: { code: "2026-11", label: "November 2026", startsOn: "2026-11-01", endsOn: "2026-11-30", status: "open" },
        passed: 7, total: 9, percent: 78, scoreLabel: "7 of 9 checks pass", blocking: 2, ready: false, missingDocuments: 0,
        headline: "Close November 2026: 2 checks block · 7 of 9 checks pass", link: { page: "close", query: "period=2026-11" } } },
  ],
});

// ---------------------------------------------------------------- Handler

const DOCUMENT_PATH = /^\/api\/documents\/([0-9a-f-]{36})(?:\/(.*))?$/;

export function handle(request: ApiRequest): unknown {
  const { method, path, query } = request;
  if (method !== "GET") return undefined;

  if (path === "/api/documents") return listDocuments(query);
  if (path === "/api/documents/excluded") return [];
  const match = DOCUMENT_PATH.exec(path);
  if (match) {
    const spec = DOCS.find((doc) => docId(doc.n) === match[1]);
    if (!spec) return undefined;
    const review = spec.n === 1;
    switch (match[2] ?? "") {
      case "": return documentJson(spec);
      case "extraction": return review ? reviewExtraction() : otherExtraction(spec);
      case "validation": return review ? reviewValidation() : otherValidation(spec);
      case "file": return review ? { __raw: { contentType: "application/pdf", body: billPdf() } }
        : { __raw: { contentType: "image/svg+xml", body: placeholderSvg(spec.displayName) } };
      case "ai-assist": return aiAssist();
      case "suggested-fixes": return [];
      case "comments": return review ? REVIEW_COMMENTS : [];
      case "kind-workflow": return { kind: spec.kind.toLowerCase(), fields: {}, overdue: false, duplicates: [], relatedNotes: [] };
      case "reviews": return reviewsFor(spec);
      case "account-suggestions": return review ? accountSuggestions() : { ...accountSuggestions(), documentId: docId(spec.n), status: "no_history", suggestion: null, alternatives: [] };
      case "posting-preview": return review ? postingPreview() : { documentId: docId(spec.n), contentRevision: spec.revision, basis: "Proposed from the values on this version.", problem: null, lines: [], sentences: [] };
      case "reconciliations": return [];
      case "status-history": return [];
      case "versions": return [];
      default: return undefined;
    }
  }
  if (path === "/api/review/lanes") return LANES_RESPONSE();
  if (path === "/api/records") return RECORDED.map(recordJson);
  if (path === "/api/exceptions") {
    const documentId = query.get("documentId");
    return documentId ? EXCEPTIONS.filter((item) => item.documentId === documentId) : EXCEPTIONS;
  }
  if (path === "/api/inbox") return INBOX();
  if (path === "/api/audit") {
    const resources = query.getAll("resource");
    return resources.length ? AUDIT.filter((item) => resources.includes(String(item.resource))) : AUDIT;
  }
  return undefined;
}
