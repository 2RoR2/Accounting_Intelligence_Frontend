import { ApiError } from "@/lib/api/client";
import type { CallResult, NewCallBack, PayeeCheck } from "@/lib/api/payee.service";
import { errorCode, isUnknownOutcome } from "@/features/common/agents/supervision-logic";

/** SEC-06's rules in words. The server holds and clears a bill; nothing here can. */

export const CALL_RESULTS: Array<[CallResult, string]> = [
  ["confirmed", "They confirmed the new account"],
  ["not_confirmed", "They did not confirm it"],
  ["no_answer", "Nobody answered"],
];
export const resultWords = (result: CallResult) => CALL_RESULTS.find(([value]) => value === result)?.[1] ?? result;

export interface PayeeNotice { tone: "held" | "clear" | "open"; title: string; text: string; canRecord: boolean }

/** What to say about this bill's bank account, or null when there is nothing to say. */
export function payeeNotice(check: PayeeCheck | null | undefined): PayeeNotice | null {
  if (!check) return null;
  if (!check.checked) {
    if (!check.held) return null;
    return { tone: "held", title: "On hold: the bank account could not be checked", canRecord: false,
      text: "It could not be compared with this supplier's earlier bills, so no call can be recorded. The bill can be returned or rejected." };
  }
  if (!check.accountChanged) return null;
  const account = `This bill asks for payment to an account ending ${check.accountLast4}. The supplier's earlier bills used a different one.`;
  if (check.held) {
    return check.numbers.length
      ? { tone: "held", title: "On hold: the bank account changed", canRecord: true,
        text: `${account} Phone the supplier on a number below, not on one printed on the bill.` }
      : { tone: "held", title: "On hold: the bank account changed", canRecord: false,
        text: `${account} No phone number was on file for this supplier before the bill arrived, so no call can be recorded. The bill can be returned or rejected.` };
  }
  if (check.callBacks[0]?.result === "confirmed" && check.callBacks[0].accountLast4 === check.accountLast4) {
    return { tone: "clear", title: "The new bank account was confirmed by phone", text: account, canRecord: check.numbers.length > 0 };
  }
  return { tone: "open", title: "The bank account changed", text: account, canRecord: check.numbers.length > 0 };
}

export interface CallForm { numberId: string; calledAt: string; result: CallResult | ""; answeredBy: string }
export const EMPTY_CALL: CallForm = { numberId: "", calledAt: "", result: "", answeredBy: "" };
export const ANSWERED_BY_MAX = 200;
/** The form's date and time are Malaysian, wherever the browser is. */
export const malaysianTime = (value: string) => `${value.length === 16 ? `${value}:00` : value}+08:00`;

export function callErrors(form: CallForm, now = Date.now()): Partial<Record<keyof CallForm, string>> {
  const errors: Partial<Record<keyof CallForm, string>> = {};
  const at = form.calledAt ? Date.parse(malaysianTime(form.calledAt)) : NaN;
  if (!form.numberId) errors.numberId = "Choose the number you called.";
  if (Number.isNaN(at)) errors.calledAt = "Give the date and time of the call.";
  else if (at > now) errors.calledAt = "The call cannot be in the future.";
  if (!form.result) errors.result = "Choose what happened.";
  if (form.result && form.result !== "no_answer" && !form.answeredBy.trim()) errors.answeredBy = "Say who answered.";
  return errors;
}

/** The record as the server takes it: about the account and the version that were on screen when the form opened. */
export const callBody = (form: CallForm, check: PayeeCheck): NewCallBack => ({
  numberId: form.numberId,
  calledAt: malaysianTime(form.calledAt),
  answeredBy: form.result === "no_answer" ? null : form.answeredBy.trim(),
  result: form.result as CallResult,
  expectedContentRevision: check.contentRevision,
  accountLast4: check.accountLast4 ?? "",
});

/** `stay` keeps the form open: only when the server refused what was typed, so it is certain nothing was recorded. */
export function callFailure(error: unknown): { stay: boolean; message: string } {
  if (isUnknownOutcome(error)) {
    return { stay: false, message: "The answer did not arrive, so it is not known whether the call was recorded. Check the calls listed here before you record it again." };
  }
  if (errorCode(error) === "PAYEE_DOCUMENT_CHANGED") {
    return { stay: false, message: "Not recorded. The document changed while the form was open. Check the account again before you record a call." };
  }
  return { stay: (error as ApiError).status === 422, message: (error as Error).message };
}
