/**
 * UAT-02: the whole chain in one walk, on a real local backend. An emailed bill is read, proposed by an agent, approved, paid
 * from the bank statement, checked with yesterday's batch, reconciled, packed as evidence and signed at the month end.
 *
 * Every joint is checked twice: what the screen says, and the record the API holds. A failure starts with "BROKEN JOINT n".
 * chain-walk.config.ts says how to run it; docs/CHAIN_WALK.md tells the same story for a person.
 */
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { test, expect, type Browser, type Page } from "@playwright/test";

test.skip(!process.env.CHAIN_WALK_OWN_CONFIG, "run with: npm run test:chain (docs/CHAIN_WALK.md)");

type Role = "admin" | "accountant";
type Bill = { number: string; total: string };
type State = {
  month: string; account: string; openingBalance: string; prior: Bill; walk: Bill; batchId: string; statement: string; gate: Record<string, string>;
  cookies: Record<Role, Record<string, string>>;
};
type Action = {
  id: string; action: string; status: string; mode: string; proposedBy: { agentKey?: string }; subject: { id: string };
  events: { type: string; detail: { result?: { journalId?: string } } }[];
};
type Journal = { lines: { debit?: string | null; credit?: string | null }[] };
type BankLine = {
  id: string; reference: string; matchStatus: string;
  candidates: { recordId: string; documentId: string; status: string }[];
};
type Tomorrow = { prepared: unknown[]; actions: { action: string; tier: string; by: string }[]; postedBy: string[] };
type Step = { key: string; title: string; status: string; canSign: boolean; doneBy: { kind: string; name: string } | null; check: { status: string } | null };

const cents = (value: string | number) => Math.round(Number(value) * 100);
const amount = (value: number) => (value / 100).toFixed(2);
const grouped = (value: number) => amount(value).replace(/\B(?=(\d{3})+\.)/g, ",");

async function signedIn(browser: Browser, state: State, role: Role, problems: string[]) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await context.addCookies(Object.entries(state.cookies[role]).map(([name, value]) => ({
    name, value, domain: "localhost", path: name === "ai_refresh" ? "/api/auth" : "/api", httpOnly: true, sameSite: "Lax" as const,
  })));
  const page = await context.newPage();
  page.on("pageerror", (error) => problems.push(`${role}: ${error.message}`));
  /** The record behind the screen, read with this person's own session. */
  const record = async <T,>(path: string): Promise<T> => {
    const answer = await context.request.get(path);
    expect(answer.status(), `GET ${path}`).toBe(200);
    return await answer.json() as T;
  };
  const me = await record<{ id: string; name: string }>("/api/auth/me");
  return { page, record, id: me.id, name: me.name };
}

const saved = async (page: Page, button: string) => {
  const waiting = page.waitForEvent("download");
  await page.getByRole("button", { name: button }).click();
  return readFileSync(await (await waiting).path());
};
const sha256 = (data: Buffer) => createHash("sha256").update(data).digest("hex");

const fixture = async (command: string[], env: Record<string, string> = {}) => {
  const run = promisify(execFile)(process.env.CHAIN_WALK_PYTHON!, [resolve("tests/browser/chain-walk.fixture.py"), ...command], { timeout: 120_000, env: { ...process.env, ...env } });
  return (await run).stdout.trim().split("\n").at(-1)!;
};

test("the set-up refuses anything but a throwaway database on 127.0.0.1", async () => {
  const folder = join(process.env.CHAIN_WALK_WORK!, "with-env");
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, ".env"), "");
  const url = (value: string) => ({ CHAIN_WALK_DATABASE_URL: value, CHAIN_WALK_WORK: folder });
  // Nothing answers at any of these addresses, so even a missing guard could reach no database.
  const refused: [string, Record<string, string>, string][] = [
    ["another machine", url("postgresql://u@db.example.test:1/chain_walk"), "must be a database on 127.0.0.1"],
    ["another machine in the query", url("postgresql://u@127.0.0.1:1/chain_walk?host=db.example.test"), "must be a database on 127.0.0.1"],
    ["two machines", url("postgresql://u@127.0.0.1:1,db.example.test:1/chain_walk"), "must be a database on 127.0.0.1"],
    ["another database name", url("postgresql://u@127.0.0.1:1/accounting"), "must be a database on 127.0.0.1"],
    ["a backend folder with a .env file", { ...url("postgresql://u@127.0.0.1:1/chain_walk"), CHAIN_WALK_BACKEND: folder }, "has a .env file"],
  ];
  for (const command of [["serve"], ["email"], ["tomorrow", "x", "x"]]) await Promise.all(refused.map(async ([what, env, why]) => {
    const error = await fixture(command, env).then(() => null, (found: { stderr: string }) => found);
    expect(error?.stderr, `${command[0]} with ${what}`).toContain("chain-walk: refused.");
    expect(error?.stderr, `${command[0]} with ${what}`).toContain(why);
  }));
});

test("an emailed bill reaches the month-end evidence", async ({ browser }) => {
  const state = JSON.parse(readFileSync(join(process.env.CHAIN_WALK_WORK!, "state.json"), "utf8")) as State;
  const bill = state.walk, problems: string[] = [], times: string[] = [], began = Date.now();
  const admin = await signedIn(browser, state, "admin", problems);
  const accountant = await signedIn(browser, state, "accountant", problems);
  let joints = 0;

  async function joint(name: string, walk: () => Promise<void>) {
    const label = `${++joints}. ${name}`, from = Date.now();
    await test.step(label, async () => {
      try {
        await walk();
      } catch (error) {
        if (error instanceof Error) {
          error.message = `BROKEN JOINT ${label}\n${error.message}`;
          error.stack = `BROKEN JOINT ${label}\n${error.stack}`;
        }
        throw error;
      }
    });
    times.push(`${((Date.now() - from) / 1000).toFixed(1).padStart(6)} s  ${label}`);
  }

  let documentId = "", proposal = "", line = "", difference = "";
  const month = `period=${state.month}`;
  const bankLine = async () => (await accountant.record<BankLine[]>("/api/bank/transactions")).filter((row) => row.reference === bill.number);
  const closeStep = async () => (await accountant.record<{ steps: Step[] }>(`/api/agents/close-board?${month}`)).steps.find((step) => step.key === "reconciliation_done")!;

  await joint("The email becomes a read document", async () => {
    documentId = JSON.parse(await fixture(["email"])).documentId;
    expect(documentId, "the intake checks filed no document from the email").toBeTruthy();
    const document = await accountant.record<{ kind: string; category: string; contentRevision: number }>(`/api/documents/${documentId}`);
    expect(document).toMatchObject({ kind: "INVOICE", category: "ACCOUNTS_PAYABLE" });
    const { page } = accountant;
    await page.goto(`/workspace/documents/${documentId}`);
    await expect(page.locator("main")).toContainText(bill.number);
  });

  await joint("The Bills agent asks for approval", async () => {
    // The set-up first tried each lane with no evidence behind it. The gate is there; nothing here shows it can be passed.
    expect(state.gate, "no lane goes live without evidence").toEqual({ "bill.prepare": "409 AGENT_POLICY_EVIDENCE", "bank.payment": "409 AGENT_POLICY_EVIDENCE" });
    const waiting = (await admin.record<{ items: Action[] }>("/api/agents/actions?status=pending")).items
      .filter((item) => item.action === "document.approve_and_post" && item.subject.id === documentId);
    expect(waiting, "one proposal for the emailed bill").toHaveLength(1);
    expect(waiting[0]).toMatchObject({ mode: "live", proposedBy: { agentKey: "bills" } });
    proposal = waiting[0]!.id;
    const { page } = admin;
    await page.goto("/company/agents?tab=approve");
    await expect(page.locator("tr").filter({ hasText: bill.number })).toContainText(bill.total);
  });

  await joint("A local admin approves and posts the bill", async () => {
    const { page } = admin;
    await page.locator("tr").filter({ hasText: bill.number }).getByRole("button", { name: /^Review / }).click();
    await expect(page.getByRole("table").filter({ hasText: "Trade Payables" })).toContainText(bill.total);
    await page.getByRole("button", { name: "Approve and post" }).click();
    await expect(page.getByText("Approved and posted.", { exact: true })).toBeVisible();
    const done = await admin.record<Action>(`/api/agents/actions/${proposal}`);
    expect(done.status).toBe("executed");
    const journals = done.events.flatMap((event) => event.detail.result?.journalId ?? []);
    expect(new Set(journals).size, "one journal for the bill").toBe(1);
    const journal = await admin.record<Journal>(`/api/ledger/journals/${journals[0]}`);
    const sum = (side: "debit" | "credit") => journal.lines.reduce((total, line) => total + cents(line[side] ?? 0), 0);
    expect([sum("debit"), sum("credit")], "the journal's two sides equal the bill").toEqual([cents(bill.total), cents(bill.total)]);
    expect((await admin.record<{ status: string }>(`/api/documents/${documentId}`)).status).toBe("COMPLETED");
  });

  await joint("The bank statement brings one matching line", async () => {
    const { page } = accountant;
    await page.goto("/workspace/reconciliation");
    await expect(page.getByRole("button", { name: /PERUPOK LUDAI/ })).toBeVisible();
    await page.locator('input[type="file"]').setInputFiles(state.statement);
    await page.getByLabel("Bank account label").fill(state.account);
    await expect(page.getByLabel("Date format")).toHaveValue("dmy");
    await page.getByRole("button", { name: "Preview rows" }).click();
    await page.getByRole("button", { name: "Confirm import" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Imported 1 bank rows." })).toContainText("1 exact matches need review.");
    const found = await bankLine();
    expect(found, "one bank line with the bill's number").toHaveLength(1);
    line = found[0]!.id;
    expect(found[0]!.candidates.map((item) => item.documentId), "the line's suggested match").toEqual([documentId]);
  });

  await joint("The match pays the bill in the books", async () => {
    const bank = async () => cents((await admin.record<{ code: string; netBalance: string }[]>("/api/ledger/trial-balance")).find((row) => row.code === "1010")!.netBalance);
    const before = await bank(), { page } = admin;
    await page.goto(`/company/reconciliation?line=${line}`);
    await page.locator(".bank-transaction-detail").getByRole("button", { name: "Open review" }).click();
    await page.getByRole("button", { name: "Confirm and post payment" }).click();
    await expect(page.getByRole("heading", { name: "Posted payment journal" })).toBeVisible();
    expect((await bankLine())[0]).toMatchObject({ matchStatus: "matched" });
    expect(before - await bank(), "the bank account falls by the bill's total").toBe(cents(bill.total));
  });

  await joint("Yesterday's agent payment is checked and the batch closed", async () => {
    const { page } = accountant, path = `/api/agents/batches/${state.batchId}`;
    await page.goto(`/workspace/agents?tab=batch&batch=${state.batchId}`);
    await page.locator("button.agents-item").first().click();
    await expect(page.getByRole("table").filter({ hasText: "Trade Payables" })).toContainText(state.prior.total);
    await page.getByRole("button", { name: "Fine", exact: true }).click();
    await expect(page.getByText("Marked fine.")).toBeVisible();
    await page.getByRole("button", { name: "Mark batch reviewed" }).click();
    await expect(page.getByText("Batch reviewed.")).toBeVisible();
    const batch = await accountant.record<{ status: string; closedBy: string | null; picked: { verdict: string; reviewedBy: string }[] }>(path);
    expect(batch.status).toBe("closed");
    expect(batch.picked).toMatchObject([{ verdict: "fine", reviewedBy: accountant.id }]);
  });

  // That batch held a bill loaded separately. The walk's own bill and payment belong in no batch: a person posted both, and a
  // batch holds what an agent posted by itself. The same route that found yesterday's payment is asked for tomorrow's batch.
  await joint("The walk's own bill and payment belong in no batch", async () => {
    const found = JSON.parse(await fixture(["tomorrow", documentId, line])) as Tomorrow;
    expect(found.actions.map((item) => item.action), "what was done to the walk's own bill").toContain("document.approve_and_post");
    expect(found.postedBy, "a person posted the bill and the payment").toEqual(["local_admin", "local_admin"]);
    expect(found.actions.filter((item) => item.tier === "tier2"), "no agent acted on them by itself").toEqual([]);
    expect(found.prepared, "so tomorrow has no batch to review").toEqual([]);
  });

  // The statement ends where it opened, less the month's two payments. The books are ahead by June's card purchase, which the
  // demo statement shows and the demo books do not, so the person enters it as a book adjustment with its evidence.
  const closing = cents(state.openingBalance) - cents(state.prior.total) - cents(bill.total);

  await joint("The month's bank reconciliation completes", async () => {
    const books = cents((await admin.record<{ code: string; netBalance: string }[]>("/api/ledger/trial-balance")).find((row) => row.code === "1010")!.netBalance);
    const { page } = accountant, endsOn = `${state.month}-31`;
    await page.goto("/workspace/reconciliation");
    await page.getByRole("button", { name: "Period reconciliation" }).click();
    for (const [label, value] of [
      ["Bank account", state.account], ["Start date", `${state.month}-01`], ["End date", endsOn], ["Opening balance", state.openingBalance],
      ["Statement closing", amount(closing)], ["Book balance", amount(books)], ["Book adjustment", amount(closing - books)],
      ["Adjustment evidence", "SAMPLE: June card purchase, on the statement and not yet in the books"],
    ] as const) await page.getByLabel(label, { exact: true }).fill(value);
    await page.getByRole("button", { name: "Create period" }).click();
    await page.getByRole("button", { name: "Complete reconciliation" }).click();
    await expect(page.getByText("Reconciliation completed.")).toBeVisible();
    const period = (await accountant.record<{ endsOn: string }[]>("/api/bank/reconciliation/periods")).find((item) => item.endsOn === endsOn);
    expect(period).toMatchObject({ status: "completed", statementDifference: "0.00", unexplainedDifference: "0.00", unaccountedLines: 0 });
  });

  await joint("The evidence pack holds the month's figures", async () => {
    const { page } = accountant;
    await page.goto(`/workspace/close?${month}`);
    await page.getByRole("button", { name: "Build pack" }).click();
    await page.locator("dialog").getByRole("button", { name: "Build pack" }).click();
    await page.getByRole("button", { name: `Open pack v1, ${state.account}` }).click();
    const packs = (await accountant.record<{ items: { id: string; pdfSha256: string; workbookSha256: string; review: { status: string } }[] }>("/api/agents/evidence-packs?limit=5")).items;
    expect(packs).toHaveLength(1);
    expect(packs[0]!.review.status).toBe("reviewed");
    const packId = packs[0]!.id;
    const dialog = page.locator("dialog");
    await expect(dialog.locator(`[data-pack-id="${packId}"]`)).toContainText("Reviewed");
    expect(sha256(await saved(page, "Download PDF")), "the PDF is the stored one").toBe(packs[0]!.pdfSha256);
    expect(sha256(await saved(page, "Download workbook")), "the workbook is the stored one").toBe(packs[0]!.workbookSha256);
    const figures = (await accountant.record<{ figures: { key: string; amount: string }[] }>(`/api/agents/evidence-packs/${packId}/figures`)).figures;
    expect(cents(figures.find((item) => item.key === "statementBalance")!.amount)).toBe(closing);
    const shown = (key: string) => dialog.locator(`[data-figure="${key}"]`);
    await expect(shown("statementBalance")).toContainText(grouped(closing));
    // The demo books' opening balance is not on the statement, so this pack does not tie. The walk says so; it does not hide it.
    difference = grouped(cents(figures.find((item) => item.key === "difference")!.amount));
    await expect(shown("difference")).toContainText(difference);
  });

  await joint("The close step is signed", async () => {
    const { page } = accountant, before = await closeStep();
    expect(before, "the step's check passes and it waits for a person").toMatchObject({ canSign: true, check: { status: "pass" } });
    await page.goto(`/workspace/close?${month}`);
    await page.getByRole("button", { name: `Sign ${before.title}` }).click();
    await page.locator("dialog").getByRole("button", { name: "Sign this step" }).click();
    await expect(page.locator("tr").filter({ has: page.locator('[data-step="reconciliation_done"]') }).locator(".cl-c-status")).toHaveText("Done");
    expect(await closeStep()).toMatchObject({ status: "done", doneBy: { kind: "person", name: accountant.name } });
  });

  expect(problems, "errors thrown by the pages").toEqual([]);
  console.log([`The walk took ${((Date.now() - began) / 1000).toFixed(1)} s.`, ...times, `The pack's own difference: RM ${difference} (docs/CHAIN_WALK.md, "What the walk does not prove").`].join("\n"));
});
