import { get, post } from "./client";
import { normaliseClose, type CloseState } from "@/features/common/close/close-contract";

/**
 * Month-end close assistant (backend docs/api/close-assistant.md). The page works with AI_ASSIST off: the two AI checks
 * then come back as "off". Sign-off is a local admin's decision; it closes the period for posting and posts nothing.
 */
export const getClose = async (period?: string): Promise<CloseState> =>
  normaliseClose(await get<unknown>(period ? `/api/close/${encodeURIComponent(period)}` : "/api/close"));

export interface SignOffResult { period: { code: string; status: string }; signedOffBy: string; signedOffAt: string; score: { label: string } }

export const signOffClose = (period: string, note: string): Promise<SignOffResult> =>
  post<SignOffResult>(`/api/close/${encodeURIComponent(period)}/sign-off`, note.trim() ? { note: note.trim() } : {});
