import type { FraudFlag, FraudResult } from "@/features/common/inbox/inbox-contract";

/**
 * The Fraud Shield flags an approval-queue card must show. A missing result (AI_ASSIST off, or the check failed) has
 * none, exactly as on the document page: the warnings advise, they never block, and approval still works without them.
 */
export function fraudWarningsOf(result: FraudResult | null | undefined): FraudFlag[] {
  return result?.flags ?? [];
}
