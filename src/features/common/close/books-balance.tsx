"use client";

/**
 * FE-14: the tally strip, on Home and on the Close page. One closed line says whether a month's books agree; opened, it
 * lists the five checks (LED-02) with their figures and the pages that list the entries. It only reads: nothing here
 * posts or changes a sign-off.
 *
 * Coloured and muted words sit in `div` and `b`: the old dark theme paints every span, strong, small and p near-white.
 * The surface has one border and nothing bordered inside it (UI-09's dashboard rule).
 */
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { AlertTriangle, ArrowRight, CheckCircle2, ChevronDown, ChevronUp, CircleHelp } from "lucide-react";
import { useResource } from "@/features/common/hooks/use-resource";
import { getBooksBalance } from "@/lib/api/close.service";
import { cn } from "@/lib/utils";
import type { User } from "@/types";
import {
  STATE_WORD, booksLinks, summariseBooks, type BooksCheck, type BooksFigure, type BooksState,
} from "./books-balance-contract";
import { money } from "./close-contract";

export interface BooksPeriod { code: string; label: string; startsOn: string; endsOn: string }

const ICON = { balances: CheckCircle2, differs: AlertTriangle, cannot: CircleHelp } as const;
const TEXT: Record<BooksState, string> = { balances: "text-success", differs: "text-clay", cannot: "text-warn" };
const EDGE: Record<BooksState, string> = { balances: "border-line", differs: "border-clay-line", cannot: "border-warn-line" };
const TINT: Record<BooksState, string> = { balances: "bg-success-bg", differs: "bg-clay-bg", cannot: "bg-warn-bg" };

const SURFACE = "min-w-0 overflow-hidden rounded-container border border-solid bg-surface";
const BAR = "flex min-h-11 w-full flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5";
const TEXT_BUTTON = "cursor-pointer border-0 bg-transparent p-0 text-sm font-semibold text-brand hover:underline focus-visible:shadow-focus";

function StateIcon({ state }: { state: BooksState }) {
  const Icon = ICON[state];
  return <Icon size={20} aria-hidden data-state-icon={state} className={cn("shrink-0", TEXT[state])} />;
}

function StateTag({ state }: { state: BooksState }) {
  return <b className={cn("inline-block whitespace-nowrap rounded-full px-2 text-xs font-semibold", TINT[state], TEXT[state])}>{STATE_WORD[state]}</b>;
}

/** The line shown before there is an answer. It keeps the strip's place and height. */
function Plain({ children, ...rest }: { children: ReactNode; role?: "status" | "alert" }) {
  return <section aria-label="Books balance" data-slot="books-balance" className={cn(SURFACE, "border-line")}>
    <div className={BAR} {...rest}>{children}</div>
  </section>;
}

function Figure({ figure }: { figure: BooksFigure }) {
  return <div className="min-w-0">
    <div className="text-xs text-ink-muted">{figure.label}</div>
    {figure.amount === null
      ? <div className="text-sm text-ink-muted">No figure</div>
      : <b className="block text-base font-semibold text-ink tabular-nums">{money(figure.amount)}</b>}
  </div>;
}

const WIDE = "min-[1101px]:grid-cols-[20px_minmax(0,1fr)_minmax(0,12rem)_minmax(0,12rem)_10rem]";

function Row({ check, prefix, period }: { check: BooksCheck; prefix: string; period: BooksPeriod }) {
  // The opening check compares two different things per account, so its sums say nothing: its lines are shown instead.
  // The bank check needs lines only for more than one account. A check that cannot be checked says why, once.
  const lines = check.state !== "cannot" && (check.key === "opening-continuity" || check.lines.length > 1) ? check.lines : [];
  const sums = !(check.key === "opening-continuity" && lines.length);
  return <li data-check={check.key} data-state={check.state} className={cn("grid grid-cols-[20px_minmax(0,1fr)] gap-x-3 gap-y-2 border-0 border-t border-solid border-line px-4 py-3", WIDE)}>
    <StateIcon state={check.state} />
    <div className="min-w-0">
      <b className="mr-2 text-sm font-semibold text-ink">{check.title}</b>
      <StateTag state={check.state} />
      {check.reason && <div className="mt-1 text-xs font-semibold text-warn">{check.reason}</div>}
      {check.difference !== null && <div className="mt-1 text-xs font-semibold text-clay">Difference {money(check.difference)}</div>}
      {check.hint && <div className="mt-1 text-xs text-ink-muted">What may explain it: {check.hint}</div>}
      {check.note && <div className="mt-1 text-xs text-ink-muted">{check.note}</div>}
    </div>
    {[0, 1].map((side) => <div key={side} className={cn("col-start-2 min-[1101px]:col-start-auto", !sums && "max-[1100px]:hidden")}>
      {sums && check.figures[side] && <Figure figure={check.figures[side]} />}
    </div>)}
    <div className="col-start-2 flex flex-wrap items-start gap-x-4 gap-y-1 min-[1101px]:col-start-auto min-[1101px]:flex-col">
      {booksLinks(check.key, prefix, period).map((entry) => <div key={entry.label} className="min-w-0">
        <Link href={entry.href} className="inline-flex items-center gap-1 text-sm font-semibold text-brand hover:underline">
          {entry.label} <ArrowRight size={14} aria-hidden />
        </Link>
        {entry.beside && <div className="text-xs text-ink-muted">{entry.beside}</div>}
      </div>)}
    </div>
    {lines.map((entry, index) => <div key={`${entry.label}-${index}`} data-line
      className="col-start-2 grid gap-x-3 gap-y-1 border-0 border-t border-dashed border-line pt-2 min-[1101px]:col-start-2 min-[1101px]:col-end-5 min-[1101px]:grid-cols-[minmax(0,1fr)_minmax(0,12rem)_minmax(0,12rem)]">
      <div className="min-w-0 text-xs text-ink-muted">
        <StateTag state={entry.state} /> {entry.label}
        {entry.reason && <div className="mt-1 font-semibold text-warn">{entry.reason}</div>}
      </div>
      {entry.figures.map((figure, side) => <Figure key={side} figure={figure} />)}
    </div>)}
  </li>;
}

function Checks({ user, period, signal }: { user: User; period: BooksPeriod; signal: unknown }) {
  const books = useResource(() => getBooksBalance(period.code), `books:${user.tenantId}:${period.code}`);
  const [open, setOpen] = useState(false);
  const seen = useRef(signal);
  const { refresh } = books;
  // The page read its own figures again (Refresh, a sign-off, Home's timer), so the checks are read again too.
  useEffect(() => {
    if (seen.current === signal) return;
    seen.current = signal;
    void refresh();
  }, [signal, refresh]);

  const retry = <button type="button" className={cn(TEXT_BUTTON, "ml-auto")} onClick={() => void refresh()}>Check again</button>;
  if (books.error && !books.data) return <Plain role="alert">
    <b className="text-base font-semibold text-ink">Books balance could not be loaded</b>
    <div className="text-sm text-ink-muted">{books.error}</div>{retry}
  </Plain>;
  if (!books.data) return <Plain role="status">
    <div aria-hidden className="h-3.5 w-48 max-w-full rounded-control bg-surface-inset" />
    <div className="text-sm text-ink-muted">Checking the books…</div>
  </Plain>;
  if (!books.data.length) return <Plain>
    <b className="text-base font-semibold text-ink">No checks came back for {period.label}</b>{retry}
  </Plain>;

  const summary = summariseBooks(books.data, period.label);
  const Chevron = open ? ChevronUp : ChevronDown;
  const prefix = user.role === "LOCAL_ADMIN" ? "company" : "workspace";
  return <section aria-label="Books balance" data-slot="books-balance" data-state={summary.state} className={cn(SURFACE, EDGE[summary.state])}>
    {/* A summary, not a button: the old dark theme paints every hovered button blue, under these grey words. */}
    <details onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className={cn(BAR, "cursor-pointer list-none flex-nowrap items-start hover:bg-surface-inset focus-visible:shadow-focus sm:items-center [&::-webkit-details-marker]:hidden")}>
        <StateIcon state={summary.state} />
        <div className="flex min-w-0 flex-1 flex-col gap-x-3 gap-y-0.5 sm:flex-row sm:flex-wrap sm:items-baseline">
          <b className="text-base font-semibold text-ink">{summary.title}</b>
          <div className="min-w-0 text-sm font-normal text-ink-muted sm:flex-[1_1_16rem]">{summary.detail}</div>
          <div className="inline-flex items-center gap-1 whitespace-nowrap text-sm font-semibold text-brand">
            {open ? "Hide checks" : `Show ${books.data.length} checks`} <Chevron size={14} aria-hidden />
          </div>
        </div>
      </summary>
      {open && <ul className="m-0 list-none p-0">
        {books.data.map((check) => <Row key={check.key} check={check} prefix={prefix} period={period} />)}
      </ul>}
    </details>
  </section>;
}

/**
 * The strip for one company and month. A new month or company starts afresh, so no figure of the last one shows while
 * the next one loads. Without a month there is nothing to check, and it says so.
 */
export function BooksBalance({ user, period, unavailable, closeHref, signal }: {
  user: User; period: BooksPeriod | null; unavailable?: string; closeHref?: string; signal?: unknown;
}) {
  if (!period?.code) return <Plain>
    <b className="text-base font-semibold text-ink">No month to check yet</b>
    {unavailable && <div className="text-sm text-ink-muted">{unavailable}</div>}
    {closeHref && <Link href={closeHref} className="ml-auto inline-flex items-center gap-1 text-sm font-semibold text-brand hover:underline">
      Open month-end close <ArrowRight size={14} aria-hidden />
    </Link>}
  </Plain>;
  return <Checks key={`${user.tenantId}:${period.code}`} user={user} period={period} signal={signal} />;
}
