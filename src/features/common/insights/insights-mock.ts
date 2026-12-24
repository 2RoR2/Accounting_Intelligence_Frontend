/**
 * Synthetic insights responses, in the shape the backend returns (docs/api/insights-reports.md). Used only when
 * NEXT_PUBLIC_INSIGHTS_MOCK=1 (local design work without a backend) and by the tests. Never shipped as live data.
 */
import { plainAmount } from "@/lib/format";
const cents = (value: number) => plainAmount(value);

// [key, label, from, to, receivables, payables, receivableCount, payableCount]
const BUCKETS: Array<[string, string, string | null, string | null, number, number, number, number]> = [
  ["overdue", "Already due", null, "2026-11-27", 3150, 4620.5, 2, 3],
  ["d1_30", "1-30 days", "2026-11-28", "2026-12-27", 16550, 17350, 6, 7],
  ["d31_60", "31-60 days", "2026-12-28", "2027-01-26", 9800, 12740.25, 4, 5],
  ["d61_90", "61-90 days", "2027-01-27", "2027-02-25", 5200, 3980, 2, 2],
  ["later", "After 90 days", "2027-02-26", null, 2400, 0, 1, 0],
];

export function mockOverview(period: string) {
  const opening = 38250;
  const sum = (index: number, field: 4 | 5) => BUCKETS.slice(0, index + 1).reduce((total, bucket) => total + bucket[field], 0);
  const horizon = (days: number, date: string, index: number) => {
    const receivables = sum(index, 4);
    const payables = sum(index, 5);
    return { days, date, receivablesDue: cents(receivables), payablesDue: cents(payables), net: cents(receivables - payables), projectedBalance: cents(opening + receivables - payables) };
  };
  return {
    period,
    fromDate: `${period}-01`,
    toDate: "2026-11-27",
    asOf: "2026-11-27",
    currency: "MYR",
    generatedAt: "2026-11-27T02:30:00+00:00",
    // The shared "owed" figures (audit #7): the same block as the Dashboard and the Business summary.
    owed: {
      asOf: "2026-11-27",
      receivables: { total: "37850.00", openItems: "38350.00", unallocated: "500.00", unposted: "0.00", onAccount: "500.00", overdue: "9420.00", overdueCount: 3, openCount: 9,
        basis: "Posted balance at 27 Nov 2026, as on the balance sheet: posted invoices less receipts and credits not yet allocated to an invoice.",
        note: "Open invoices RM 38,350.00 less RM 500.00 received on account, not yet allocated.", overdueBasis: "Open invoices past their due date at 27 Nov 2026 (ageing)." },
      payables: { total: "39551.25", openItems: "39551.25", unallocated: "0.00", unposted: "0.00", onAccount: "0.00", overdue: "6120.75", overdueCount: 2, openCount: 11,
        basis: "Posted balance at 27 Nov 2026, as on the balance sheet: posted bills less payments and credits not yet allocated to a bill.",
        note: null, overdueBasis: "Open bills past their due date at 27 Nov 2026 (ageing)." },
    },
    forecast: {
      kind: "projection",
      basis: "Projection from recorded due dates: the bank and cash balance today, plus open invoices and minus open bills by the due date on each. It is not a prediction of when anything is paid.",
      asOf: "2026-11-27",
      openingBalance: cents(opening),
      bankAccounts: [{ accountId: "b1", code: "1010", name: "Maybank Current", balance: cents(opening) }],
      buckets: BUCKETS.map(([key, label, from, to, receivables, payables, receivableCount, payableCount]) => ({
        key, label, from, to, receivables: cents(receivables), payables: cents(payables), net: cents(receivables - payables), receivableCount, payableCount,
      })),
      noDueDate: {
        receivables: "1250.00", payables: "860.50", receivableCount: 1, payableCount: 2,
        note: "These open items have no recorded due date, so they are not in the forecast.",
      },
      horizons: [horizon(30, "2026-12-27", 1), horizon(60, "2027-01-26", 2), horizon(90, "2027-02-25", 3)],
      totals: { openReceivables: "38350.00", openPayables: "39551.25" },
    },
    spendBySupplier: {
      total: "33716.45",
      items: [
        { name: "Seladah Hardware Sdn Bhd", amount: "12410.00", share: "36.81", entries: 14, isOther: false },
        { name: "Meranti Paints Trading", amount: "9120.50", share: "27.05", entries: 9, isOther: false },
        { name: "Tenaga Nasional Berhad", amount: "4310.00", share: "12.78", entries: 1, isOther: false },
        { name: "Kuching Logistics", amount: "3875.75", share: "11.50", entries: 5, isOther: false },
        { name: "Borneo Office Supplies", amount: "2240.00", share: "6.64", entries: 3, isOther: false },
        { name: "Other suppliers and costs", amount: "1760.20", share: "5.22", entries: 4, isOther: true },
      ],
    },
    spendByCategory: {
      total: "33716.45",
      items: [
        { accountId: "a-5000", code: "5000", name: "Purchases", amount: "21530.50", share: "63.86", isOther: false },
        { accountId: "a-6100", code: "6100", name: "Utilities", amount: "4310.00", share: "12.78", isOther: false },
        { accountId: "a-6200", code: "6200", name: "Freight and delivery", amount: "3875.75", share: "11.50", isOther: false },
        { accountId: "a-6300", code: "6300", name: "Office supplies", amount: "2240.00", share: "6.64", isOther: false },
        { accountId: null, code: null, name: "Other accounts", amount: "1760.20", share: "5.22", isOther: true },
      ],
    },
    trend: {
      months: [
        { month: "2026-06", fromDate: "2026-06-01", toDate: "2026-06-30", revenue: "41200.00", expenses: "29850.00", net: "11350.00", partial: false },
        { month: "2026-07", fromDate: "2026-07-01", toDate: "2026-07-31", revenue: "44850.00", expenses: "31020.00", net: "13830.00", partial: false },
        { month: "2026-08", fromDate: "2026-08-01", toDate: "2026-08-31", revenue: "39600.00", expenses: "30410.00", net: "9190.00", partial: false },
        { month: "2026-09", fromDate: "2026-09-01", toDate: "2026-09-30", revenue: "47300.00", expenses: "33780.00", net: "13520.00", partial: false },
        { month: "2026-10", fromDate: "2026-10-01", toDate: "2026-10-31", revenue: "43150.00", expenses: "35260.00", net: "7890.00", partial: false },
        { month: "2026-11", fromDate: "2026-11-01", toDate: "2026-11-27", revenue: "46900.00", expenses: "38420.00", net: "8480.00", partial: true },
      ],
    },
    anomalies: [
      {
        id: "a1", kind: "supplier", subject: "Seladah Hardware Sdn Bhd", metric: "spend", month: "2026-10",
        value: "6980.00", median: "1500.00", lower: "0.00", upper: "3100.00", direction: "high", score: "5.8", basis: "own_history",
        reason: "Seladah Hardware Sdn Bhd spend of RM 6,980.00 in Oct 2026 is far above its usual RM 1,500.00 (expected range RM 0.00 to RM 3,100.00).",
      },
      {
        id: "a2", kind: "month", subject: "Nov 2026", metric: "expenses", month: "2026-11",
        value: "38420.00", median: "31020.00", lower: "27100.00", upper: "35400.00", direction: "high", score: "4.1", basis: "months",
        reason: "Expenses of RM 38,420.00 in Nov 2026 is higher than the usual RM 31,020.00 (expected range RM 27,100.00 to RM 35,400.00).",
      },
    ],
    anomalyMethod: "Robust band: median plus or minus 3.5 / 0.6745 x MAD (modified z-score 3.5, as in EX-010). Needs at least 5 earlier points.",
  };
}

const PNL = "/reports/profit-and-loss?fromDate=2026-11-01&toDate=2026-11-27";
const PNL_LAST = "/reports/profit-and-loss?fromDate=2026-10-01&toDate=2026-10-27";
const BALANCE = "/reports/balance-sheet?asOf=2026-11-27";
const PAYABLES = "/reports/ageing?type=payables&asOf=2026-11-27";

// [label, value, unit, display, href, direction?] in the order and wording of the backend's build_facts.
const FACTS: Array<[string, string | number, string, string, string | null, ("up" | "down" | "flat")?]> = [
  ["Reporting period", "November 2026 so far", "text", "November 2026 so far", PNL],
  ["Comparison period", "October 2026 (same days)", "text", "October 2026 (same days)", PNL_LAST],
  ["Sales this period", "46900.00", "MYR", "RM 46,900.00", PNL],
  ["Sales in the comparison period", "43150.00", "MYR", "RM 43,150.00", PNL_LAST],
  ["Change in sales on the comparison period", "3750.00", "MYR", "RM 3,750.00", PNL, "up"],
  ["Change in sales on the comparison period, percent", "8.7", "percent", "8.7%", PNL, "up"],
  ["Expenses this period", "38420.00", "MYR", "RM 38,420.00", PNL],
  ["Expenses in the comparison period", "35260.00", "MYR", "RM 35,260.00", PNL_LAST],
  ["Change in expenses on the comparison period", "3160.00", "MYR", "RM 3,160.00", PNL, "up"],
  ["Change in expenses on the comparison period, percent", "9.0", "percent", "9.0%", PNL, "up"],
  ["Net result this period", "8480.00", "MYR", "RM 8,480.00", PNL],
  ["Net result in the comparison period", "7890.00", "MYR", "RM 7,890.00", PNL_LAST],
  ["Change in net result on the comparison period", "590.00", "MYR", "RM 590.00", PNL, "up"],
  ["Change in net result on the comparison period, percent", "7.5", "percent", "7.5%", PNL, "up"],
  ["Expense account with the biggest change, number 1", "Purchases", "text", "Purchases", PNL],
  ["Change in expense account 1 on last month", "2006.00", "MYR", "RM 2,006.00", PNL, "up"],
  ["Expense account 1 this period", "21530.50", "MYR", "RM 21,530.50", PNL],
  ["Supplier with the biggest change, number 1", "Seladah Hardware Sdn Bhd", "text", "Seladah Hardware Sdn Bhd", PNL],
  ["Change in supplier 1 on last month", "1840.00", "MYR", "RM 1,840.00", PNL, "up"],
  ["Supplier 1 this period", "12410.00", "MYR", "RM 12,410.00", PNL],
  ["Bank and cash balance at the end of the period", "38250.00", "MYR", "RM 38,250.00", BALANCE],
  ["Change in bank and cash balance on the comparison period end", "-2200.70", "MYR", "RM 2,200.70", BALANCE, "down"],
  ["We owe suppliers in total", "39551.25", "MYR", "RM 39,551.25", PAYABLES],
  ["We owe suppliers: overdue amount", "4620.50", "MYR", "RM 4,620.50", PAYABLES],
  ["We owe suppliers: number of overdue items", 3, "count", "3", PAYABLES],
];

/** The paragraphs as the backend prints them: placeholders already filled, `factIds` in order of first use. */
const PARAGRAPHS: Array<[string, number[]]> = [
  ["Sales for November 2026 so far were RM 46,900.00, up RM 3,750.00 (8.7%) on October 2026 (same days), while expenses rose by RM 3,160.00 to RM 38,420.00.", [1, 3, 5, 6, 2, 9, 7]],
  ["The net result was RM 8,480.00, up RM 590.00. Purchases moved the most, up RM 2,006.00 to RM 21,530.50, and Seladah Hardware Sdn Bhd was up RM 1,840.00.", [11, 13, 15, 16, 17, 18, 19]],
  ["Bank and cash ended at RM 38,250.00, down RM 2,200.70. We owe suppliers RM 39,551.25, of which RM 4,620.50 across 3 bills is overdue.", [21, 22, 23, 24, 25]],
];

export function mockCommentary(period: string, options: { fallback?: boolean; reason?: string } = {}) {
  const fallback = options.fallback === true;
  return {
    period,
    fromDate: `${period}-01`,
    toDate: "2026-11-27",
    asOf: "2026-11-27",
    paragraphs: PARAGRAPHS.map(([text, ids]) => ({ text, factIds: ids.map((id) => `f${id}`) })),
    facts: FACTS.map(([label, value, unit, display, href, direction], index) => ({
      id: `f${index + 1}`, label, value, unit, display, href, ...(direction ? { direction } : {}),
    })),
    generatedAt: "2026-11-27T02:31:00+00:00",
    fallback,
    fallbackReason: fallback ? options.reason ?? "provider_unavailable" : null,
    label: fallback
      ? "Template text, not AI. Every figure is a posted-record figure."
      : "AI draft commentary. Check it against the figures before you send it.",
    cached: false,
    partialPeriod: true,
  };
}

// [party, number, amount in sen, days from today to the due date, days late: usual, first quartile, third quartile]
type Open = [string, string, number, number | null, number, number, number];
const OPEN_INVOICES: Open[] = [
  ["Kedai Contoh Enterprise", "INV-0038", 315000, -9, 12, 6, 20],
  ["Syarikat Pelanggan Contoh Sdn Bhd", "INV-0042", 845000, 4, 3, 0, 8],
  ["Restoran Sampel Bersatu", "INV-0045", 420050, 12, 9, 4, 15],
  ["Kedai Contoh Enterprise", "INV-0047", 390000, 24, 12, 6, 20],
  ["Syarikat Pelanggan Contoh Sdn Bhd", "INV-0051", 980000, 33, 3, 0, 8],
  ["Contoh Logistik Sdn Bhd", "INV-0053", 265000, 51, 8, 3, 16],
  ["Restoran Sampel Bersatu", "INV-0056", 520000, 66, 9, 4, 15],
  ["Contoh Logistik Sdn Bhd", "INV-0058", 240000, 96, 8, 3, 16],
  ["Restoran Sampel Bersatu", "INV-0059", 125000, null, 9, 4, 15],
];
const OPEN_BILLS: Open[] = [
  ["Contoh Hardware Trading", "PB-0131", 462050, -4, 2, 0, 5],
  ["Contoh Hardware Trading", "PB-0139", 1435000, 10, 2, 0, 5],
  ["Sampel Supplies Sdn Bhd", "PB-0142", 1274025, 18, 6, 1, 10],
  ["Sampel Supplies Sdn Bhd", "PB-0146", 950000, 30, 6, 1, 10],
  ["Contoh Hardware Trading", "PB-0148", 398000, 60, 2, 0, 5],
  ["Pejabat Contoh Enterprise", "PB-0149", 86050, null, 4, 2, 7],
];
const REGULAR_BILLS: Array<[string, number, number[]]> = [["Contoh Realty Sdn Bhd", 280000, [17, 48, 76]]];

/** The thirteen-week forecast, in the shape of docs/specs/FC-01.md: the same rules, in whole sen, from the lists above. */
export function mockForecast(asOf = "2026-11-27", openingSen = 3825000) {
  const date = (days: number) => new Date(Date.parse(asOf) + days * 86_400_000).toISOString().slice(0, 10);
  const rm = (sen: number) => plainAmount(sen / 100);
  const week = (days: number | null) => (days === null || days > 90 ? null : Math.max(0, Math.floor(days / 7)));
  const open = (rows: Open[], direction: "in" | "out") => rows.map(([party, number, sen, due, usual, early, late]) => ({
    id: `typed:${number}`, source: "typed", direction, party, number, sen, due,
    expected: due === null ? null : due + usual, early: due === null ? null : due + early, late: due === null ? null : due + late,
  }));
  const regular = REGULAR_BILLS.flatMap(([party, sen, days]) => days.map((on) => ({
    id: `recurring:${party}:${on}`, source: "recurring", direction: "out" as const, party, number: null, sen, due: null, expected: on, early: on, late: on,
  })));
  const rows = [...open(OPEN_INVOICES, "in"), ...open(OPEN_BILLS, "out"), ...regular];
  type Field = "due" | "expected" | "early" | "late";
  const flows = (inField: Field, outField: Field) => {
    const weeks = Array.from({ length: 13 }, () => [0, 0]);
    const later = [0, 0, 0];
    for (const row of rows) {
      const days = row[row.direction === "in" ? inField : outField];
      if (days === null) continue;
      const at = week(days);
      const target = at === null ? later : weeks[at];
      target[row.direction === "in" ? 0 : 1] += row.sen;
      if (at === null) later[2] += 1;
    }
    let balance = openingSen;
    return { weeks, later, closings: weeks.map(([moneyIn, moneyOut]) => (balance += moneyIn - moneyOut)) };
  };
  const line = (field: Field, band: boolean) => {
    const { weeks, later, closings } = flows(field, field);
    const least = flows("late", "early").closings;
    const most = flows("early", "late").closings;
    return {
      buckets: weeks.map(([moneyIn, moneyOut], index) => ({
        week: index + 1, from: date(index * 7), to: date(index * 7 + 6), moneyIn: rm(moneyIn), moneyOut: rm(moneyOut), net: rm(moneyIn - moneyOut),
        closingBalance: rm(closings[index]), ...(band ? { closingLow: rm(least[index]), closingHigh: rm(most[index]) } : {}),
      })),
      later: { moneyIn: rm(later[0]), moneyOut: rm(later[1]), count: later[2] },
      lowWeek: null,
    };
  };
  const undated = rows.filter((row) => row.due === null && row.source !== "recurring");
  const total = (direction: "in" | "out") => rm(undated.filter((row) => row.direction === direction).reduce((sum, row) => sum + row.sen, 0));
  return {
    kind: "projection", asOf, lastDay: date(90), weeks: 13, currency: "MYR", openingBalance: rm(openingSen), bankAccounts: [], minimumCash: null, shownLine: "committed",
    lines: {
      committed: { ...line("due", false), key: "committed", label: "By recorded due date", hiddenByDefault: false, hiddenReason: null },
      expected: { ...line("expected", true), key: "expected", label: "By payment history", hiddenByDefault: true, hiddenReason: "Not yet checked against actuals." },
    },
    noDueDate: { moneyIn: total("in"), moneyOut: total("out"), count: undated.length },
    basis: {
      text: "A projection, not a prediction. The committed line is your bank and cash balance plus open customer invoices and minus open supplier bills, each on its recorded due date.",
      openInvoices: OPEN_INVOICES.length, openBills: OPEN_BILLS.length, regularBillsNotBilled: regular.length, settledInvoices: 34, settledBills: 21,
      customers: { own: 2, blend: 1, company: 1, none: 0 }, suppliers: { own: 1, blend: 1, company: 1, none: 0 },
    },
    items: rows.map((row) => ({
      id: row.id, source: row.source, direction: row.direction, party: row.party, partyKey: `${row.direction}:name:${row.party.toLowerCase()}`,
      documentNumber: row.number, documentDate: null, dueDate: row.due === null ? null : date(row.due), amount: rm(row.sen),
      committedWeek: row.due === null || week(row.due) === null ? null : week(row.due)! + 1,
      expectedDate: row.expected === null ? null : date(row.expected), expectedWeek: row.expected === null || week(row.expected) === null ? null : week(row.expected)! + 1,
      earlyDate: row.early === null ? null : date(row.early), lateDate: row.late === null ? null : date(row.late),
      note: row.source === "recurring" ? "Expected, not yet billed" : null,
    })),
    generatedAt: `${asOf}T02:30:00+00:00`,
  };
}
