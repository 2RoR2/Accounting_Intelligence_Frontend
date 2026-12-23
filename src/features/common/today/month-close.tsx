"use client";

import Link from "next/link";
import { cn } from "@/lib/utils";
import type { CloseLineView } from "@/lib/today";
import { Section, SectionLink, SURFACE } from "./dashboard-parts";

/** Month-end close: the month, the checks that block it, how far it is, and the way to the close page. */
export function MonthClose({ close }: { close: CloseLineView }) {
  const blocking = close.month?.blocking ?? 0;
  return (
    <Section id="dash-month-title" title="Month-end close">
      <div className={cn(SURFACE, "flex-1 p-4")}>
        {close.month ? (
          <p className="m-0 flex flex-wrap items-baseline justify-between gap-x-3">
            <strong className="text-base font-semibold text-ink">Close {close.month.label}</strong>
            {blocking > 0 && <span className="text-sm text-ink-muted">{blocking} {blocking === 1 ? "check blocks" : "checks block"}</span>}
          </p>
        ) : <p className="m-0 text-base font-semibold text-ink">{close.headline}</p>}
        <p className="m-0 mt-1 text-xs text-ink-muted">{close.detail}</p>
        {close.score && (
          <div className="mt-3">
            <div role="progressbar" aria-label={`Close checks: ${close.score.label}`} aria-valuemin={0} aria-valuemax={close.score.total}
              aria-valuenow={close.score.passed} className="h-2 overflow-hidden rounded-full bg-surface-inset">
              <div className="h-full rounded-full bg-brand" style={{ width: `${close.score.percent}%` }} />
            </div>
            <p className="m-0 mt-1 text-sm text-ink">{close.score.label}</p>
          </div>
        )}
        {close.checks.length > 0 && (
          <ul aria-label="Checks that block the close" className="m-0 mt-2 list-none divide-y divide-line p-0">
            {close.checks.map((check) => (
              <li key={check.key} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 py-2.5">
                <span className="min-w-0 flex-[1_1_200px]">
                  <strong className="block text-sm font-semibold text-ink">{check.title}</strong>
                  <span className="block text-xs text-ink-muted">{check.detail}</span>
                </span>
                <Link className="btn small" href={check.href}>{check.action}</Link>
              </li>
            ))}
          </ul>
        )}
        <p className="m-0 mt-3 flex flex-wrap items-center gap-x-2 text-sm text-ink-muted">
          {close.missing && <span className="w-full">{close.missing}</span>}
          <SectionLink href={close.href}>Open the close page for every check</SectionLink>
        </p>
      </div>
    </Section>
  );
}
