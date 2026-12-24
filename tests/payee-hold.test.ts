/** FE-02 for SEC-06: what the review page says about a held bank account, and what a recorded call sends. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ApiError } from "../src/lib/api/client";
import { normalisePayeeCheck, type CallBack, type PayeeCheck } from "../src/lib/api/payee.service";
import { callBody, callErrors, callFailure, EMPTY_CALL, payeeNotice, type CallForm } from "../src/features/common/documents/review/payee-logic";

const number = { id: "n1", name: null, phone: "+60 3-5555 0142", onFileSince: "2025-03-04T02:00:00Z" };
const call = (result: CallBack["result"], accountLast4 = "7781") => ({ id: result, accountLast4, result }) as CallBack;
const check = (change: Partial<PayeeCheck> = {}): PayeeCheck => ({ documentId: "d1", contentRevision: 3, checked: true, notice: null, accountChanged: true, accountLast4: "7781",
  holdEnabled: true, held: true, numbers: [number], callBacks: [], ...change });
const now = Date.parse("2026-12-15T01:30:00Z");
const complete: CallForm = { numberId: "n1", calledAt: "2026-12-15T09:05", result: "confirmed", answeredBy: " Synthetic Clerk " };

test("the hold is described as the server reports it, never decided here", () => {
  assert.equal(payeeNotice(null), null);
  assert.equal(payeeNotice(check({ accountChanged: false, held: false })), null);
  assert.equal(payeeNotice(check())?.tone, "held");
  assert.equal(payeeNotice(check({ callBacks: [call("confirmed")] }))?.tone, "held", "held is the server's word, whatever the calls say");
  assert.equal(payeeNotice(check({ held: false, callBacks: [call("confirmed")] }))?.tone, "clear");
  assert.equal(payeeNotice(check({ held: false, callBacks: [call("confirmed", "1111")] }))?.tone, "open", "a call about another account confirms nothing");
  assert.equal(payeeNotice(check({ held: false, holdEnabled: false }))?.tone, "open", "the hold is off for the company: not called confirmed");
});

test("no number on file, or no comparison, means no call can be recorded", () => {
  assert.equal(payeeNotice(check({ numbers: [] }))?.canRecord, false);
  assert.match(payeeNotice(check({ numbers: [] }))!.text, /returned or rejected/);
  const unchecked = payeeNotice(check({ checked: false, accountChanged: false, accountLast4: null }));
  assert.deepEqual([unchecked?.tone, unchecked?.canRecord], ["held", false]);
});

test("a call is sent about the account and version on screen, in Malaysian time", () => {
  assert.deepEqual(Object.keys(callErrors(EMPTY_CALL, now)).sort(), ["calledAt", "numberId", "result"]);
  assert.deepEqual(callErrors(complete, now), {});
  assert.ok(callErrors({ ...complete, calledAt: "2026-12-15T09:31" }, now).calledAt);
  assert.ok(callErrors({ ...complete, answeredBy: " " }, now).answeredBy);
  assert.deepEqual(callErrors({ ...complete, result: "no_answer", answeredBy: "" }, now), {});
  assert.deepEqual(callBody(complete, check()), { numberId: "n1", calledAt: "2026-12-15T09:05:00+08:00", answeredBy: "Synthetic Clerk", result: "confirmed",
    expectedContentRevision: 3, accountLast4: "7781" });
  assert.equal(callBody({ ...complete, result: "no_answer" }, check()).answeredBy, null);
});

test("the form stays open only when it is certain that nothing was recorded", () => {
  assert.equal(callFailure(new ApiError("No.", 422, { code: "PAYEE_CALL_TIME" })).stay, true);
  assert.equal(callFailure(new ApiError("No.", 409, { code: "PAYEE_DOCUMENT_CHANGED" })).stay, false);
  assert.deepEqual([callFailure(new Error("dropped")).stay, /not known/.test(callFailure(new Error("dropped")).message)], [false, true]);
});

test("FIXES-18E: the server's line is kept word for word, holds nothing, and an unusable one is no line", () => {
  const notice = { title: "Bank account not compared", text: "Check <b>both</b> before you approve." };
  const open = check({ checked: false, held: false, accountChanged: false, accountLast4: null, notice });
  assert.deepEqual(normalisePayeeCheck(open)?.notice, notice);
  assert.equal(payeeNotice(open), null, "not compared is not held");
  for (const bad of [undefined, null, "text", {}, { title: "Only a title" }, { title: " ", text: "x" }, { title: 1, text: 2 }]) assert.equal(normalisePayeeCheck({ ...open, notice: bad })?.notice, null);
});

test("an answer that is not a payee check is no check, and the page offers no way round the hold", () => {
  for (const value of [null, [], {}, "text"]) assert.equal(normalisePayeeCheck(value), null);
  const source = ["src/lib/api/payee.service.ts", "src/features/common/documents/review/payee-hold.tsx"].map((path) => readFileSync(path, "utf8")).join("\n");
  assert.doesNotMatch(source, /payee\/hold|setHold|override|anyway/i);
});
