/**
 * UI-11: the fake backend's extra answers. Synthetic data only. Bank lines come from the UI-01 baseline, with one
 * amount check and one line in US dollars added; bank entries and collections are made up here.
 */
import { answer, type ApiRequest } from "./ui-baseline.fixtures";

type Line = Record<string, unknown> & { id: string; direction: string; amount: string; currency: string };

function bankLines(mixed: boolean): Line[] {
  const rows = answer({ method: "GET", path: "/api/bank/transactions", query: new URLSearchParams(), body: null }) as Line[];
  const latest = rows.filter((row) => row.direction === "money_out").at(-1)!;
  return rows.map((row, index) => ({
    ...row,
    currency: mixed && index === rows.length - 1 ? "USD" : row.currency,
    anomaly: row.id === latest.id ? {
      status: "anomaly", isAnomaly: true, label: "Unusual amount", reason: "This amount is above the usual range for this account.",
      amount: row.amount, currency: "MYR", baselineMedian: "210.00", upperBound: "540.00", baselineCount: 12, anomalyScore: "3.1",
    } : null,
  }));
}

const entries = Array.from({ length: 8 }, (_, index) => ({
  source: "typed", id: `entry-${index}`, documentId: `doc-${index}`, type: "bank-transfer", number: `BT-2612-00${index + 1}`,
  documentDate: `2026-12-${String(14 - index).padStart(2, "0")}`, contactName: null, displayName: "Current to savings",
  amount: index % 2 ? "1200.00" : "18650.75", currency: "MYR", status: index % 3 ? "ready" : "draft", posts: true, posted: index % 3 !== 0,
  fields: {},
}));

const customer = (n: number, name: string, stage: string, overdue: string, days: number) => ({
  customerId: `aaaaaaaa-0000-4000-8000-00000000000${n}`, name, netOverdue: overdue, balance: overdue, daysOverdue: days, stage,
  buckets: { "1-30": days <= 30 ? overdue : "0.00", "31-60": days > 30 && days <= 60 ? overdue : "0.00", "61-90": "0.00", "90+": days > 90 ? overdue : "0.00" },
  oldest: { number: `INV-26${n}01`, date: "2026-09-01", daysOverdue: days, outstanding: overdue },
  lastPayment: n === 2 ? null : { date: "2026-11-20", amount: "500.00" },
  daysSinceReminder: n === 3 ? null : 6 * n,
});

const collections = {
  asOf: "2026-12-15",
  stages: [{ key: "friendly", fromDay: 1, toDay: 30 }, { key: "firm", fromDay: 31, toDay: 60 }, { key: "final", fromDay: 61, toDay: null }],
  summary: { totalOverdue: "48210.40", customersOverdue: 4, promisedThisWeek: "3200.00", promisesThisWeek: 1, brokenPromises: 0, byStage: { friendly: 1, firm: 1, final: 2 } },
  customers: [
    customer(1, "Syarikat Pelanggan Contoh Sdn Bhd", "final", "28450.00", 102),
    customer(2, "Kedai Contoh Enterprise", "final", "12880.40", 96),
    customer(3, "Restoran Sampel Bersatu", "firm", "5300.00", 44),
    customer(4, "Contoh Logistik Sdn Bhd", "friendly", "1580.00", 12),
  ],
};

export function reply(request: ApiRequest, mixed: boolean): unknown {
  const { method, path, query } = request;
  if (method !== "GET") return undefined;
  if (path === "/api/bank/transactions") {
    const direction = query.get("direction");
    return bankLines(mixed).filter((line) => !direction || line.direction === direction);
  }
  const detail = /^\/api\/bank\/transactions\/([^/]+)$/.exec(path);
  if (detail) return bankLines(mixed).find((line) => line.id === detail[1]);
  if (path.startsWith("/api/erp/documents/")) return { items: entries, total: entries.length, page: 1, pageSize: 30, nextPage: null };
  if (path === "/api/collections") return collections;
  return answer(request);
}
