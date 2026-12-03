import { ApiError, api, get, json } from "./client";

/**
 * Suggested expense account for a scanned supplier bill (backend docs/api/account-suggestions.md), behind AI_ASSIST.
 * Counted from the company's own posted bills; no AI model. With AI_ASSIST off the backend answers
 * 403 {detail:{code:"AI_ASSIST_OFF"}} and the review page shows nothing.
 */
export type SuggestionConfidence = "high" | "medium" | "low";
export type SuggestionStatus = "suggested" | "applied" | "no_history" | "no_supplier" | "not_applicable";

export interface SuggestedAccount {
  accountId: string; code: string; name: string; confidence: SuggestionConfidence; reasons: string[];
  usedOn: number; lastUsed: string | null; isSupplierDefault: boolean;
}

export interface AccountSuggestions {
  documentId: string; contentRevision: number; scope: "document"; status: SuggestionStatus; message: string | null;
  supplier: { id: string; name: string } | null; outOf: number;
  suggestion: SuggestedAccount | null; alternatives: SuggestedAccount[];
  currentAccount: { accountId: string; code: string; name: string; source: "supplier_default" | "company_default" } | null;
  applied?: boolean;
}

/** True when the server says AI suggestions are off: the feature is then treated as absent, not as an error. */
export function isSuggestionsOff(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 403 || error.details?.code === "AI_ASSIST_OFF");
}

const path = (documentId: string) => `/api/documents/${encodeURIComponent(documentId)}/account-suggestions`;

/** The suggestion for one document, or null when AI_ASSIST is off. */
export async function getAccountSuggestions(documentId: string): Promise<AccountSuggestions | null> {
  try {
    return await get<AccountSuggestions>(path(documentId));
  } catch (error) {
    if (isSuggestionsOff(error)) return null;
    throw error;
  }
}

/** A person applies one suggested account: it becomes the supplier's default expense account (audited server side). */
export const applyAccountSuggestion = (documentId: string, accountId: string) =>
  api<AccountSuggestions>(`${path(documentId)}/apply`, json("POST", { accountId }));
