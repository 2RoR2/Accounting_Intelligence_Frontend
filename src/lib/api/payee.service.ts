import { get, post } from "./client";

/**
 * SEC-06: a bill whose bank account differs from the supplier's earlier bills is held until a person has phoned the
 * supplier on a number that was on file before the bill arrived. The server decides what is held and who may record.
 */
export type CallResult = "confirmed" | "not_confirmed" | "no_answer";
export interface PayeeNumber { id: string; name: string | null; phone: string; onFileSince: string }
export interface CallBack {
  id: string;
  contentRevision: number;
  accountLast4: string;
  supplier: string;
  calledByName: string | null;
  numberUsed: string;
  calledAt: string;
  answeredBy: string | null;
  result: CallResult;
  recordedAt: string;
}
export interface PayeeCheck {
  documentId: string;
  contentRevision: number;
  /** False when nothing was compared. `held` says on its own whether the bill waits. */
  checked: boolean;
  /** FIXES-18E: a plain line about the account, in the server's own words. It asks for nothing and stops nothing. */
  notice: { title: string; text: string } | null;
  accountChanged: boolean;
  accountLast4: string | null;
  holdEnabled: boolean;
  held: boolean;
  numbers: PayeeNumber[];
  /** Newest first. */
  callBacks: CallBack[];
}
export interface NewCallBack {
  numberId: string;
  calledAt: string;
  answeredBy: string | null;
  result: CallResult;
  expectedContentRevision: number;
  accountLast4: string;
}

const payeePath = (documentId: string) => `/api/agents/payee/documents/${encodeURIComponent(documentId)}`;

/** Null when the answer is not a payee check. */
export function normalisePayeeCheck(value: unknown): PayeeCheck | null {
  const check = value as PayeeCheck | null;
  if (!check || typeof check !== "object" || typeof check.documentId !== "string") return null;
  const { title, text } = (check.notice ?? {}) as { title?: unknown; text?: unknown };
  const notice = typeof title === "string" && typeof text === "string" && title.trim() && text.trim() ? { title, text } : null;
  return { ...check, notice, numbers: Array.isArray(check.numbers) ? check.numbers : [], callBacks: Array.isArray(check.callBacks) ? check.callBacks : [] };
}
export const getPayeeCheck = async (documentId: string) => normalisePayeeCheck(await get<unknown>(payeePath(documentId)));
/** One call, one record. Never retried: records cannot be changed or removed. */
export const recordCallBack = (documentId: string, call: NewCallBack) => post<CallBack>(`${payeePath(documentId)}/call-backs`, call);
