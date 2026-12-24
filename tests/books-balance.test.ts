/** FE-14: how the books-balance answer (LED-02) is read. Nothing is called balanced from missing evidence. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { booksLinks, normaliseBooks, summariseBooks } from "../src/features/common/close/books-balance-contract";

const KEYS = ["debits-equal-credits", "payables-control", "receivables-control", "bank-balance", "opening-continuity"];
const figures = (left: unknown, right: unknown) => [{ label: "Left", amount: left }, { label: "Right", amount: right }];
const good = (key: string) => ({ key, title: key, state: "balances", figures: figures(10.5, 10.5), difference: 0 });
const answer = (...changed: Array<Record<string, unknown>>) => ({
  checks: KEYS.map((key) => ({ ...good(key), ...changed.find((item) => item.key === key) })),
});
const summary = (raw: unknown) => summariseBooks(normaliseBooks(raw), "November 2026");

test("all five balance: the books balance", () => {
  assert.deepEqual(summary(answer()), { state: "balances", title: "Books balance", detail: "November 2026 · all 5 checks agree" });
});

test("one difference names the exact amount, one sen included", () => {
  const found = summary(answer({ key: "receivables-control", state: "differs", figures: figures(100.01, 100), difference: 0.01 }));
  assert.equal(found.state, "differs");
  assert.equal(found.title.replace(/\u00a0/g, " "), "Books differ by RM 0.01");
  assert.equal(found.detail, "November 2026 · receivables · the other 4 checks agree");
});

test("two differences are counted and never added up", () => {
  const found = summary(answer(
    { key: "bank-balance", state: "differs", figures: figures(5, 1), difference: 4 },
    { key: "payables-control", state: "differs", figures: figures(9, 2), difference: 7 },
    { key: "opening-continuity", state: "cannot be checked yet", figures: figures(null, null), reason: "No statement." },
  ));
  assert.equal(found.title, "Books differ: 2 of 5 checks");
  assert.equal(found.detail, "November 2026 · 2 agree, 1 cannot be checked yet");
  assert.doesNotMatch(found.title + found.detail, /RM/);
});

test("an uncheckable row gives its reason and says how many more there are", () => {
  const found = summary(answer(
    { key: "bank-balance", state: "cannot be checked yet", figures: figures(null, null), difference: null, reason: "No statement." },
    { key: "opening-continuity", state: "cannot be checked yet", figures: figures(null, null), difference: null, reason: "Not closed." },
  ));
  assert.equal(found.state, "cannot");
  assert.equal(found.title, "Books cannot be checked yet");
  assert.equal(found.detail, "November 2026 · 3 of 5 agree. Bank: No statement. And 1 more reason.");
});

test("missing figures are never zero and never balance", () => {
  for (const amount of [null, undefined, "", "abc", Number.NaN]) {
    const books = normaliseBooks(answer({ key: "bank-balance", figures: figures(amount, amount) }));
    const bank = books.find((check) => check.key === "bank-balance")!;
    assert.equal(bank.state, "cannot", `amount ${String(amount)}`);
    assert.deepEqual(bank.figures.map((figure) => figure.amount), [null, null]);
    assert.ok(bank.reason);
  }
});

test("a missing check, an unknown state or unequal figures never balance", () => {
  const four = { checks: answer().checks.slice(0, 4) };
  assert.equal(summary(four).state, "cannot");
  assert.equal(normaliseBooks(four).length, 5);
  assert.equal(summary(answer({ key: "bank-balance", state: "fine" })).state, "cannot");
  assert.equal(summary(answer({ key: "bank-balance", figures: figures("10.00", "10.01") })).state, "cannot");
  assert.equal(summary(answer({ key: "bank-balance", figures: figures("10.50", 10.5) })).state, "balances");
});

test("a line that does not balance keeps its check from balancing", () => {
  const books = normaliseBooks(answer({ key: "opening-continuity", lines: [
    { label: "Current …0001", state: "balances", figures: figures(1, 1) },
    { label: "Savings …0002", state: "cannot be checked yet", figures: figures(null, null), reason: "No reconciliation." },
  ] }));
  assert.equal(books[4].state, "cannot");
  assert.equal(books[4].lines.length, 2);
});

test("no checks at all is an empty answer, not a balance", () => {
  for (const raw of [[], {}, null, { checks: [] }]) assert.deepEqual(normaliseBooks(raw), []);
  assert.equal(summariseBooks([], "November 2026").state, "cannot");
});

test("links pass the month's end only to pages that read it", () => {
  const month = { startsOn: "2026-11-01", endsOn: "2026-11-30" };
  const hrefs = (key: string) => booksLinks(key, "company", month).map((link) => link.href);
  assert.deepEqual(hrefs("debits-equal-credits"), ["/company/reports?view=trial-balance"]);
  assert.match(booksLinks("debits-equal-credits", "company", month)[0].beside!, /^opens on its own date; this check is at 30 Nov 2026$/);
  assert.deepEqual(hrefs("payables-control"), [
    "/company/reports?view=general-ledger&fromDate=2026-11-01&toDate=2026-11-30",
    "/company/reports?view=payables-ageing&asOf=2026-11-30",
  ]);
  assert.equal(hrefs("receivables-control")[1], "/company/reports?view=receivables-ageing&asOf=2026-11-30");
  assert.deepEqual(hrefs("bank-balance"), ["/company/reconciliation?period=2026-11"]);
  assert.deepEqual(hrefs("opening-continuity"), ["/company/reconciliation"]);
});

test("negative amounts keep their sign, and the same size with the other sign differs", () => {
  assert.equal(summary(answer({ key: "bank-balance", figures: figures(-250.75, -250.75) })).state, "balances");
  assert.equal(summary(answer({ key: "bank-balance", figures: figures(-250.75, 250.75) })).state, "cannot");
  const found = summary(answer({ key: "bank-balance", state: "differs", figures: figures(-0.5, 0.5), difference: -1 }));
  assert.match(found.title, /^Books differ by /);
  assert.match(found.title, /1\.00/);
});
