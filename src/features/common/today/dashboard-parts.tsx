"use client";

/**
 * The pieces both dashboards are made of (UI-09). One level of surface: a section sits on the page under its heading,
 * it may be one surface, nothing with a border sits inside it, and rows are divided by hairlines. So a surface here
 * has a background and no border of its own.
 */
import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";

export const SURFACE = "min-w-0 rounded-container bg-surface";

export function Section({ id, title, hint, actions, children }: { id: string; title: ReactNode; hint?: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex h-full min-w-0 flex-col">
      <div className="mb-2 flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <h2 id={id} className="m-0 text-md font-semibold text-ink">{title}</h2>
          {hint && <p className="m-0 mt-0.5 text-xs text-ink-muted">{hint}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">{actions}</div>}
      </div>
      {children}
    </section>
  );
}

export function SectionLink({ href, title, children }: { href: string; title?: string; children: ReactNode }) {
  return (
    <Link href={href} title={title} className="inline-flex items-center gap-1 text-sm text-brand hover:underline">
      {children} <ArrowRight size={14} aria-hidden />
    </Link>
  );
}

/** A section that could not be loaded says so and offers another go: never a dash that could pass for a figure. */
export function SectionProblem({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-base text-ink-muted">
      <span>{message}</span>
      <button type="button" className="btn small" onClick={onRetry}>Try again</button>
    </div>
  );
}

export function SectionNote({ children }: { children: ReactNode }) {
  return <p className="m-0 px-4 py-3 text-base text-ink-muted">{children}</p>;
}

/** The rows of "Attention needed": one surface, divided by hairlines. */
export function AttentionList({ children }: { children: ReactNode }) {
  return <ul className={cn(SURFACE, "m-0 list-none divide-y divide-line overflow-hidden p-0")}>{children}</ul>;
}

/**
 * One kind of work that is waiting: how many, what, one line of detail and an arrow; the whole row opens it.
 * `mark` is for a row an agent adds later (FE-02): the indigo sign before the words.
 */
export function AttentionRow({ count, title, detail, href, mark }: { count: ReactNode; title: ReactNode; detail: ReactNode; href?: string | null; mark?: ReactNode }) {
  const content = (
    <>
      <span className="text-right text-lg font-semibold text-ink tabular-nums">{count}</span>
      <span className="min-w-0">
        <span className="flex items-center gap-1.5 text-base font-semibold text-ink">{mark}{title}</span>
        <span className="block truncate text-xs text-ink-muted max-sm:whitespace-normal">{detail}</span>
      </span>
      <ArrowRight size={16} aria-hidden className="text-brand" />
    </>
  );
  const row = "grid min-h-14 grid-cols-[3rem_minmax(0,1fr)_auto] items-center gap-3 px-4 py-2";
  return (
    <li data-slot="attention-row">
      {href
        ? <Link href={href} className={cn(row, "no-underline hover:bg-surface-inset focus-visible:shadow-focus")}>{content}</Link>
        : <div className={row}>{content}</div>}
    </li>
  );
}

export type Figure = { key: string; label: string; value: ReactNode; basis?: ReactNode; href?: string; title?: string };

/** Figures side by side on one surface, divided by hairlines (a 1 px gap over the line colour, so no cell has a border).
 * Three figures share the row, because a missing fourth would show as a grey cell. */
export function FigureRow({ label, figures }: { label: string; figures: Figure[] }) {
  return (
    <div role="group" aria-label={label} className={cn("grid grid-cols-1 gap-px overflow-hidden rounded-container bg-line",
      figures.length === 3 ? "min-[480px]:grid-cols-3" : "min-[480px]:grid-cols-2 min-[1101px]:grid-cols-4")}>
      {figures.map((figure) => {
        const body = (
          <>
            <span className="block text-xs font-semibold text-ink-muted">{figure.label}</span>
            <strong className="mt-1 block text-lg font-semibold wrap-break-word text-ink tabular-nums">{figure.value}</strong>
            {figure.basis && <span className="mt-0.5 block text-xs text-ink-muted">{figure.basis}</span>}
          </>
        );
        const cell = "block min-w-0 bg-surface px-4 py-3";
        return figure.href
          ? <Link key={figure.key} href={figure.href} title={figure.title} className={cn(cell, "no-underline hover:bg-surface-inset focus-visible:shadow-focus")}>{body}</Link>
          : <div key={figure.key} title={figure.title} className={cell}>{body}</div>;
      })}
    </div>
  );
}
