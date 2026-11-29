/**
 * A stand-in for the Ask AccordAI backend that follows the same contract. It is only loaded when
 * `NEXT_PUBLIC_ASSISTANT_MOCK` is set (never in a normal build), so the panel can be built, demoed and tested
 * before, or without, the backend branch. The figures below are sample values, not real data.
 */
import { ApiError } from "@/lib/api/client";
import type { AssistantAnswer, AssistantContext, AssistantTopic, HistoryTurn } from "./types";

/** Tests set `scale` to 0 so the mock answers at once. */
export const mockTiming = { scale: 1 };
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms * mockTiming.scale));

const SUGGESTIONS: Record<string, string[]> = {
  reports: ["Why were expenses higher in November than October?", "What is our profit so far this year?", "Which accounts moved the most this month?", "Explain the balance sheet in plain words"],
  documents: ["Which documents are waiting for review?", "Why was INV-1042 flagged?", "Which suppliers sent us the most bills this month?", "What is still missing for month end?"],
  dashboard: ["What needs my attention this month?", "Which bills are due in the next 7 days?", "How much cash do we have?", "Who are our top suppliers this year?"],
};

export async function mockSuggestions(page: string, mode: string): Promise<string[]> {
  await wait(120);
  if (mode === "off") throw new ApiError("AI assistant is not enabled.", 403);
  return SUGGESTIONS[page] ?? SUGGESTIONS.dashboard;
}

const REFUSE = /\b(post|approve|pay|send|email|delete|remove|export|submit|sql|other compan|every company|what tax should|charge tax)\b/i;

const TOPICS: AssistantTopic[] = [
  { id: "owed", title: "Money owed and due", description: "Receivables, payables, ageing and due dates.", examples: ["Which invoices are overdue?", "Which customers owe us the most?"] },
  { id: "sales", title: "Sales and customers", description: "Posted sales, by customer and by month.", examples: ["Show sales by customer this month", "How much did we sell this month?"] },
  { id: "cash", title: "Cash and bank", description: "Bank balances, cash in and out, unmatched lines.", examples: ["Show cash in and out by month", "What are our bank balances?"] },
  { id: "guide", title: "Accounting and AccordAI help", description: "Terms explained and how the app works.", examples: ["What is the difference between a bill and a credit note?", "How does approval work?"] },
];

export async function mockAsk(question: string, context: AssistantContext, mode: string, history: HistoryTurn[] = []): Promise<AssistantAnswer> {
  await wait(1100 + Math.min(question.length * 6, 700));
  if (mode === "off") throw new ApiError("AI assistant is not enabled.", 403);
  const q = question.toLowerCase();
  const base = {
    refused: false, fallback: false, toolsUsed: ["due_soon"], model: "gpt-oss-20b" as string | null,
    auditId: `a${Math.abs(hash(question + (context.page ?? ""))).toString(16).padStart(8, "0")}${"c0de".repeat(2)}`,
    kind: "answer" as AssistantAnswer["kind"], capabilities: [] as AssistantTopic[], help: null, closest: [] as string[],
    visual: null as AssistantAnswer["visual"], memory: null as AssistantAnswer["memory"],
    sections: null as AssistantAnswer["sections"], general: null as AssistantAnswer["general"],
  };

  if (q.includes("simulate error")) throw new ApiError("boom", 500);
  const v3 = mockV3(q, base);
  if (v3) return v3;
  if (/^(hi|hello|hey|good morning|who are you|what can you do)\b/.test(q.trim())) {
    return {
      ...base, kind: "smalltalk", toolsUsed: [], model: null, facts: [], citations: [], capabilities: TOPICS, suggestions: [],
      answer: "Hi! I'm Ask AccordAI. I read this company's posted books and documents and answer with figures linked to their source.",
    };
  }
  if (/^(what is|what's|how does|why does|what does)\b/.test(q.trim()) && !/\b(our|we|us)\b/.test(q)) {
    return {
      ...base, kind: "help", toolsUsed: [], model: null, facts: [],
      help: { id: "bill-vs-credit-note", title: "Bill or credit note?", source: "AccordAI guide", href: "/help#bill-vs-credit-note" },
      citations: [{ label: "AccordAI guide: Bill or credit note?", href: "/help" }],
      answer: "A bill is what a supplier asks you to pay: it adds to what you owe. A credit note is the supplier reducing an earlier bill: it lowers what you owe.",
      suggestions: ["What is a debit note?", "How does approval work?"],
    };
  }
  if (q.includes("forecast")) {
    const closest = ["How much did we sell this month?", "Show sales by customer this month", "Which invoices are overdue?"];
    return { ...base, kind: "unknown", toolsUsed: [], model: null, facts: [], citations: [], closest, suggestions: closest,
      answer: "I can't answer that yet. These are the closest questions I can answer:" };
  }
  if (q.includes("by customer") || (q.includes("which customer") && history.length > 0)) {
    const href = "/workspace/reports?view=business-summary&month=2026-11";
    return {
      ...base, toolsUsed: ["sales_by_customer"], memory: { tool: "sales_by_customer", args: { from_date: "2026-11-01", to_date: "2026-11-30" } },
      answer: "Senduduk Fit-Out bought the most this month, RM 12,400.00, out of RM 31,050.00 in sales.",
      facts: [
        { id: "f1", label: "Sales to Senduduk Fit-Out", value: "12400.00", unit: "MYR", href },
        { id: "f2", label: "Sales to Pauh Builders Supply", value: "9650.00", unit: "MYR", href },
        { id: "f3", label: "Sales to Kuini Office Works", value: "9000.00", unit: "MYR", href },
        { id: "f4", label: "Total sales in the period", value: "31050.00", unit: "MYR", href },
      ],
      visual: { kind: "ranking", title: "Sales by customer", totalFactId: "f4", items: [
        { factId: "f1", label: "Senduduk Fit-Out" }, { factId: "f2", label: "Pauh Builders Supply" }, { factId: "f3", label: "Kuini Office Works" }] },
      citations: [{ label: "Business summary, 2026-11", href }],
      suggestions: ["And last month?", "Which customers owe us the most?"],
    };
  }
  if (q.includes("cash in") || q.includes("by month")) {
    const href = "/workspace/reports?view=business-summary";
    const months = ["2026-09", "2026-10", "2026-11"];
    const values = [["18200.00", "15100.00"], ["21400.00", "19850.00"], ["16900.00", "17320.00"]];
    const facts = months.flatMap((month, index) => [
      { id: `f${index * 2 + 1}`, label: `Cash in, ${month}`, value: values[index][0], unit: "MYR", href },
      { id: `f${index * 2 + 2}`, label: `Cash out, ${month}`, value: values[index][1], unit: "MYR", href },
    ]);
    return {
      ...base, toolsUsed: ["cash_in_out_by_month"], fallback: true, model: null, facts,
      answer: "Here are the figures from cash in and out by month.",
      visual: { kind: "trend", title: "Cash in and out by month", items: [], months,
        series: [{ name: "Cash in", factIds: ["f1", "f3", "f5"] }, { name: "Cash out", factIds: ["f2", "f4", "f6"] }] },
      citations: [{ label: "Cash and bank movement", href }],
      suggestions: ["What are our bank balances?", "How many bank lines are unmatched?"],
    };
  }
  if (REFUSE.test(q)) {
    // As the backend's refusals.py words it: no facts, no sources, a pointer to where a person does it.
    return {
      ...base, kind: "refused", refused: true, toolsUsed: [], model: null, facts: [], citations: [],
      answer: "I can only read your books, so I cannot pay anything. A person does that in Money out.",
      suggestions: ["Which bills are due in the next 7 days?", "What needs my attention this month?"],
    };
  }
  if (q.includes("due") || q.includes("bill")) {
    // due_soon, as services/assistant/tools.py labels it; the text is filled by the server, as it is live.
    const ageing = "/workspace/reports?report=ageing&type=payables&asOf=2026-11-27";
    return {
      ...base, fallback: q.includes("fallback"),
      answer: "You have 4 bills due in the next 7 days, together RM 18,420.00. The largest is from Meranti Paints Trading, at RM 6,120.00.",
      facts: [
        { id: "f1", label: "Bills due in the next 7 days", value: "4", unit: "count", href: ageing },
        { id: "f2", label: "Total of bills due in the next 7 days", value: "18420.00", unit: "MYR", href: ageing },
        { id: "f3", label: "Seladah Utilities BILL-0231, due 2026-12-01", value: "4810.50", unit: "MYR", href: "/workspace/purchases/bill-0231" },
        { id: "f4", label: "Meranti Paints Trading MP-7781, due 2026-12-02", value: "6120.00", unit: "MYR", href: "/workspace/purchases/mp-7781" },
        { id: "f5", label: "Kuching Logistics KL-1190, due 2026-12-03", value: "3489.50", unit: "MYR", href: "/workspace/purchases/kl-1190" },
        { id: "f6", label: "Borneo Office Supplies BOS-552, due 2026-12-04", value: "4000.00", unit: "MYR", href: "/workspace/records/bos-552" },
      ],
      citations: [{ label: "Ageing of payables, as of 2026-11-27", href: ageing }],
      suggestions: ["Which of these are already overdue?", "Who are our top suppliers this year?"],
    };
  }
  if (q.includes("explain this report") || (!context.recordId && (context.page === "insights" || context.page === "reports") && q.includes("explain"))) {
    // compare_periods: only the facts the model used come back. The text is the live wording before the backend
    // fix ("fell by -RM ..."), so the panel's own sign handling is exercised too.
    const october = "/workspace/reports?report=profit-and-loss&fromDate=2026-10-01&toDate=2026-10-31";
    const november = "/workspace/reports?report=profit-and-loss&fromDate=2026-11-01&toDate=2026-11-30";
    return {
      ...base, toolsUsed: ["compare_periods"],
      answer: "Income fell by -RM 2,200.70 from October to November and expenses rose by RM 3,160.00, so net profit fell by -RM 5,360.70. Purchases rose the most, up RM 2,006.00.",
      facts: [
        { id: "f5", label: "Change in income, 2026-10 to 2026-11", value: "-2200.70", unit: "MYR", href: november },
        { id: "f8", label: "Change in expenses, 2026-10 to 2026-11", value: "3160.00", unit: "MYR", href: november },
        { id: "f11", label: "Change in net profit, 2026-10 to 2026-11", value: "-5360.70", unit: "MYR", href: november },
        { id: "f12", label: "Change in expense account 5000 Purchases, 2026-10 to 2026-11", value: "2006.00", unit: "MYR", href: november },
      ],
      citations: [{ label: "Profit and loss, 2026-11-01 to 2026-11-30", href: november }, { label: "Profit and loss, 2026-10-01 to 2026-10-31", href: october }],
      suggestions: ["Which accounts moved the most this month?", "What is our profit so far this year?"],
    };
  }
  if (q.includes("profit")) {
    return {
      ...base, toolsUsed: ["profit_and_loss"],
      answer: "Net profit so far this year is RM 96,240.00, before recorded tax.",
      facts: [{ id: "f5", label: "Net profit (recorded tax excluded)", value: "96240.00", unit: "MYR", href: "/workspace/reports?report=profit-and-loss&fromDate=2026-01-01&toDate=2026-11-27" }],
      citations: [{ label: "Profit and loss, 2026-01-01 to 2026-11-27", href: "/workspace/reports?report=profit-and-loss&fromDate=2026-01-01&toDate=2026-11-27" }],
      suggestions: ["Why were expenses higher in November than October?"],
    };
  }
  if (q.includes("cash")) {
    return {
      ...base, fallback: true, toolsUsed: ["cash_position"], model: null,
      answer: "Here are the figures from the cash position report: cash at bank is {{f1}}, and receivables due this month are {{f2}}.",
      facts: [
        { id: "f1", label: "Cash at bank", value: "142306.18", unit: "MYR", href: "/workspace/bank" },
        { id: "f2", label: "Receivables due this month", value: "63900.00", unit: "MYR", href: "/workspace/reports/ageing?kind=receivables" },
      ],
      citations: [{ label: "Cash position, 27 Nov 2026", href: "/workspace/bank" }],
      suggestions: ["Which bills are due in the next 7 days?"],
    };
  }
  if (context.recordId || q.includes("explain") || q.includes("flag")) {
    return {
      ...base,
      answer: "This document was flagged because the printed total ({{f1}}) does not equal the lines plus the printed tax ({{f2}}). Tax is read as printed and never recalculated, so check the total against the source image.",
      facts: [
        { id: "f1", label: "Printed total", value: "1260.00", unit: "MYR", href: "/workspace/documents" },
        { id: "f2", label: "Printed tax", value: "70.00", unit: "MYR", href: "/workspace/documents" },
      ],
      citations: [{ label: "Document checks: totals agree", href: "/workspace/documents" }],
      suggestions: ["What is still missing for month end?"],
    };
  }
  return {
    ...base,
    answer: "Expenses were {{f1}} in November, up {{f2}} on October. Most of the rise is Seladah Utilities at {{f3}}. These are recorded figures from the profit and loss report.",
    facts: [
      { id: "f1", label: "Expenses, Nov 2026", value: "18420.00", unit: "MYR", href: "/workspace/reports/profit-and-loss?period=2026-11" },
      { id: "f2", label: "Change from October", value: "3160.00", unit: "MYR", href: "/workspace/reports/profit-and-loss?compare=2026-10" },
      { id: "f3", label: "Seladah Utilities", value: "2410.00", unit: "MYR", href: "/workspace/contacts" },
    ],
    citations: [{ label: "Profit and loss, November 2026", href: "/workspace/reports/profit-and-loss?period=2026-11" }, { label: "Expenses by supplier", href: "/workspace/reports" }],
    suggestions: ["Which bills are due in the next 7 days?", "What is our profit so far this year?"],
  };
}

function hash(value: string): number {
  let h = 0;
  for (let i = 0; i < value.length; i += 1) h = (h * 31 + value.charCodeAt(i)) | 0;
  return h;
}

const GENERAL = { label: "General guidance, not from your books", source: "General accounting knowledge" };
const GENERAL_CITATION = { label: "General accounting knowledge (AI), not from your books", href: null };
const OFF_TOPIC = "That's outside what I can help with: I'm here for this company's books and how AccordAI works. Try asking what is due this week, how profit compares with last month, or what an accounting term means.";

type Base = Pick<AssistantAnswer, "refused" | "fallback" | "toolsUsed" | "model" | "auditId" | "kind" | "capabilities" | "help" | "closest" | "visual" | "memory" | "sections" | "general">;

/** Ask v3 shapes (general guidance, ratios, several parts, off topic), as the backend sends them. Sample values. */
function mockV3(q: string, base: Base): AssistantAnswer | null {
  if (/\b(joke|weather|football|movie|song|recipe)\b/.test(q)) {
    return { ...base, kind: "smalltalk", toolsUsed: [], model: null, facts: [], citations: [], answer: OFF_TOPIC,
      suggestions: ["Which invoices are overdue?", "How much did we sell this month?", "What is our current ratio?"] };
  }
  const ratioHref = "/workspace/reports?report=balance-sheet&asOf=2026-11-27";
  const ratioVisual = { kind: "ratio" as const, title: "Current ratio", totalFactId: "f3", formula: "Current ratio = Current assets ÷ Current liabilities",
    items: [{ factId: "f1", label: "Current assets" }, { factId: "f2", label: "Current liabilities" }, { factId: "f3", label: "Current ratio", sub: "result" }] };
  const ratio = {
    ...base, toolsUsed: ["financial_ratio"], memory: { tool: "financial_ratio", args: { ratio: "current_ratio" } },
    facts: [
      { id: "f3", label: "Current ratio", value: "1.84 : 1", unit: "ratio", href: ratioHref },
      { id: "f1", label: "Current assets", value: "84210.40", unit: "MYR", href: ratioHref },
      { id: "f2", label: "Current liabilities", value: "45760.15", unit: "MYR", href: ratioHref },
    ],
    citations: [{ label: "Balance sheet, as of 2026-11-27", href: ratioHref }],
  };
  if (/our current ratio/.test(q) && !/\band\b/.test(q)) {
    return { ...ratio, visual: ratioVisual, answer: "Your current ratio is {{f3}}: current assets of {{f1}} against current liabilities of {{f2}}.",
      suggestions: ["What does that mean?", "What is our working capital?", "What are our debtor days?"] };
  }
  if (/what is our current ratio and/.test(q)) {
    return {
      ...ratio, model: "openai/gpt-oss-20b",
      answer: "Your current ratio is 1.84 : 1.",
      citations: [...ratio.citations, GENERAL_CITATION],
      sections: [
        { title: "What is our current ratio", kind: "answer", text: "Your current ratio is {{f3}}, from current assets of {{f1}} and current liabilities of {{f2}}.",
          factIds: ["f3", "f1", "f2"], visual: ratioVisual, label: null, help: null, citations: [] },
        { title: "Is that good?", kind: "general", label: GENERAL.label, help: null, factIds: [], visual: null, citations: [GENERAL_CITATION],
          text: "The current ratio compares what a business owns that turns into cash within 12 months with what it must pay in that time. Above about 1:1 means short-term assets cover short-term debts; a much higher figure can mean cash or stock is sitting idle. What is healthy depends on the industry, so compare it with your own trend." },
      ],
      suggestions: ["What is our working capital?", "What are our debtor days?"],
    };
  }
  if (/how much did we sell this month and/.test(q)) {
    const pnl = "/workspace/reports?report=profit-and-loss";
    const ageing = "/workspace/reports?report=ageing&type=payables";
    return {
      ...base, toolsUsed: ["profit_and_loss", "due_soon"],
      answer: "Income this month is RM 42,506.30. Three bills are due next week, totalling RM 4,210.00.",
      facts: [
        { id: "f3", label: "Total income", value: "42506.30", unit: "MYR", href: pnl },
        { id: "f5", label: "Net profit (recorded tax excluded)", value: "12269.30", unit: "MYR", href: pnl },
        { id: "f9", label: "Bills due in the next 7 days", value: "3", unit: "count", href: ageing },
        { id: "f10", label: "Total of bills due in the next 7 days", value: "4210.00", unit: "MYR", href: ageing },
        { id: "f11", label: "Seladah Utilities SU-2291, due 2026-12-01", value: "2410.00", unit: "MYR", href: "/workspace/records" },
        { id: "f12", label: "Pauh Builders Supply PB-118, due 2026-12-03", value: "1800.00", unit: "MYR", href: "/workspace/records" },
      ],
      citations: [{ label: "Profit and loss, 2026-11-01 to 2026-11-30", href: pnl }, { label: "Ageing of payables, as of 2026-11-27", href: ageing }],
      sections: [
        { title: "How much did we sell this month", kind: "answer", text: "Income this month is {{f3}}, leaving a net profit of {{f5}} so far.", factIds: ["f3", "f5"], visual: null, label: null, help: null, citations: [] },
        { title: "Which bills are due next week?", kind: "answer", text: "{{f9}} bills are due next week, totalling {{f10}}. The largest is Seladah Utilities at {{f11}}.", factIds: ["f9", "f10", "f11", "f12"],
          visual: { kind: "table", title: "Bills due next week", columns: ["Bill", "Amount"], totalFactId: "f10",
            items: [{ factId: "f11", label: "Seladah Utilities", sub: "SU-2291 · due 1 Dec" }, { factId: "f12", label: "Pauh Builders Supply", sub: "PB-118 · due 3 Dec" }] },
          label: null, help: null, citations: [] },
      ],
      suggestions: ["Which invoices are overdue?", "What should I do next?"],
    };
  }
  const generals: [RegExp, string][] = [
    [/^what is working capital/, "Working capital is current assets minus current liabilities: what a business owns that turns into cash within about 12 months, less what it must pay in that time. Positive working capital means short-term bills can be paid from short-term resources. Watching it monthly shows whether customers are paying faster than suppliers are being paid."],
    [/prepayment/, "A prepayment is money paid now for something you receive later, such as a year of insurance. Record it as an asset when paid, then move a share to expenses each month as the cover is used. This matches the cost to the months it benefits instead of the month it was paid."],
    [/audit/, "Keep the documents that prove each entry: sales invoices, supplier bills, receipts, bank statements, credit notes, payroll records, contracts and the general ledger. Auditors also ask for bank reconciliations and fixed asset records. In Malaysia, accounting records are generally kept for 7 years."],
    [/myinvois|e-invoic/, "MyInvois is the e-invoicing system run by the Malaysian tax authority. Businesses send invoices through it in a set electronic format and each one is validated and given a unique reference. For what applies to your business and when, ask your tax adviser."],
  ];
  for (const [pattern, text] of generals) {
    if (pattern.test(q) && !/\b(our|we)\b/.test(q)) {
      return { ...base, kind: "general", general: GENERAL, toolsUsed: [], model: "openai/gpt-oss-20b", facts: [], answer: text,
        citations: [GENERAL_CITATION, { label: "AccordAI guide: Accrual basis", href: "/help#accrual-basis" }],
        suggestions: /working capital/.test(q) ? ["What is our working capital?", "What is our current ratio?"] : ["How does approval work?", "What is the trial balance?"] };
    }
  }
  return null;
}
