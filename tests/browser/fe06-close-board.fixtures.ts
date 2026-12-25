/**
 * FE-06: a small close board in memory, over the baseline's fake backend. It follows the backend's own rules
 * (services/close/board.py, AG-34; evidence packs, EVD-01) closely enough to walk a month from open to ready: a step is
 * open, ready or done from its check; the final review waits for the other blocking steps; a change needs the step's
 * current revision. Every name, number and amount is made up.
 */
import { answer, USERS, type Role } from "./ui-baseline.fixtures";

export { USERS, type Role };
export type Reply = { status: number; json: unknown };
export type Call = { method: string; path: string; query: URLSearchParams; body: Record<string, unknown> | null };

type Pack = { id: string; version: number; bankAccountRef: string; reviewed: boolean; createdAt: string; agent: boolean; books: number };
type Step = { key: string; title: string; due: string; blocking: boolean; owner: "accountant" | "local_admin" | "agent"; person?: boolean;
  fix?: { label: string; path: string }; pass: boolean; ok: string; bad?: string; count?: number; evidence?: Array<{ label: string; value: string; href: string }>;
  revision: number; done?: { kind: "agent" | "person"; name: string; at: string; packs: string[] }; reopened: number; reason?: string; needsPerson?: boolean;
  /** Why signing needs a note (backend services/close/board.py, note_reason). */
  noteReason?: string };

export const LONG_ACCOUNT = "Bank Contoh Business Current Account – Kuching Main Branch 0000-1234-5678";
export const ACCOUNTS = [
  { bankAccountRef: "SYN-0001", name: LONG_ACCOUNT, accountId: "a-1" },
  { bankAccountRef: "SYN-0002", name: "Savings 0002", accountId: "a-2" },
];
export const LONG_TITLE = "Every bank line matched to a document, transfer or journal entry";
const sha = (seed: string) => seed.repeat(64).slice(0, 64);
const refusal = (status: number, code: string, message: string): Reply => ({ status, json: { detail: { code, message, requestId: "req-1" } } });

const steps = (): Step[] => [
  { key: "documents_reviewed", title: "All documents reviewed", due: "2026-12-03", blocking: true, owner: "accountant", pass: true, ok: "All 42 documents of November are reviewed.", revision: 4,
    done: { kind: "person", name: "Aina Rahman", at: "2026-12-02T02:14:00+00:00", packs: [] }, reopened: 0 },
  { key: "records_posted", title: "Approved records posted", due: "2026-12-04", blocking: true, owner: "accountant", pass: true, ok: "Every approved record is in the ledger.", revision: 6, reopened: 1,
    reason: "A credit note came in after this was signed.", needsPerson: true },
  { key: "bank_matched", title: LONG_TITLE, due: "2026-12-04", blocking: true, owner: "accountant", pass: false, ok: "Every bank line of November is matched.",
    bad: "3 bank lines, RM 4,310.55 in all, have no match.", count: 3, fix: { label: "Match the lines", path: "reconciliation?status=unmatched" }, revision: 2, reopened: 0,
    evidence: [{ label: "26 Nov 2026", value: "RM -1,850.00 · Synthetic Office Furniture", href: "reconciliation?status=unmatched" },
      { label: "28 Nov 2026", value: "RM -2,460.05 · Contoh Freight", href: "reconciliation?status=unmatched" }, { label: "30 Nov 2026", value: "RM -0.50 · Bank fee", href: "reconciliation?status=unmatched" }] },
  { key: "reconciliation_done", title: "Bank reconciliation completed", due: "2026-12-05", blocking: true, owner: "agent", pass: true, ok: "Every bank account agrees with the ledger at 30 Nov 2026.", revision: 5,
    done: { kind: "agent", name: "Close agent", at: "2026-12-04T22:05:00+00:00", packs: ["pack-1", "pack-2"] }, reopened: 0 },
  { key: "bank_cash_positive", title: "No negative bank or cash balance", due: "2026-12-05", blocking: true, owner: "accountant", pass: true, ok: "No bank or cash account is below zero.", revision: 3,
    done: { kind: "person", name: "Aina Rahman", at: "2026-12-04T03:00:00+00:00", packs: [] }, reopened: 0 },
  { key: "contact_balances", title: "Customer and supplier balances agree", due: "2026-12-05", blocking: false, owner: "accountant", pass: true, ok: "Balances agree with the ledger.", revision: 3,
    done: { kind: "person", name: "Aina Rahman", at: "2026-12-04T03:05:00+00:00", packs: [] }, reopened: 0 },
  { key: "suspense_empty", title: "Suspense account is empty", due: "2026-12-05", blocking: true, owner: "accountant", pass: true, ok: "The suspense account is at RM 0.00.", revision: 3,
    done: { kind: "person", name: "Aina Rahman", at: "2026-12-04T03:10:00+00:00", packs: [] }, reopened: 0 },
  { key: "fraud_explained", title: "Fraud warnings explained", due: "2026-12-10", blocking: true, owner: "accountant", pass: true, ok: "No warning is waiting for an answer.", revision: 1, reopened: 0 },
  { key: "fixed_assets", title: "Fixed assets and depreciation reviewed", due: "2026-12-10", blocking: true, owner: "accountant", person: true, pass: true, ok: "", revision: 1, reopened: 0 },
  { key: "payroll", title: "Payroll reviewed", due: "2026-12-10", blocking: true, owner: "accountant", person: true, pass: true, ok: "", revision: 1, reopened: 0 },
  { key: "final_review", title: "Final review", due: "2026-12-11", blocking: true, owner: "local_admin", person: true, pass: true, ok: "", revision: 1, reopened: 0 },
];

const OWNER = { accountant: "Accountant", local_admin: "Local admin", agent: "Close agent" };

export class Backend {
  today = "2026-12-08";
  steps = steps();
  packs: Pack[] = ACCOUNTS.map((account, i) => ({ id: `pack-${i + 1}`, version: 1, bankAccountRef: account.bankAccountRef, reviewed: true, createdAt: "2026-12-04T22:00:00+00:00", agent: true, books: 1 }));
  accounts: Array<(typeof ACCOUNTS)[number]> = ACCOUNTS;
  /** Goes up when the books change, so a pack's input hash does too. */
  books = 1;
  closed = false;
  /** Sources the backend could not read. */
  unread: string[] = [];
  posted: Call[] = [];
  constructor(public role: Role = "ACCOUNTANT") {}

  step(key: string) { return this.steps.find((item) => item.key === key)!; }
  /** What someone does elsewhere in the app, such as matching the last bank line. */
  settle(key: string, pass = true) { const item = this.step(key); item.pass = pass; if (!pass) item.done = undefined; item.revision += 1; this.books += 1; }
  /** The Close agent's run: it ticks the reconciliation when a reviewed pack covers every account. */
  agentRun() {
    const item = this.step("reconciliation_done"), proof = this.proof();
    if (item.done || !item.pass || item.needsPerson || !proof.length) return;
    item.done = { kind: "agent", name: "Close agent", at: `${this.today}T01:00:00+00:00`, packs: proof.map((pack) => pack.id) };
    item.revision += 1;
  }

  private newest(ref: string) { return [...this.packs].reverse().find((pack) => pack.bankAccountRef === ref); }
  private proof() {
    const found = this.accounts.map((account) => this.newest(account.bankAccountRef));
    return found.every((pack) => pack?.reviewed) ? found as Pack[] : [];
  }
  private status(item: Step): "open" | "ready" | "done" {
    if (!item.pass) return "open";
    if (item.key === "final_review" && !this.steps.every((other) => other === item || !other.blocking || this.status(other) === "done")) return "open";
    return item.done ? "done" : "ready";
  }

  board() {
    const live = !this.closed;
    const all = this.steps.map((item, index) => {
      const status = this.status(item), failing = !item.pass;
      const overdue = live && status !== "done" && item.due < this.today;
      const signer = live && (this.role === "LOCAL_ADMIN" || item.owner !== "local_admin");
      const packs = item.done ? this.packs.filter((pack) => item.done!.packs.includes(pack.id)) : item.key === "reconciliation_done" && status === "ready" ? this.proof() : [];
      return {
        id: `step-${item.key}`, key: item.key, title: item.title, kind: item.person ? "person" : "check", position: (index + 1) * 10, blocking: item.blocking, status,
        owner: { role: item.owner, agentKey: item.owner === "agent" ? "close" : null, name: OWNER[item.owner] }, dueOn: item.due, overdue,
        waitingFor: !live || status === "done" ? null : status === "ready" ? "signature" : failing ? "check" : "earlier_steps",
        exception: overdue || (live && (failing || (item.reopened > 0 && status !== "done"))),
        check: item.person ? null : { status: failing ? "fail" : "pass", detail: failing ? item.bad ?? "The check fails." : item.ok, count: failing ? item.count ?? 1 : 0,
          fix: failing && live ? item.fix ?? null : null, evidence: failing && live ? item.evidence ?? [] : [] },
        packs: packs.map((pack) => ({ id: pack.id, template: "bank_reconciliation", version: pack.version, bankAccountRef: pack.bankAccountRef, reviewStatus: pack.reviewed ? "reviewed" : "pending", createdAt: pack.createdAt })),
        doneBy: item.done ? { kind: item.done.kind, role: item.done.kind === "agent" ? "agent" : "accountant", name: item.done.name, agentKey: item.done.kind === "agent" ? "close" : null } : null,
        doneAt: item.done?.at ?? null, doneOn: item.done?.at.slice(0, 10) ?? null, revision: item.revision, reopenedCount: item.reopened, reopenReason: item.reason ?? null,
        changedSinceLastRun: null, personOnly: Boolean(item.person || item.needsPerson), canSign: signer && status === "ready", canReopen: signer && status === "done",
        noteRequired: Boolean(item.noteReason), noteReason: item.noteReason ?? null,
      };
    }).sort((a, b) => Number(b.exception) - Number(a.exception) || a.position - b.position);
    const needed = all.filter((item) => item.blocking), ready = needed.every((item) => item.status === "done");
    return {
      asOf: this.today, period: this.period(), live, steps: all, exceptions: all.filter((item) => item.exception).map((item) => item.key),
      metrics: { ready, readyOn: ready ? this.today : null, daysFromPeriodEndToReady: ready ? 8 : null, stepsReopened: 1, reopenings: 1,
        stepsDone: all.filter((item) => item.status === "done").length, stepsCounted: all.length },
      sources: live ? [
        { key: "missing_documents", title: "Money out with no document", step: "bank_matched", read: !this.unread.includes("missing_documents"), count: 2, items: [] },
        { key: "suspicious", title: "Fraud warnings", step: "fraud_explained", read: !this.unread.includes("suspicious"), count: 0, items: [] },
      ] : [],
    };
  }

  private period() {
    return { code: "2026-11", label: "November 2026", startsOn: "2026-11-01", endsOn: "2026-11-30", status: this.closed ? "closed" : "open", periodId: "p-11", source: "accounting_period" };
  }
  private periods() { return [{ code: "2026-11", label: "November 2026", status: this.period().status }, { code: "2026-10", label: "October 2026", status: "closed" }]; }

  close() {
    const checks = this.steps.filter((item) => !item.person).map((item) => ({ key: item.key, title: item.title, status: item.pass ? "pass" : "fail", blocking: item.blocking,
      detail: item.pass ? item.ok : item.bad ?? "The check fails.", count: item.pass ? 0 : item.count ?? 1, fix: item.pass ? null : item.fix ?? null, evidence: item.pass ? [] : item.evidence ?? [] }));
    const passed = checks.filter((item) => item.status === "pass").length, ready = checks.every((item) => item.status === "pass" || !item.blocking);
    return {
      asOf: this.today, aiAssist: true, period: this.period(), periods: this.periods(), ready, checks,
      score: { passed, total: checks.length, percent: Math.round(passed / checks.length * 100), label: `${passed} of ${checks.length} checks pass`,
        blockingFailures: checks.filter((item) => item.status === "fail" && item.blocking).map((item) => item.key) },
      missingDocuments: { count: 2, summary: "1 bank payment with no document, 1 regular bill not received", items: [
        { id: "m1", kind: "bank_payment", severity: "high", date: "2026-11-26", amount: "1850.00", currency: "MYR", payee: "Synthetic Office Furniture", need: "the bill, invoice or receipt for this payment",
          reason: "RM 1,850.00 left the bank on 26 Nov 2026.", evidence: [], fix: { label: "Open bank line", path: "reconciliation?status=unmatched" }, basis: "Bank statement" },
        { id: "m2", kind: "recurring_bill", severity: "medium", date: "2026-11-24", amount: "460.00", currency: "MYR", payee: "Contoh Cleaning Services", need: "the November bill",
          reason: "Contoh Cleaning Services billed about RM 460.00 in each of the last 3 months; nothing for November yet.", evidence: [], fix: { label: "Upload the bill", path: "upload" }, basis: "Pattern" }] },
      requestList: { subject: "Documents needed to close November 2026", body: "Hi,\n\n1. 26 Nov 2026 · RM 1,850.00 · Synthetic Office Furniture\n2. around 24 Nov 2026 · about RM 460.00 · Contoh Cleaning Services", lines: [], count: 2, wording: "template", note: "A draft to copy. AccordAI does not send it." },
      signOff: { allowed: ready && this.role === "LOCAL_ADMIN" && !this.closed, reason: ready ? null : "Fix the checks marked as blocking first.",
        history: this.closed ? [{ action: "signed_off", at: `${this.today}T02:00:00+00:00`, by: "Farid Ismail", score: "9 of 9 checks pass", note: "" }] : [] },
    };
  }

  private pack(pack: Pack) {
    return { id: pack.id, template: "bank_reconciliation", version: pack.version, bankAccountRef: pack.bankAccountRef, accountId: "a", periodStart: "2026-11-01", periodEnd: "2026-11-30",
      inputSha256: sha(`1a${pack.books}b`), workbookSha256: sha("3c4d"), pdfSha256: sha("5e6f"),
      review: { status: pack.reviewed ? "reviewed" : "pending", reviewer: pack.reviewed ? "Aina Rahman" : null, reviewedOn: pack.reviewed ? "2026-12-04" : null },
      agentKey: pack.agent ? "close" : null, actionId: `act-${pack.id}`, builtBy: "u-1", createdAt: pack.createdAt };
  }

  /** The answer to one request, or undefined for the baseline's. */
  handle(call: Call): Reply | undefined {
    const { method, path, body, query } = call;
    if (method !== "GET") this.posted.push(call);
    const ok = (json: unknown, status = 200): Reply => ({ status, json });
    if (method === "GET" && path.startsWith("/api/close")) return ok(this.close());
    if (method === "GET" && path === "/api/reports/financial/bank-accounts") return ok({ accounts: this.accounts });
    if (path === "/api/agents/close-board") return ok({ ...this.board(), periods: this.periods(), asked: query.get("period") });
    const change = /^\/api\/agents\/close-board\/2026-11\/steps\/(\w+)\/(sign|reopen)$/.exec(path);
    if (change && method === "POST") {
      const item = this.step(change[1]!), status = this.status(item);
      if (item.owner === "local_admin" && this.role !== "LOCAL_ADMIN") return refusal(403, "CLOSE_STEP_ROLE", "Only a local admin can sign or reopen this step.");
      if (body?.expectedRevision !== item.revision) return refusal(409, "CLOSE_STEP_CHANGED", "This step has changed. Load the board again.");
      if (change[2] === "sign") {
        if (status === "done") return refusal(409, "CLOSE_STEP_ALREADY_DONE", "This step is already done.");
        if (status !== "ready") return refusal(409, "CLOSE_STEP_NOT_READY", "Finish the other steps before the final review.");
        if (item.noteReason && !String(body?.note ?? "").trim()) return refusal(409, "CLOSE_NOTE_REQUIRED", `${item.noteReason} Write a note that says why you sign this step.`);
        item.done = { kind: "person", name: (USERS[this.role] as { name: string }).name, at: `${this.today}T01:30:00+00:00`, packs: item.key === "reconciliation_done" ? this.proof().map((pack) => pack.id) : [] };
      } else {
        if (!String(body?.reason ?? "").trim()) return refusal(422, "CLOSE_REASON_REQUIRED", "Enter a reason for reopening this step.");
        Object.assign(item, { done: undefined, reopened: item.reopened + 1, reason: body?.reason, needsPerson: true });
      }
      item.revision += 1;
      return ok(this.board());
    }
    if (path === "/api/agents/evidence-packs") {
      if (method === "GET") return ok({ items: [...this.packs].reverse().map((pack) => this.pack(pack)) });
      const ref = String(body?.bankAccountRef ?? this.accounts[0]!.bankAccountRef);
      const made = { id: `pack-${this.packs.length + 1}`, version: (this.newest(ref)?.version ?? 0) + 1, bankAccountRef: ref, reviewed: false, createdAt: `${this.today}T01:20:00+00:00`, agent: false, books: this.books };
      this.packs.push(made);
      return ok(this.pack(made), 201);
    }
    const one = /^\/api\/agents\/evidence-packs\/([\w-]+)$/.exec(path);
    if (one) {
      const pack = this.packs.find((item) => item.id === one[1]);
      return pack ? ok(this.pack(pack)) : refusal(404, "EVIDENCE_PACK_NOT_FOUND", "This evidence pack was not found.");
    }
    const reply = answer({ method: method as "GET", path, query, body, role: this.role });
    return reply && typeof reply === "object" && "__raw" in reply ? undefined : ok(reply ?? []);
  }
}
