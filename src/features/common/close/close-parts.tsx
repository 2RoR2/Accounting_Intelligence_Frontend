import Link from "next/link";
import { resolveEvidenceHref } from "@/features/common/inbox/inbox-contract";
import type { CloseEvidence } from "./close-contract";

/** Small parts the check list and the close board share. */
export const pageHref = (path: string | undefined, prefix: string) => (path?.startsWith("#") ? path : resolveEvidenceHref(path, prefix));

export function EvidenceList({ items, prefix }: { items: CloseEvidence[]; prefix: string }) {
  if (!items.length) return null;
  return <ul className="cl-evidence">{items.map((entry, index) => {
    const href = pageHref(entry.href, prefix);
    return <li key={`${entry.label}-${index}`}>
      <span className="cl-ev-label">{entry.label}</span>
      <span className="cl-ev-value">{href ? <Link href={href}>{entry.value || "Open"}</Link> : entry.value}</span>
    </li>;
  })}</ul>;
}
