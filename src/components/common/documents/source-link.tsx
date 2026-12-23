"use client";
/**
 * FE-13: from a value to where it was read. A SourceLink is one value a person can follow to its source; the viewer
 * beside it draws the stored region. Nothing here works out a position: the page and the box are the stored ones.
 */
import type { ReactNode, Ref } from "react";
import type { Extraction, SourceEvidence } from "@/types";

export interface ReadField { key: string; pages: number[]; value: string | null; checked: boolean }

const pagesOf = (evidence: SourceEvidence[] | undefined) =>
  [...new Set((evidence ?? []).flatMap((item) => (typeof item.page === "number" ? [item.page] : [])))];

/** Every field that was read: the ones the agent checked, in its order, then the rest of the extraction. */
export function readFields(extraction: Extraction | null, checked: Array<Omit<ReadField, "checked">>): ReadField[] {
  const listed = checked.map((item) => {
    const own = extraction?.fields[item.key];
    return { key: item.key, value: item.value ?? own?.value ?? null, pages: item.pages.length ? item.pages : pagesOf(own?.evidence), checked: true };
  });
  const seen = new Set(listed.map((item) => item.key));
  const rest = Object.entries(extraction?.fields ?? {})
    .filter(([key, field]) => !seen.has(key) && field.value !== null && field.value !== "")
    .map(([key, field]) => ({ key, value: field.value, pages: pagesOf(field.evidence), checked: false }));
  return [...listed, ...rest];
}

/** What a value says about its source: the page, and whether a place on it is stored. */
export function placeText(evidence: SourceEvidence[] | undefined, pages: number[]): string {
  if (!pages.length) return "Page not recorded";
  const placed = (evidence ?? []).some((item) => item.bbox && typeof item.page === "number");
  return `Page ${pages.join(", ")}${placed ? "" : ", place not stored"}`;
}

export function SourceLink({ label, value, place, selected, onSelect, ref }: {
  label: ReactNode; value: ReactNode; place: string; selected: boolean; onSelect: () => void; ref?: Ref<HTMLButtonElement>;
}) {
  return (
    <button ref={ref} type="button" className="source-link" aria-pressed={selected} onClick={onSelect}>
      <span>{label}</span>
      <strong>{value}</strong>
      <span className="agents-muted">{place}</span>
    </button>
  );
}
