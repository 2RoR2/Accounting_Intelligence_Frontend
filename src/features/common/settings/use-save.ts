"use client";
import { useEffect, useRef, useState } from "react";
import type { User } from "@/types";
import { useFreshCode } from "@/features/common/agents/step-up";
import { errorCode, failureOutcome, FreshCodeCancelled } from "@/features/common/agents/supervision-logic";
import type { AgentPolicy } from "@/lib/api/agent-supervision.service";

export type SettingsProps = { user: User; policy: AgentPolicy; onChanged: () => Promise<void>; onMessage: (message: string) => void };

/** Saves once, whatever is clicked, asks for a fresh code when the server wants one (RBAC-05), and reads the server again after a refusal or a lost answer. */
export function useSave({ onChanged, onMessage }: Pick<SettingsProps, "onChanged" | "onMessage">) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<{ message: string; code?: string }>();
  const sending = useRef(false);
  const alive = useRef(true);
  const freshCode = useFreshCode();
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  async function save(work: () => Promise<unknown>, done: string): Promise<boolean> {
    if (sending.current) return false;
    sending.current = true;
    setBusy(true);
    setFailed(undefined);
    try {
      await freshCode.run(work);
      onMessage(done);
      await onChanged();
      return true;
    } catch (error) {
      const outcome = failureOutcome(error);
      if (!(error instanceof FreshCodeCancelled)) await onChanged();
      // A changed version remounts the form, so a save that did go through shows its stored figures.
      if (alive.current) setFailed({ message: outcome.message, code: errorCode(error) });
      else onMessage("The settings were read again. Check them before you change anything.");
      return false;
    } finally {
      sending.current = false;
      if (alive.current) setBusy(false);
    }
  }
  return { busy, failure: failed?.message ?? "", failureCode: failed?.code, clearFailure: () => setFailed(undefined), save, codeDialog: freshCode.dialog };
}
