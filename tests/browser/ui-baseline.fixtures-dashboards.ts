/**
 * Synthetic API answers for the UI-01 baseline (dashboards): Dashboard / Today, Insights, Reconciliation, the
 * notification bell and the assistant suggestions. Return undefined for a request this group does not answer.
 *
 * Everything here is made up: "Synthetic Trading Sdn Bhd", fictional suppliers and customers, fixed ids and dates.
 * The browser clock is fixed at 15 December 2026, so the data runs from January to 15 December 2026.
 * Money is kept as two-decimal strings and summed in whole sen, so every total agrees with its parts.
 */
import { mockForecast } from "../../src/features/common/insights/insights-mock";

export type ApiRequest = { method: string; path: string; query: URLSearchParams; body: unknown };

const TENANT = "11111111-1111-4111-8111-111111111111";
const AS_OF = "2026-12-15";
const CURRENCY = "MYR";
const id = (n: number) => `44444444-4444-4444-8444-${String(n).padStart(12, "0")}`;

// ---------------------------------------------------------------- money helpers (whole sen, no floating sums)
const sen = (amount: string) => {
  const [whole, fraction = ""] = amount.replace("-", "").split(".");
  const value = Number(whole) * 100 + Number(fraction.padEnd(2, "0").slice(0, 2));
  return amount.startsWith("-") ? -value : value;
};
const rm = (value: number) => {
  const sign = value < 0 ? "-" : "";
  const abs = Math.abs(value);
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
};
const sum = (amounts: string[]) => rm(amounts.reduce((total, amount) => total + sen(amount), 0));
const share = (part: string, whole: string) => ((sen(part) / sen(whole)) * 100).toFixed(2);
const display = (amount: string) => {
  const [whole, fraction] = amount.replace("-", "").split(".");
  return `RM ${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}.${fraction}`;
};

// ---------------------------------------------------------------- profit and loss, January to 15 December 2026
// [month, income, expenses]; December is the month so far.
const MONTHS: Array<[string, string, string]> = [
  ["2026-01", "38212.50", "28405.20"],
  ["2026-02", "36450.00", "27150.75"],
  ["2026-03", "41830.40", "30210.00"],
  ["2026-04", "39905.00", "29356.30"],
  ["2026-05", "43250.80", "31810.45"],
  ["2026-06", "42100.00", "30602.10"],
  ["2026-07", "41200.00", "29850.00"],
  ["2026-08", "44850.00", "31020.00"],
  ["2026-09", "39600.00", "30410.00"],
  ["2026-10", "47300.00", "33780.00"],
  ["2026-11", "46900.00", "38420.00"],
  ["2026-12", "24150.40", "19870.65"],
];
const monthEnd = (month: string) => {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
};

const INCOME_ACCOUNTS: Array<[string, string, number]> = [["4000", "Sales", 0.86], ["4100", "Delivery charges", 0.1], ["4900", "Other income", 0.04]];
const EXPENSE_ACCOUNTS: Array<[string, string, number]> = [
  ["5000", "Purchases", 0.58], ["6100", "Utilities", 0.1], ["6200", "Freight and delivery", 0.16], ["6300", "Office supplies", 0.07],
  ["6400", "Rent", 0.09],
];

/** Splits an amount over accounts by weight; the last account takes the remainder so the parts add up. */
function split(amount: string, weights: Array<[string, string, number]>) {
  const total = sen(amount);
  let used = 0;
  return weights.map(([code, name, weight], index) => {
    const part = index === weights.length - 1 ? total - used : Math.round(total * weight);
    used += part;
    return { code, name, amount: rm(part) };
  });
}

function profitAndLoss(query: URLSearchParams) {
  const fromDate = query.get("fromDate") ?? "2026-01-01";
  const toDate = query.get("toDate") ?? AS_OF;
  const granularity = (query.get("granularity") ?? "month") as "day" | "week" | "month";
  const basis = query.get("basis") === "cash" ? "cash" : "accrual";
  let periods: Array<{ period: string; currency: string; income: string; expenses: string; netProfit: string }>;
  if (granularity === "month") {
    periods = MONTHS.filter(([month]) => `${month}-01` <= toDate && monthEnd(month) >= fromDate)
      .map(([month, income, expenses]) => ({ period: `${month}-01`, currency: CURRENCY, income, expenses, netProfit: rm(sen(income) - sen(expenses)) }));
  } else {
    // Day by day: each weekday gets a share of its month's figures, the same answer every run.
    periods = [];
    for (let day = new Date(`${fromDate}T00:00:00Z`); day.toISOString().slice(0, 10) <= toDate; day.setUTCDate(day.getUTCDate() + 1)) {
      const date = day.toISOString().slice(0, 10);
      const month = MONTHS.find(([key]) => key === date.slice(0, 7));
      if (!month || day.getUTCDay() === 0 || day.getUTCDay() === 6) continue;
      const wobble = 0.8 + ((day.getUTCDate() * 37) % 40) / 100;
      const income = Math.round((sen(month[1]) / 22) * wobble);
      const expenses = Math.round((sen(month[2]) / 22) * (1.8 - wobble));
      periods.push({ period: date, currency: CURRENCY, income: rm(income), expenses: rm(expenses), netProfit: rm(income - expenses) });
    }
  }
  const income = sum(periods.map((row) => row.income));
  const expenses = sum(periods.map((row) => row.expenses));
  return {
    basis, fromDate, toDate, granularity,
    totals: periods.length ? [{ currency: CURRENCY, income, expenses, netProfit: rm(sen(income) - sen(expenses)) }] : [],
    periods,
    accrualNote: basis === "accrual" ? "Accrual basis: invoices and bills count on their posting date, paid or not." : null,
    cashBasisNote: basis === "cash" ? "Cash basis: only amounts settled through the bank are counted." : null,
    accounts: periods.length ? [
      ...split(income, INCOME_ACCOUNTS).map((row) => ({ currency: CURRENCY, accountType: "revenue", accountCode: row.code, accountName: row.name, amount: row.amount })),
      ...split(expenses, EXPENSE_ACCOUNTS).map((row) => ({ currency: CURRENCY, accountType: "expense", accountCode: row.code, accountName: row.name, amount: row.amount })),
    ] : [],
    aging: AGING,
  };
}

// ---------------------------------------------------------------- what customers owe and what we owe, 15 Dec 2026
// [bucket, receivables, receivable count, payables, payable count]
const AGEING: Array<[string, string, number, string, number]> = [
  ["overdue", "8930.00", 3, "5410.75", 3],
  ["d1_30", "17650.00", 5, "16320.40", 6],
  ["d31_60", "9880.00", 2, "11204.15", 2],
  ["d61_90", "3800.00", 1, "3110.00", 1],
  ["later", "1500.00", 1, "800.00", 1],
];
const NO_DUE_DATE = { receivables: "650.00", receivableCount: 1, payables: "420.00", payableCount: 1 };
const ON_ACCOUNT = "500.00";
const OPEN_RECEIVABLES = sum([...AGEING.map((row) => row[1]), NO_DUE_DATE.receivables]);
const OPEN_PAYABLES = sum([...AGEING.map((row) => row[3]), NO_DUE_DATE.payables]);
const OVERDUE_RECEIVABLES = AGEING[0][1];
const OVERDUE_PAYABLES = AGEING[0][3];
const OPEN_RECEIVABLE_COUNT = AGEING.reduce((total, row) => total + row[2], 0) + NO_DUE_DATE.receivableCount;
const OPEN_PAYABLE_COUNT = AGEING.reduce((total, row) => total + row[4], 0) + NO_DUE_DATE.payableCount;

const OWED = {
  available: true as const,
  asOf: AS_OF,
  receivables: {
    total: rm(sen(OPEN_RECEIVABLES) - sen(ON_ACCOUNT)), openItems: OPEN_RECEIVABLES, unallocated: ON_ACCOUNT, unposted: "0.00", onAccount: ON_ACCOUNT,
    overdue: OVERDUE_RECEIVABLES, overdueCount: AGEING[0][2], openCount: OPEN_RECEIVABLE_COUNT, asOf: AS_OF,
    basis: "Posted balance at 15 Dec 2026, as on the balance sheet: posted invoices less receipts and credits not yet allocated to an invoice.",
    note: `Open invoices ${display(OPEN_RECEIVABLES)} less ${display(ON_ACCOUNT)} received on account, not yet allocated.`,
    overdueBasis: "Open invoices past their due date at 15 Dec 2026 (ageing).",
  },
  payables: {
    total: OPEN_PAYABLES, openItems: OPEN_PAYABLES, unallocated: "0.00", unposted: "0.00", onAccount: "0.00",
    overdue: OVERDUE_PAYABLES, overdueCount: AGEING[0][4], openCount: OPEN_PAYABLE_COUNT, asOf: AS_OF,
    basis: "Posted balance at 15 Dec 2026, as on the balance sheet: posted bills less payments and credits not yet allocated to a bill.",
    note: null,
    overdueBasis: "Open bills past their due date at 15 Dec 2026 (ageing).",
  },
};

// The P&L report's open-item ageing, in the backend's bucket names (days past due). Everything not yet due is
// "not_due"; the overdue items are split by how late they are and add up to the overdue figures above.
const notDue = (column: 1 | 3) => sum(AGEING.slice(1).map((row) => row[column] as string));
const notDueCount = (column: 2 | 4) => AGEING.slice(1).reduce((total, row) => total + (row[column] as number), 0);
const LATE: Record<"accounts_receivable" | "accounts_payable", Array<[string, string, number]>> = {
  accounts_receivable: [["1_30_days", "5630.00", 2], ["31_60_days", rm(sen(OVERDUE_RECEIVABLES) - sen("5630.00")), 1]],
  accounts_payable: [["1_30_days", "4210.75", 2], ["31_60_days", rm(sen(OVERDUE_PAYABLES) - sen("4210.75")), 1]],
};
const AGING = (["accounts_receivable", "accounts_payable"] as const).flatMap((category) => {
  const receivable = category === "accounts_receivable";
  return [
    { category, currency: CURRENCY, bucket: "not_due", amount: notDue(receivable ? 1 : 3), itemCount: notDueCount(receivable ? 2 : 4) },
    { category, currency: CURRENCY, bucket: "no_due_date", amount: receivable ? NO_DUE_DATE.receivables : NO_DUE_DATE.payables,
      itemCount: receivable ? NO_DUE_DATE.receivableCount : NO_DUE_DATE.payableCount },
    ...LATE[category].map(([bucket, amount, itemCount]) => ({ category, currency: CURRENCY, bucket, amount, itemCount })),
  ];
});

// ---------------------------------------------------------------- bank lines, January to 15 December 2026
const MAIN_ACCOUNT = "5140-2231-0098";
const SAVINGS_ACCOUNT = "5140-2231-0412";
type LineSeed = {
  n: number; date: string; dir: "money_in" | "money_out"; amount: string; description: string; reference: string;
  state: "matched" | "proposed" | "unmatched" | "ignored" | "pending"; account?: string; party?: string;
};
const PARTIES_IN = ["Kedai Contoh Enterprise", "Syarikat Pelanggan Contoh Sdn Bhd", "Restoran Sampel Bersatu", "Example Retail Sdn Bhd"];
const PARTIES_OUT = ["Example Supplies Sdn Bhd", "Contoh Logistik Sdn Bhd", "Syarikat Utiliti Contoh", "Pejabat Sampel Supplies"];

// Two receipts and two payments a month from January to November, all matched; then December as it stands today.
const HISTORY: LineSeed[] = MONTHS.slice(0, 11).flatMap(([month, income, expenses], index): LineSeed[] => {
  const m = index + 1;
  const receiptA = rm(Math.round(sen(income) * 0.52));
  const receiptB = rm(Math.round(sen(income) * 0.31));
  const paymentA = rm(Math.round(sen(expenses) * 0.47));
  const paymentB = rm(Math.round(sen(expenses) * 0.29));
  return [
    { n: m * 10 + 1, date: `${month}-06`, dir: "money_in", amount: receiptA, description: `IBG CR ${PARTIES_IN[index % 4].toUpperCase()}`, reference: `INV-26${String(m).padStart(2, "0")}1`, state: "matched", party: PARTIES_IN[index % 4] },
    { n: m * 10 + 2, date: `${month}-12`, dir: "money_out", amount: paymentA, description: `IBG DR ${PARTIES_OUT[index % 4].toUpperCase()}`, reference: `PV-26${String(m).padStart(2, "0")}1`, state: "matched", party: PARTIES_OUT[index % 4] },
    { n: m * 10 + 3, date: `${month}-19`, dir: "money_in", amount: receiptB, description: `DUITNOW CR ${PARTIES_IN[(index + 1) % 4].toUpperCase()}`, reference: `INV-26${String(m).padStart(2, "0")}2`, state: "matched", party: PARTIES_IN[(index + 1) % 4] },
    { n: m * 10 + 4, date: `${month}-25`, dir: "money_out", amount: paymentB, description: `IBG DR ${PARTIES_OUT[(index + 2) % 4].toUpperCase()}`, reference: `PV-26${String(m).padStart(2, "0")}2`, state: "matched", party: PARTIES_OUT[(index + 2) % 4] },
  ];
});
const DECEMBER: LineSeed[] = [
  { n: 121, date: "2026-12-01", dir: "money_out", amount: "3500.00", description: "STANDING INSTR RENT PREMIS CONTOH", reference: "RENT-DEC26", state: "matched", party: "Hartanah Contoh Sdn Bhd" },
  { n: 122, date: "2026-12-02", dir: "money_in", amount: "6820.00", description: "IBG CR KEDAI CONTOH ENTERPRISE", reference: "INV-2611-014", state: "matched", party: "Kedai Contoh Enterprise" },
  { n: 123, date: "2026-12-03", dir: "money_out", amount: "4185.50", description: "IBG DR EXAMPLE SUPPLIES SDN BHD", reference: "PV-2612-001", state: "pending", party: "Example Supplies Sdn Bhd" },
  { n: 124, date: "2026-12-05", dir: "money_in", amount: "2450.00", description: "DUITNOW CR RESTORAN SAMPEL BERSATU", reference: "INV-2611-019", state: "matched", party: "Restoran Sampel Bersatu" },
  { n: 125, date: "2026-12-08", dir: "money_out", amount: "2150.40", description: "JOMPAY SYARIKAT UTILITI CONTOH", reference: "UTIL-112026", state: "proposed", party: "Syarikat Utiliti Contoh" },
  { n: 126, date: "2026-12-09", dir: "money_in", amount: "5300.00", description: "IBG CR SYARIKAT PELANGGAN CONTOH", reference: "INV-2611-022", state: "proposed", party: "Syarikat Pelanggan Contoh Sdn Bhd" },
  { n: 127, date: "2026-12-10", dir: "money_out", amount: "18.00", description: "SERVICE CHARGE IBG", reference: "FEE-1210", state: "ignored" },
  { n: 128, date: "2026-12-11", dir: "money_out", amount: "1260.00", description: "IBG DR CONTOH LOGISTIK SDN BHD", reference: "PV-2612-004", state: "unmatched" },
  { n: 129, date: "2026-12-12", dir: "money_in", amount: "3975.60", description: "CASH DEPOSIT CDM 0412", reference: "CDM-1212", state: "unmatched" },
  { n: 130, date: "2026-12-14", dir: "money_out", amount: "865.30", description: "FPX PEJABAT SAMPEL SUPPLIES", reference: "FPX-88213", state: "unmatched" },
  { n: 131, date: "2026-12-14", dir: "money_in", amount: "1200.00", description: "TRANSFER FROM SAVINGS", reference: "TRF-1214", state: "unmatched", account: SAVINGS_ACCOUNT },
];
const LINE_SEEDS = [...HISTORY, ...DECEMBER];

function bankLine(seed: LineSeed) {
  const matched = seed.state === "matched" || seed.state === "pending";
  const recordNumber = seed.n;
  const candidate = seed.state === "proposed" ? [{
    id: id(5000 + recordNumber), recordId: id(3000 + recordNumber), recordCode: `REC-${recordNumber}`,
    documentId: id(2000 + recordNumber), documentCode: `DOC-${recordNumber}`, revision: 1,
    category: seed.dir === "money_in" ? "ACCOUNTS_RECEIVABLE" : "ACCOUNTS_PAYABLE",
    reference: seed.reference, party: seed.party ?? null, currency: CURRENCY, amount: seed.amount, amountDelta: "0.00", dateDeltaDays: 2,
    reasons: ["EXACT_AMOUNT", "CURRENCY_MATCH", "REFERENCE_MATCH", "DIRECTION_MATCH"], evidence: {}, status: "proposed" as const,
  }] : [];
  return {
    id: id(1000 + seed.n), tenantId: TENANT, direction: seed.dir, postedDate: seed.date, valueDate: seed.date,
    description: seed.description, reference: seed.reference, amount: seed.amount,
    allocatedAmount: matched ? seed.amount : "0.00", remainingAmount: matched ? "0.00" : seed.amount,
    currency: CURRENCY,
    status: seed.state === "unmatched" ? "imported" : seed.state === "pending" ? "matched" : seed.state,
    matchStatus: seed.state === "pending" ? "matched" : seed.state,
    paymentPosted: seed.state === "matched", paymentPending: seed.state === "pending", canPostPayment: false,
    bankAccountRef: seed.account ?? MAIN_ACCOUNT,
    relatedRecordId: matched ? id(3000 + recordNumber) : null, relatedRecordCode: matched ? `REC-${recordNumber}` : null,
    relatedDocumentId: matched ? id(2000 + recordNumber) : null, relatedDocumentCode: matched ? `DOC-${recordNumber}` : null,
    recordedDocumentId: null, recordedDocumentNumber: null, recordedDocumentType: null, recordedByMatch: false,
    amountDelta: seed.state === "proposed" ? "0.00" : null,
    createdAt: `${seed.date}T02:00:00+00:00`,
    candidateId: candidate[0]?.id ?? null, expectedRevision: candidate.length ? 1 : null, candidates: candidate,
    accountId: null, costCentreId: null,
    codingDecision: seed.state === "ignored" ? "accepted" : null, codingReason: seed.state === "ignored" ? "Bank charge, coded to bank fees." : null,
    anomaly: null,
    importId: id(900 + Number(seed.date.slice(5, 7))), sourceRow: seed.n,
  };
}
const BANK_LINES = LINE_SEEDS.map(bankLine);
const toMatch = BANK_LINES.filter((line) => line.status !== "matched" && line.status !== "ignored" && !line.codingDecision);
const OPENING_BALANCE = "52480.35";

const decemberLines = BANK_LINES.filter((line) => line.postedDate.startsWith("2026-12") && line.bankAccountRef === MAIN_ACCOUNT);
const decemberIn = sum(decemberLines.filter((line) => line.direction === "money_in").map((line) => line.amount));
const decemberOut = sum(decemberLines.filter((line) => line.direction === "money_out").map((line) => line.amount));
const RECONCILIATION_PERIODS = [
  {
    id: id(701), bankAccountRef: MAIN_ACCOUNT, startsOn: "2026-12-01", endsOn: "2026-12-31",
    openingBalance: "47310.25", closingBalance: rm(sen("47310.25") + sen(decemberIn) - sen(decemberOut)),
    bookBalance: rm(sen("47310.25") + sen(decemberIn) - sen(decemberOut) - sen("3975.60") + sen("865.30")),
    statementAdjustment: "0.00", bookAdjustment: "0.00", adjustmentEvidence: null,
    moneyIn: decemberIn, moneyOut: decemberOut, expectedClosingBalance: rm(sen("47310.25") + sen(decemberIn) - sen(decemberOut)),
    statementDifference: "0.00", adjustedStatementBalance: rm(sen("47310.25") + sen(decemberIn) - sen(decemberOut)),
    adjustedBookBalance: rm(sen("47310.25") + sen(decemberIn) - sen(decemberOut) - sen("3975.60") + sen("865.30")),
    unexplainedDifference: rm(sen("3975.60") - sen("865.30")), unaccountedLines: toMatch.filter((line) => line.bankAccountRef === MAIN_ACCOUNT).length,
    status: "open", signedOffBy: null, signedOffAt: null,
  },
  {
    id: id(702), bankAccountRef: MAIN_ACCOUNT, startsOn: "2026-11-01", endsOn: "2026-11-30",
    openingBalance: "42918.60", closingBalance: "47310.25", bookBalance: "47310.25", statementAdjustment: "0.00", bookAdjustment: "0.00",
    adjustmentEvidence: null, moneyIn: "39087.00", moneyOut: "34695.35", expectedClosingBalance: "47310.25", statementDifference: "0.00",
    adjustedStatementBalance: "47310.25", adjustedBookBalance: "47310.25", unexplainedDifference: "0.00", unaccountedLines: 0,
    status: "completed", signedOffBy: "Farid Ismail", signedOffAt: "2026-12-04T03:15:00+00:00",
  },
];

// ---------------------------------------------------------------- Today / Dashboard summary
const link = (page: string, query: string | null) => ({ page, query });
/** The page reads neither `role` nor `scope`, so one answer serves both roles. */
function homeSummary() {
  const scope = "yours";
  const role = "ACCOUNTANT";
  return {
    asOf: AS_OF,
    currency: CURRENCY,
    role,
    tiles: {
      toReview: { available: true, scope, count: 6, link: link("documents", "lane=to-review") },
      readyToApprove: { available: true, scope, count: 3, link: link("documents", "lane=ready") },
      needsFixing: { available: true, scope, count: 2, topReasons: [{ code: "EX-008", documents: 1 }, { code: "TOTAL", documents: 1 }], link: link("documents", "lane=needs-fixing") },
      waitingApproval: { available: true, scope, count: 4, link: link("documents", "lane=waiting-approval") },
      bankToMatch: {
        available: true, scope: "company", count: toMatch.length,
        moneyIn: toMatch.filter((line) => line.direction === "money_in").length, moneyOut: toMatch.filter((line) => line.direction === "money_out").length,
        link: link("reconciliation", "status=unmatched"),
      },
      billsDueSoon: { available: true, scope: "company", count: 4, amount: "6845.20", currency: CURRENCY, otherCurrencyCount: 0, days: 7, noDueDate: NO_DUE_DATE.payableCount,
        link: link("records", `category=ACCOUNTS_PAYABLE&due=next-7-days&asOf=${AS_OF}`) },
      billsOverdue: { available: true, scope: "company", count: AGEING[0][4], amount: OVERDUE_PAYABLES, currency: CURRENCY, otherCurrencyCount: 0, noDueDate: 0,
        link: link("records", `category=ACCOUNTS_PAYABLE&due=overdue&asOf=${AS_OF}`) },
      invoicesOverdue: { available: true, scope: "company", count: AGEING[0][2], amount: OVERDUE_RECEIVABLES, currency: CURRENCY, otherCurrencyCount: 0, noDueDate: 0,
        link: link("records", `category=ACCOUNTS_RECEIVABLE&due=overdue&asOf=${AS_OF}`) },
      journalsToPost: { available: true, scope: "company", count: 3, draftJournals: 1, link: link("records", "posting=to-post") },
      paymentsToPost: { available: true, scope: "company", count: BANK_LINES.filter((line) => line.paymentPending).length, link: link("reconciliation", "status=to-post") },
    },
    monthEnd: {
      available: true, scope: "company",
      period: { code: "FY26-12", startsOn: "2026-12-01", endsOn: "2026-12-31", status: "open", source: "accounting_period" },
      steps: [
        { key: "reviewed", available: true, done: 18, total: 24, basis: "Documents uploaded in this period that were checked.", link: link("documents", "lane=to-review") },
        { key: "matched", available: true, done: decemberLines.length - toMatch.length, total: decemberLines.length, basis: "Bank lines dated in this period.", link: link("reconciliation", "status=unmatched") },
        { key: "posted", available: true, done: 14, total: 17, basis: "Approved records dated in this period.", link: link("records", "posting=to-post") },
        { key: "reconciled", available: true, done: 0, total: 1, basis: "Bank reconciliation periods covering this month that are completed.", link: link("reconciliation", null) },
      ],
    },
    owed: OWED,
    close: {
      available: true,
      period: { code: "FY26-11", label: "November 2026", startsOn: "2026-11-01", endsOn: "2026-11-30", status: "open" },
      passed: 7, total: 9, percent: 78, scoreLabel: "7 of 9 checks pass", blocking: 2, ready: false,
      blockingChecks: [
        { key: "journals_posted", title: "Approved records not posted", detail: "2 approved bills dated in November are not posted to the ledger.", fix: { label: "Post records", path: "records?posting=to-post" } },
        { key: "documents_reviewed", title: "Documents still to check", detail: "1 supplier bill dated in November is still waiting for review.", fix: { label: "Review documents", path: "documents?lane=to-review" } },
      ],
      missingDocuments: 1,
      headline: "Close November 2026: 2 checks block · 7 of 9 checks pass",
      link: link("close", "period=FY26-11"),
    },
  };
}

// ---------------------------------------------------------------- Insights for December 2026 (to 15 December)
const SUPPLIERS: Array<[string, string, number, string, string]> = [
  // [supplier, amount, entries, account code, account name]
  ["Example Supplies Sdn Bhd", "7420.00", 9, "5000", "Purchases"],
  ["Kedai Borong Contoh", "4185.50", 6, "5000", "Purchases"],
  ["Contoh Logistik Sdn Bhd", "3260.00", 4, "6200", "Freight and delivery"],
  ["Syarikat Utiliti Contoh", "2150.40", 1, "6100", "Utilities"],
  ["Pejabat Sampel Supplies", "1530.00", 3, "6300", "Office supplies"],
];
const OTHER_SPEND = "1324.75";
const DECEMBER_EXPENSES = MONTHS[11][2];
const DECEMBER_INCOME = MONTHS[11][1];
const CATEGORIES = [...new Set(SUPPLIERS.map((row) => row[3]))].map((code) => {
  const rows = SUPPLIERS.filter((row) => row[3] === code);
  return { code, name: rows[0][4], amount: sum(rows.map((row) => row[1])) };
}).sort((a, b) => sen(b.amount) - sen(a.amount));

function insightsOverview(period: string) {
  const buckets = [
    ["overdue", "Already due", null, "2026-12-14"],
    ["d1_30", "1-30 days", "2026-12-15", "2027-01-14"],
    ["d31_60", "31-60 days", "2027-01-15", "2027-02-13"],
    ["d61_90", "61-90 days", "2027-02-14", "2027-03-15"],
    ["later", "After 90 days", "2027-03-16", null],
  ].map(([key, label, from, to], index) => {
    const [, receivables, receivableCount, payables, payableCount] = AGEING[index];
    return { key, label, from, to, receivables, payables, net: rm(sen(receivables) - sen(payables)), receivableCount, payableCount };
  });
  const horizon = (days: number, date: string, upTo: number) => {
    const receivablesDue = sum(buckets.slice(0, upTo + 1).map((bucket) => bucket.receivables as string));
    const payablesDue = sum(buckets.slice(0, upTo + 1).map((bucket) => bucket.payables as string));
    return { days, date, receivablesDue, payablesDue, net: rm(sen(receivablesDue) - sen(payablesDue)),
      projectedBalance: rm(sen(OPENING_BALANCE) + sen(receivablesDue) - sen(payablesDue)) };
  };
  return {
    period, fromDate: `${period}-01`, toDate: AS_OF, asOf: AS_OF, currency: CURRENCY, generatedAt: "2026-12-15T01:20:00+00:00",
    owed: OWED,
    forecast: {
      kind: "projection",
      basis: "Projection from recorded due dates: the bank and cash balance today, plus open invoices and minus open bills by the due date on each. It is not a prediction of when anything is paid.",
      asOf: AS_OF,
      openingBalance: OPENING_BALANCE,
      bankAccounts: [
        { accountId: id(801), code: "1010", name: "Current account …0098", balance: "48906.10" },
        { accountId: id(802), code: "1020", name: "Savings account …0412", balance: rm(sen(OPENING_BALANCE) - sen("48906.10")) },
      ],
      buckets,
      noDueDate: { ...NO_DUE_DATE, note: "These open items have no recorded due date, so they are not in the forecast." },
      horizons: [horizon(30, "2027-01-14", 1), horizon(60, "2027-02-13", 2), horizon(90, "2027-03-15", 3)],
      totals: { openReceivables: OPEN_RECEIVABLES, openPayables: OPEN_PAYABLES },
    },
    spendBySupplier: {
      total: DECEMBER_EXPENSES,
      items: [
        ...SUPPLIERS.map(([name, amount, entries]) => ({ name, amount, share: share(amount, DECEMBER_EXPENSES), entries, isOther: false })),
        { name: "Other suppliers and costs", amount: OTHER_SPEND, share: share(OTHER_SPEND, DECEMBER_EXPENSES), entries: 5, isOther: true },
      ],
    },
    spendByCategory: {
      total: DECEMBER_EXPENSES,
      items: [
        ...CATEGORIES.map((row) => ({ accountId: id(600 + Number(row.code.slice(0, 2))), code: row.code, name: row.name, amount: row.amount, share: share(row.amount, DECEMBER_EXPENSES), isOther: false })),
        { accountId: null, code: null, name: "Other accounts", amount: OTHER_SPEND, share: share(OTHER_SPEND, DECEMBER_EXPENSES), isOther: true },
      ],
    },
    trend: {
      months: MONTHS.slice(6).map(([month, revenue, expenses]) => ({
        month, fromDate: `${month}-01`, toDate: month === "2026-12" ? AS_OF : monthEnd(month),
        revenue, expenses, net: rm(sen(revenue) - sen(expenses)), partial: month === "2026-12",
      })),
    },
    anomalies: [
      {
        id: "an-1", kind: "supplier", subject: "Example Supplies Sdn Bhd", metric: "spend", month: "2026-12",
        value: "7420.00", median: "3150.00", lower: "0.00", upper: "5600.00", direction: "high", score: "4.6", basis: "own_history",
        reason: "Example Supplies Sdn Bhd spend of RM 7,420.00 in Dec 2026 is far above its usual RM 3,150.00 (expected range RM 0.00 to RM 5,600.00).",
      },
      {
        id: "an-2", kind: "month", subject: "Nov 2026", metric: "expenses", month: "2026-11",
        value: "38420.00", median: "30410.00", lower: "26800.00", upper: "34900.00", direction: "high", score: "4.1", basis: "months",
        reason: "Expenses of RM 38,420.00 in Nov 2026 is higher than the usual RM 30,410.00 (expected range RM 26,800.00 to RM 34,900.00).",
      },
    ],
    anomalyMethod: "Robust band: median plus or minus 3.5 / 0.6745 x MAD (modified z-score 3.5). Needs at least 5 earlier points.",
  };
}

// The comparison period is 1 to 15 November 2026 (same days).
const NOV_SAME_DAYS = { income: "22480.00", expenses: "18130.20" };
function commentary(period: string) {
  const pnl = `/reports/profit-and-loss?fromDate=2026-12-01&toDate=${AS_OF}`;
  const pnlLast = "/reports/profit-and-loss?fromDate=2026-11-01&toDate=2026-11-15";
  const balance = `/reports/balance-sheet?asOf=${AS_OF}`;
  const payables = `/reports/ageing?type=payables&asOf=${AS_OF}`;
  const net = rm(sen(DECEMBER_INCOME) - sen(DECEMBER_EXPENSES));
  const netLast = rm(sen(NOV_SAME_DAYS.income) - sen(NOV_SAME_DAYS.expenses));
  const change = (now: string, then: string) => rm(sen(now) - sen(then));
  const percent = (now: string, then: string) => (Math.abs(sen(now) - sen(then)) / Math.abs(sen(then)) * 100).toFixed(1);
  const way = (now: string, then: string): "up" | "down" | "flat" => (sen(now) > sen(then) ? "up" : sen(now) < sen(then) ? "down" : "flat");
  const salesChange = change(DECEMBER_INCOME, NOV_SAME_DAYS.income);
  const costChange = change(DECEMBER_EXPENSES, NOV_SAME_DAYS.expenses);
  const netChange = change(net, netLast);
  const abs = (amount: string) => amount.replace("-", "");
  // [label, value, unit, href, direction?]
  const facts: Array<[string, string | number, string, string, ("up" | "down" | "flat")?]> = [
    ["Reporting period", "December 2026 so far", "text", pnl],
    ["Comparison period", "November 2026 (same days)", "text", pnlLast],
    ["Sales this period", DECEMBER_INCOME, "MYR", pnl],
    ["Sales in the comparison period", NOV_SAME_DAYS.income, "MYR", pnlLast],
    ["Change in sales on the comparison period", abs(salesChange), "MYR", pnl, way(DECEMBER_INCOME, NOV_SAME_DAYS.income)],
    ["Change in sales on the comparison period, percent", percent(DECEMBER_INCOME, NOV_SAME_DAYS.income), "percent", pnl, way(DECEMBER_INCOME, NOV_SAME_DAYS.income)],
    ["Expenses this period", DECEMBER_EXPENSES, "MYR", pnl],
    ["Expenses in the comparison period", NOV_SAME_DAYS.expenses, "MYR", pnlLast],
    ["Change in expenses on the comparison period", abs(costChange), "MYR", pnl, way(DECEMBER_EXPENSES, NOV_SAME_DAYS.expenses)],
    ["Change in expenses on the comparison period, percent", percent(DECEMBER_EXPENSES, NOV_SAME_DAYS.expenses), "percent", pnl, way(DECEMBER_EXPENSES, NOV_SAME_DAYS.expenses)],
    ["Net result this period", net, "MYR", pnl],
    ["Net result in the comparison period", netLast, "MYR", pnlLast],
    ["Change in net result on the comparison period", abs(netChange), "MYR", pnl, way(net, netLast)],
    ["Supplier with the biggest change, number 1", "Example Supplies Sdn Bhd", "text", pnl],
    ["Supplier 1 this period", "7420.00", "MYR", pnl],
    ["Bank and cash balance at the end of the period", OPENING_BALANCE, "MYR", balance],
    ["We owe suppliers in total", OPEN_PAYABLES, "MYR", payables],
    ["We owe suppliers: overdue amount", OVERDUE_PAYABLES, "MYR", payables],
    ["We owe suppliers: number of overdue items", AGEING[0][4], "count", payables],
  ];
  const shown = (value: string | number, unit: string) => (unit === "MYR" ? display(String(value)) : unit === "percent" ? `${value}%` : String(value));
  const f = (index: number) => shown(facts[index - 1][1], facts[index - 1][2]);
  const paragraphs: Array<[string, number[]]> = [
    [`Sales for December 2026 so far were ${f(3)}, up ${f(5)} (${f(6)}) on November 2026 (same days), while expenses rose by ${f(9)} (${f(10)}) to ${f(7)}.`, [1, 3, 5, 6, 2, 9, 10, 7]],
    [`The net result was ${f(11)}, down ${f(13)} on ${f(12)}. Example Supplies Sdn Bhd accounted for ${f(15)} of the spending, well above its usual level.`, [11, 13, 12, 14, 15]],
    [`Bank and cash stood at ${f(16)}. We owe suppliers ${f(17)}, of which ${f(18)} across ${f(19)} bills is overdue.`, [16, 17, 18, 19]],
  ];
  return {
    period, fromDate: `${period}-01`, toDate: AS_OF, asOf: AS_OF,
    paragraphs: paragraphs.map(([text, ids]) => ({ text, factIds: ids.map((n) => `f${n}`) })),
    facts: facts.map(([label, value, unit, href, direction], index) => ({
      id: `f${index + 1}`, label, value, unit, display: shown(value, unit), href, ...(direction ? { direction } : {}),
    })),
    generatedAt: "2026-12-15T01:21:00+00:00",
    fallback: false, fallbackReason: null,
    label: "AI draft commentary. Check it against the figures before you send it.",
    cached: true, partialPeriod: true,
  };
}

// ---------------------------------------------------------------- notifications and assistant suggestions
const NOTIFICATIONS = [
  { id: id(401), type: "DOCUMENT_APPROVED", title: "Bill approved", message: "Supplier bill BILL-2612-007 from Example Supplies Sdn Bhd was approved.", resource: `/workspace/documents/${id(2201)}`, read: false, createdAt: "2026-12-15T00:55:00+00:00" },
  { id: id(402), type: "BANK_IMPORT", title: "Bank statement imported", message: "11 lines from account …0098 were imported; 2 exact matches need review.", resource: "/workspace/reconciliation", read: false, createdAt: "2026-12-14T09:10:00+00:00" },
  { id: id(403), type: "DOCUMENT_RETURNED", title: "Document returned", message: "Invoice INV-2612-003 was returned: the total does not match the line items.", resource: `/workspace/documents/${id(2202)}`, read: true, createdAt: "2026-12-12T06:40:00+00:00" },
];
const SUGGESTIONS: Record<string, string[]> = {
  dashboard: ["What needs my attention this month?", "Which bills are due in the next 7 days?", "How much cash do we have?", "Who are our top suppliers this year?"],
  insights: ["Why are expenses higher this month?", "Which supplier grew the most?", "When will cash be lowest in the next 90 days?", "Which customers are overdue?"],
  reconciliation: ["Which bank lines are not matched yet?", "Why was this line matched to that invoice?", "What is left to reconcile for December?"],
};

// ---------------------------------------------------------------- the handler
const PLATFORM_HOLDS = [
  { id: id(901), scope: "company", tenantId: TENANT, companyName: "Synthetic Trading Sdn Bhd", reason: "Synthetic check of supplier matching before it runs again.", placedBy: "22222222-2222-4222-8222-222222222203", placedByName: "Platform Admin", placedAt: "2026-12-14 03:00:00+00:00", inForce: true, liftedBy: null, liftedByName: null, liftedAt: null, liftReason: null },
  { id: id(902), scope: "all", tenantId: null, companyName: null, reason: "Synthetic maintenance window.", placedBy: "22222222-2222-4222-8222-222222222203", placedByName: "Platform Admin", placedAt: "2026-11-02 03:00:00+00:00", inForce: false, liftedBy: "22222222-2222-4222-8222-222222222203", liftedByName: "Platform Admin", liftedAt: "2026-11-02 05:00:00+00:00", liftReason: "Done." },
];

/** FE-14: the books of November agree on all five checks (LED-02's shape). */
export function booksBalance() {
  const pair = (left: string, right: string, amount: number) => [{ label: left, amount }, { label: right, amount }];
  const agreed = { state: "balances", difference: 0, reason: null, hint: null, note: null };
  const account = { bankAccountRef: MAIN_ACCOUNT, state: "balances", reason: null, hint: null };
  return {
    period: { code: "FY26-11", label: "November 2026", startsOn: "2026-11-01", endsOn: "2026-11-30" }, asOf: "2026-11-30", currency: CURRENCY,
    checks: [
      { ...agreed, key: "debits-equal-credits", title: "Debits equal credits", figures: pair("Debit balances", "Credit balances", 486210.45) },
      { ...agreed, key: "payables-control", title: "Payables account equals the open supplier bills", figures: pair("Payables account in the ledger", "Open supplier bills", 37265.3) },
      { ...agreed, key: "receivables-control", title: "Receivables account equals the open customer invoices", figures: pair("Receivables account in the ledger", "Open customer invoices", 41910) },
      { ...agreed, key: "bank-balance", title: "Bank account in the ledger equals the statement", figures: pair("Bank balance in the ledger", "Statement balance with the unmatched lines", 52380.15),
        lines: [{ ...account, label: "Current account …0001", figures: pair("Bank balance in the ledger", "Statement balance with the unmatched lines", 52380.15) }] },
      { ...agreed, key: "opening-continuity", title: "The period opens where the last one closed", figures: pair("Where the last period closed", "Where this period opens", 98240),
        note: "Compared for the bank accounts only: no closing figure of the other accounts is saved.",
        lines: [
          { ...account, label: "Current account …0001", figures: pair("Last statement closing balance", "This statement opening balance", 49120) },
          { ...account, label: "Current account …0001", figures: pair("Book balance entered in that reconciliation", "Ledger balance on that day now", 49120) },
        ] },
    ],
  };
}

export function handle(request: ApiRequest): unknown {
  const { method, path, query } = request;
  if (method !== "GET") return undefined;
  if (path === "/api/home/summary") return homeSummary();
  if (/^\/api\/close\/[^/]+\/books-balance$/.test(path)) return booksBalance();
  if (path === "/api/ledger/profit-and-loss") return profitAndLoss(query);
  if (path === "/api/bank/transactions") {
    const direction = query.get("direction");
    return direction ? BANK_LINES.filter((line) => line.direction === direction) : BANK_LINES;
  }
  if (path.startsWith("/api/bank/transactions/")) {
    const [, , , , lineId, tail] = path.split("/");
    const line = BANK_LINES.find((row) => row.id === lineId);
    if (!line) return undefined;
    if (!tail) return { ...line, billPayableAccountId: null };
    if (tail === "payment-preview") return { canPost: false, blockedReason: "Only a local admin can post payments.", journalDate: line.postedDate, periodCode: "FY26-12", lines: [] };
    return [];
  }
  if (path === "/api/bank/reconciliation/periods") return RECONCILIATION_PERIODS;
  if (path === "/api/agents/forecast") return mockForecast(AS_OF, sen(OPENING_BALANCE));
  if (path === "/api/insights/overview") return insightsOverview(query.get("period") ?? "2026-12");
  if (path === "/api/insights/commentary") return commentary(query.get("period") ?? "2026-12");
  if (path === "/api/notifications") return NOTIFICATIONS;
  // UI-09: the Super Admin's dashboard lists the platform stops in force; one here is, one was lifted.
  if (path === "/api/agents/policy/platform/holds") return { items: PLATFORM_HOLDS };
  if (path === "/api/assistant/suggestions") {
    const page = query.get("page") ?? "dashboard";
    return { suggestions: SUGGESTIONS[page] ?? SUGGESTIONS.dashboard };
  }
  return undefined;
}
