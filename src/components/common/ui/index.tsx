"use client";
import {
  cloneElement,
  isValidElement,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { Dialog, DialogPortal } from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge as BadgePart } from "@/components/ui/badge";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field as FieldPart, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import {
  ArrowDownToLine,
  Check,
  ChevronLeft,
  ChevronRight,
  Search,
  X,
} from "lucide-react";
import { documentStatusLabel, statusLabel, statusTone, type BadgeTone } from "@/lib/glossary";
import { moneyClass, numericColumn } from "@/lib/figures";
import { useTable, type PaginationState, type RowData } from "@tanstack/react-table";
import { DEFAULT_PAGE_SIZE, clampPage, columnDefs, dataTableFeatures } from "./data-table-model";
/** Badge tone from the shown text. Colours mean the same everywhere (styles/finance.css): green = matched/paid/posted,
 *  red = clay (exceptions, overdue, failures), amber = waiting, ai = AI-suggested, neutral = the rest. */
export function badgeTone(text: string): BadgeTone {
  const value = text.toUpperCase();
  if (/ACTIVE|PASS|COMPLETED|APPROVED|VALIDATED|RESOLVED|HIGH CONFIDENCE|MATCHED|POSTED|PAID|BALANCED/.test(value) && !/UNMATCHED|UNPOSTED|UNPAID|UNBALANCED/.test(value)) return "green";
  if (/FAIL|REJECT|SUSPEND|DISABLED|EXCEPTION|OVERDUE|HIGH$/.test(value)) return "red";
  if (/PROPOSED|SUGGESTED/.test(value)) return "ai";
  if (/PENDING|INVITED|LOW|WARNING|REVIEW|CORRECTED/.test(value)) return "amber";
  return "neutral";
}
// Badge, StatusBadge, Panel and Field render through the shadcn parts with `unstyled` and their old class names:
// about 160 old rules (some marked important) draw them, and the look must not change in UI-04 (docs/specs/UI-04.md).
export function Badge({ children }: { children: ReactNode }) {
  const value = String(children);
  const tone = badgeTone(value);
  return (
    <BadgePart unstyled variant={tone} className={`badge ${tone}`}>
      <span className="badge-dot" />
      {value.replaceAll("_", " ")}
    </BadgePart>
  );
}
/** A document, exception, job or bank-line status in accountant words; the colour follows the raw status. */
export function StatusBadge({ status, ready, role }: { status: string | null | undefined; ready?: boolean | null; role?: string | null }) {
  const label = documentStatusLabel(status, ready, role);
  const passed = label !== statusLabel(status);
  const tone = passed ? "green" : statusTone(status);
  return (
    <BadgePart unstyled variant={tone} className={`badge ${tone}`}
      title={status ? `Status code: ${status}${passed ? ". Every check passed and nothing is open." : ""}` : undefined}>
      <span className="badge-dot" />
      {label}
    </BadgePart>
  );
}
export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="page-heading">
      <div>
        {eyebrow && <div className="eyebrow">{eyebrow}</div>}
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      <div className="actions">{actions}</div>
    </div>
  );
}
export function Panel({
  title,
  subtitle,
  action,
  children,
  className = "",
}: {
  title?: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Card unstyled render={<section />} className={`panel ${className}`}>
      {title && (
        <CardHeader unstyled className="panel-heading">
          <div>
            <CardTitle unstyled render={<h2 />}>{title}</CardTitle>
            {subtitle && <CardDescription unstyled render={<p />}>{subtitle}</CardDescription>}
          </div>
          {action}
        </CardHeader>
      )}
      {children}
    </Card>
  );
}
export function StatCard({
  label,
  value,
  detail,
  icon,
  tone,
  variant,
}: {
  label: string;
  value: ReactNode;
  detail?: string;
  icon?: ReactNode;
  tone?: "invoice" | "bill" | "receipt" | "note" | "processing" | "review" | "exception" | "failed";
  variant?: "solid";
}) {
  return (
    <div className={`stat-card${tone ? ` stat-card-${tone}` : ""}${variant ? ` stat-card-${variant}` : ""}`}>
      <div className="stat-top">
        <span>{label}</span>
        {icon && <span className="stat-icon">{icon}</span>}
      </div>
      <div className="stat-value num">{value}</div>
      <div className="stat-foot">
        <span>{detail ?? "in this workspace"}</span>
      </div>
    </div>
  );
}
export function EmptyState({
  message = "No results match your filters.",
  action,
}: {
  message?: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty">
      <Search size={28} />
      <h3>Nothing here yet</h3>
      <p>{message}</p>
      {action}
    </div>
  );
}
const skeletonRevealStyles = `
.t-skel{position:relative}.t-skel-skeleton,.t-skel-content{position:absolute;inset:0}.t-skel-skeleton{z-index:1;opacity:1;filter:blur(0);transition:opacity 400ms ease-in-out,filter 400ms ease-in-out}.t-skel-content{z-index:2;opacity:0;filter:blur(2px);transition:opacity 400ms ease-in-out,filter 400ms ease-in-out}.t-skel.is-revealed .t-skel-skeleton{opacity:0;filter:blur(2px)}.t-skel.is-revealed .t-skel-content{opacity:1;filter:blur(0)}.t-skel.is-resetting>*{transition:none!important}.t-skel-skeleton.is-pulsing>*{animation:t-skel-pulse 1000ms ease-in-out 1}@keyframes t-skel-pulse{0%,100%{opacity:1}50%{opacity:.5}}@media(prefers-reduced-motion:reduce){.t-skel-skeleton,.t-skel-content{transition:none!important}.t-skel-skeleton.is-pulsing>*{animation:none!important}}`;

export function SkeletonReveal({ skeleton, children, loading = true, replayKey }: { skeleton: ReactNode; children: ReactNode; loading?: boolean; replayKey?: string | number }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [revealed, setRevealed] = useState(!loading);
  useEffect(() => {
    if (!document.getElementById("accordai-skeleton-reveal")) {
      const style = document.createElement("style"); style.id = "accordai-skeleton-reveal"; style.textContent = skeletonRevealStyles; document.head.appendChild(style);
    }
  }, []);
  useEffect(() => {
    if (!loading) { setRevealed(true); return; }
    setRevealed(false);
    const timer = window.setTimeout(() => setRevealed(true), 1000);
    return () => window.clearTimeout(timer);
  }, [loading, replayKey]);
  return <div ref={wrapRef} className={`t-skel${revealed ? " is-revealed" : ""}`} style={{ minHeight: "inherit" }}><div className="t-skel-skeleton is-pulsing" aria-hidden="true">{skeleton}</div><div className="t-skel-content">{children}</div></div>;
}

export function SpinningCounter({ value, prefix = "RM " }: { value: number; prefix?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    const root = ref.current;
    const formatted = Math.max(0, value).toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    root.textContent = "";
    const strips: Array<{ strip: HTMLSpanElement; digit: number }> = [];
    [...formatted].forEach((character) => {
      if (!/\d/.test(character)) { const separator = document.createElement("span"); separator.className = "t-reel-sep"; separator.textContent = character; root.appendChild(separator); return; }
      const column = document.createElement("span"); column.className = "t-reel-col";
      const strip = document.createElement("span"); strip.className = "t-reel-strip";
      for (let index = 0; index < 41; index += 1) { const cell = document.createElement("span"); cell.className = "t-reel-digit"; cell.textContent = String(index % 10); strip.appendChild(cell); }
      column.appendChild(strip); root.appendChild(column); strips.push({ strip, digit: Number(character) });
    });
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    strips.forEach(({ strip, digit }, index) => { strip.style.transition = reduce ? "none" : `transform 1400ms cubic-bezier(0.16,1,0.3,1) ${index * 90}ms`; strip.style.transform = `translateY(-${(reduce ? digit : 30 + digit) * 30}px)`; });
  }, [value]);
  return <span className="amount-counter" aria-label={`${prefix}${value.toFixed(2)}`}><span className="amount-counter-prefix">{prefix}</span><span ref={ref} className="t-reel" /></span>;
}

export function LoadingState({ variant = "default" }: { variant?: "default" | "dashboard" | "table" | "form" | "chart" | "review" }) {
  void variant;
  const variantContent = <div className="loading-table-skeleton" aria-hidden="true">{[1, 2, 3, 4, 5, 6].map((row) => <div className="loading-skeleton-table-row" key={row}><i /><i /><i /><i /></div>)}</div>;
  return (
    <div className="loading-state" role="status" aria-live="polite" aria-busy="true">
      {variantContent}
      {variant !== "dashboard" && <><strong>Accord AI is preparing your workspace</strong><span>Loading your accounting workflow…</span></>}
    </div>
  );
}
export function ProcessingStages({ current = "queue" }: { current?: "queue" | "extract" | "validate" | "complete" }) {
  const stages = [
    ["queue", "Queued", "Waiting for the processing worker"],
    ["extract", "AI extraction", "Reading fields with the document model"],
    ["validate", "Validation", "Checking totals and required fields"],
    ["complete", "Ready", "Your document is ready to review"],
  ] as const;
  const active = stages.findIndex(([key]) => key === current);
  return <div className="processing-stages" role="status" aria-live="polite" aria-busy={current !== "complete"}>
    {stages.map(([key, title, detail], index) => <div className={`processing-stage${index <= active ? " is-active" : ""}${index === active ? " is-current" : ""}`} key={key}>
      <span className="processing-stage-dot">{index < active ? "✓" : index + 1}</span>
      <span><strong>{title}</strong><small>{index === active ? detail : ""}</small></span>
    </div>)}
  </div>;
}
export function ErrorState({
  message,
  retry,
  dismissible = false,
  onClose,
}: {
  message: string;
  retry?: () => void;
  dismissible?: boolean;
  onClose?: () => void;
}) {
  if (dismissible) return <div className="error-popup-backdrop" role="presentation">
    <div role="alertdialog" aria-modal="true" aria-labelledby="error-popup-title" className="error-box error-popup">
      <button type="button" className="error-popup-close" aria-label="Close error" onClick={onClose}>×</button>
      <strong id="error-popup-title">That request could not be completed.</strong>
      <p>{message}</p>
      {retry && <button className="btn" onClick={retry}>Try again</button>}
    </div>
  </div>;
  return (
    <div role="alert" className="error-box">
      <strong>That request could not be completed.</strong>
      <p>{message}</p>
      {retry && (
        <button className="btn" onClick={retry}>
          Try again
        </button>
      )}
    </div>
  );
}
export function SearchInput({
  value,
  onChange,
  placeholder = "Search…",
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}) {
  return (
    <div className="search">
      <Search size={17} />
      <input
        aria-label={placeholder}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}
export function Filter({
  label,
  value,
  onChange,
  options,
  format = (option) => option.replaceAll("_", " "),
  disabled = false,
  title,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: string[];
  /** Display text for each option; the option value itself is unchanged. */
  format?: (option: string) => string;
  /** Shown but fixed, e.g. while the page was opened for one category; `title` says why. */
  disabled?: boolean;
  title?: string;
}) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      disabled={disabled}
      title={title}
    >
      <option value="">All {label.toLowerCase()}</option>
      {options.map((o) => (
        <option key={o} value={o}>
          {format(o)}
        </option>
      ))}
    </select>
  );
}
export interface Column<T> {
  label: string;
  render: (row: T) => ReactNode;
  /** "right" for figures. Left out, a column whose label names an amount, count or percentage is right-aligned. */
  align?: "left" | "right";
}
/** The class for a DataTable header or cell: action cells stick right, number columns align right. */
export function columnClass<T>(column: Column<T>): string | undefined {
  if (/^Actions?$/.test(column.label)) return "table-action-cell";
  const right = column.align ? column.align === "right" : numericColumn(column.label);
  return right ? "num" : undefined;
}
export function DataTable<T>({
  columns,
  rows,
  rowKey,
  emptyMessage,
}: {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  emptyMessage?: string;
}) {
  // UI-05: TanStack Table owns the row model and the page; the markup below is the same as before.
  const pageSize = DEFAULT_PAGE_SIZE;
  const [page, setPage] = useState(0);
  const pages = Math.max(1, Math.ceil(rows.length / pageSize));
  // A filter that leaves fewer pages keeps the reader on the last one, as before; the page is not reset to the first.
  const current = clampPage(page, rows.length, pageSize);
  const latest = useRef({ columns });
  latest.current = { columns };
  const labelKey = JSON.stringify(columns.map((c) => c.label));
  // Rebuilt only when the labels change; the cells read the latest render functions through `latest`.
  const defs = useMemo(() => columnDefs(JSON.parse(labelKey) as string[], latest.current), [labelKey]);
  const pagination: PaginationState = { pageIndex: current, pageSize };
  const table = useTable({
    features: dataTableFeatures,
    columns: defs,
    // The caller's rows are any type; TanStack's own type for them is RowData. Only rowKey and render read them.
    data: rows as unknown as RowData[],
    getRowId: (row) => rowKey(row as T),
    state: { pagination },
    onPaginationChange: (updater) => setPage((typeof updater === "function" ? updater(pagination) : updater).pageIndex),
    autoResetPageIndex: false,
  });
  const pageRows = table.getRowModel().rows;
  return (
    <>
      <div
        className="table-scroll"
        role="region"
        aria-label="Data table"
        tabIndex={0}
      >
        <table>
          <thead>
            <tr>
              {columns.map((c) => (
                <th
                  scope="col"
                  className={columnClass(c)}
                  key={c.label}
                >
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {pageRows.map((row) => (
              <tr key={row.id}>
                {row.getAllCells().map((cell, index) => (
                  <td
                    className={columns[index] && columnClass(columns[index])}
                    key={columns[index]?.label ?? cell.id}
                  >
                    <table.FlexRender cell={cell} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <EmptyState message={emptyMessage} />}
      </div>
      <div className="pagination">
        <span>
          {rows.length
            ? `${current * pageSize + 1}–${Math.min(current * pageSize + pageSize, rows.length)}`
            : "0"}{" "}
          of {rows.length} results
        </span>
        <div>
          <button
            aria-label="Previous page"
            disabled={!table.getCanPreviousPage()}
            onClick={() => table.previousPage()}
          >
            <ChevronLeft size={16} />
          </button>
          <span>
            Page {current + 1} of {pages}
          </span>
          <button
            aria-label="Next page"
            disabled={!table.getCanNextPage()}
            onClick={() => table.nextPage()}
          >
            <ChevronRight size={16} />
          </button>
        </div>
      </div>
    </>
  );
}
const subscribeToNothing = () => () => {};
/** True in the browser; false on the server and while the page hydrates. */
function useInBrowser() {
  return useSyncExternalStore(subscribeToNothing, () => true, () => false);
}
/** The dialog opens on the motion tokens: a fade and a rise of 8 px in --duration-slow, its backdrop fading in with it. */
const modalMotion =
  "transition-[opacity,translate] duration-(--duration-slow) ease-out data-starting-style:translate-y-2 data-starting-style:opacity-0 backdrop:transition-opacity backdrop:duration-(--duration-slow) backdrop:ease-out data-starting-style:backdrop:opacity-0 motion-reduce:transition-none motion-reduce:backdrop:transition-none";
/**
 * A dialog, on Base UI's Dialog (UI-04): Base UI names the dialog by its title, moves the focus in and back out, and
 * sets the attributes the opening motion runs on.
 *
 * It is still a <dialog> element shown with showModal(), rendered where the page renders it. So it opens in the
 * browser's top layer, above every stacking context and out of reach of an ancestor's transform, and the old rules
 * keep styling it (about 118 of them select `dialog`, the dark ones through `.app-shell.theme-dark dialog`).
 *
 * The page decides when it closes, as before: Escape, the backdrop and the close button call `onClose`, and the dialog
 * goes when the page stops rendering it. That is why it has no closing motion.
 */
export function Modal({
  title,
  children,
  onClose,
  closeDisabled = false,
}: {
  title: string;
  children: ReactNode;
  onClose: (event: React.SyntheticEvent) => void;
  closeDisabled?: boolean;
}) {
  const inBrowser = useInBrowser();
  // The dialog is portalled into this element, where the page renders it. Base UI reads the container before a ref
  // would be attached, so the element is passed itself, once it exists.
  const [host, setHost] = useState<HTMLSpanElement | null>(null);
  const dialog = useRef<HTMLDialogElement | null>(null);
  const attach = useCallback((node: HTMLElement | null) => {
    dialog.current = node instanceof HTMLDialogElement ? node : null;
    if (dialog.current && !dialog.current.open) dialog.current.showModal();
  }, []);
  useEffect(() => () => dialog.current?.close(), []);
  // On the server (and in tests that render to a string) the dialog is the plain markup it always was.
  if (!inBrowser) {
    return (
      <dialog aria-label={title}>
        <div className="modal-heading">
          <h2>{title}</h2>
          <button type="button" className="icon-btn" aria-label="Close dialog" disabled={closeDisabled} onClick={onClose}>
            <X size={20} />
          </button>
        </div>
        {children}
      </dialog>
    );
  }
  return (
    <span ref={setHost} style={{ display: "contents" }}>
      {/* modal={false}: showModal() already makes the page inert and keeps the focus in the dialog. Base UI's own
          modal mode would also set aria-hidden on the whole page, which the native dialog does not do. */}
      {/* Escape stays with the browser: Base UI's own Escape handler would prevent the keypress, so the dialog's
          `cancel` event (below), which closes it unless the page says not to, would never fire. */}
      {host && <Dialog open modal={false} onOpenChange={(_open, details) => {
        if (details.reason !== "escape-key") return;
        details.cancel();
        details.allowPropagation();
      }}>
        <DialogPortal container={host}>
          <DialogPrimitive.Popup
            ref={attach}
            // The browser places the focus as it always did: on an autoFocus field, else the first one it can take.
            initialFocus={false}
            render={
              <dialog
                onCancel={(e) => {
                  // Escape: the page decides. The dialog never closes by itself while the page still renders it.
                  e.preventDefault();
                  if (!closeDisabled) onClose(e);
                }}
                onClose={() => {
                  // The browser closes a dialog itself on a second Escape it may not refuse; show it again while it is here.
                  const node = dialog.current;
                  if (node?.isConnected && !node.open) node.showModal();
                }}
              />
            }
            className={modalMotion}
            onClick={(e: React.MouseEvent) => {
              if (!closeDisabled && e.target === dialog.current) onClose(e);
            }}
          >
            <div className="modal-heading">
              <DialogPrimitive.Title>{title}</DialogPrimitive.Title>
              <DialogPrimitive.Close
                render={<button type="button" className="icon-btn" aria-label="Close dialog" />}
                disabled={closeDisabled}
                onClick={onClose}
              >
                <X size={20} />
              </DialogPrimitive.Close>
            </div>
            {children}
          </DialogPrimitive.Popup>
        </DialogPortal>
      </Dialog>}
    </span>
  );
}
export type ConfirmOptions = {
  /** The question, which also names the box for screen readers. */
  title: string;
  description?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  /** "danger" for an action that removes or cannot be undone. */
  tone?: "default" | "danger";
};

/**
 * The confirm box that replaces the browser's confirm(): an alert dialog that asks one question. The focus starts on
 * Cancel; Escape and Cancel answer no. Most callers use `useConfirm`.
 */
export function ConfirmDialog({
  open,
  options,
  onAnswer,
  onClosed,
}: {
  open: boolean;
  options: ConfirmOptions;
  onAnswer: (confirmed: boolean) => void;
  onClosed?: () => void;
}) {
  const { title, description, confirmLabel = "Confirm", cancelLabel = "Cancel", tone = "default" } = options;
  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => { if (!next) onAnswer(false); }}
      onOpenChangeComplete={(next) => { if (!next) onClosed?.(); }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          {description && <AlertDialogDescription>{description}</AlertDialogDescription>}
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{cancelLabel}</AlertDialogCancel>
          <AlertDialogAction variant={tone === "danger" ? "destructive" : "default"} onClick={() => onAnswer(true)}>
            {confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/**
 * `const { confirm, confirmBox } = useConfirm();` then `if (await confirm({ title: "Remove this?" })) ...`, and render
 * `{confirmBox}` once in the component. The promise answers true only on the confirm button.
 */
export function useConfirm() {
  const [request, setRequest] = useState<{ options: ConfirmOptions; open: boolean } | null>(null);
  const answer = useRef<((confirmed: boolean) => void) | null>(null);
  // A component that goes away with the box open answers no, so no caller waits for ever.
  useEffect(() => () => answer.current?.(false), []);
  const confirm = useCallback(
    (options: ConfirmOptions) =>
      new Promise<boolean>((resolve) => {
        answer.current?.(false);
        answer.current = resolve;
        setRequest({ options, open: true });
      }),
    [],
  );
  const onAnswer = useCallback((confirmed: boolean) => {
    const resolve = answer.current;
    answer.current = null;
    resolve?.(confirmed);
    setRequest((current) => (current ? { ...current, open: false } : current));
  }, []);
  const confirmBox = request ? (
    <ConfirmDialog
      open={request.open}
      options={request.options}
      onAnswer={onAnswer}
      onClosed={() => setRequest((current) => (current && !current.open ? null : current))}
    />
  ) : null;
  return { confirm, confirmBox };
}

/**
 * A labelled form control. The label names the control and the hint describes it. `error`, when given, is read out
 * at once (role="alert"), described with the control, and marks it invalid; no screen passes one yet.
 */
export function Field({
  label,
  children,
  hint,
  error,
}: {
  label: string;
  children: ReactNode;
  hint?: string;
  error?: string;
}) {
  const fieldId = useId();
  const required = label.trimEnd().endsWith("*");
  const labelText = required ? label.trimEnd().slice(0, -1).trimEnd() : label;
  const describedBy = [hint && `${fieldId}-hint`, error && `${fieldId}-error`].filter(Boolean).join(" ") || undefined;
  return (
    // role={undefined}: the old markup had no group role, and a group with no name adds nothing for a screen reader.
    <FieldPart unstyled role={undefined} className="field" data-invalid={error ? true : undefined}>
      <FieldLabel unstyled htmlFor={fieldId}>
        {labelText}
        {required && (
          <span className="field-required" aria-hidden="true">
            {" "}
            *
          </span>
        )}
      </FieldLabel>
      {isValidElement<{ id?: string; "aria-describedby"?: string; "aria-invalid"?: boolean }>(children)
        ? cloneElement(children, {
            id: fieldId,
            "aria-describedby": describedBy,
            ...(error ? { "aria-invalid": true } : {}),
          })
        : children}
      {hint && <FieldDescription unstyled render={<small />} id={`${fieldId}-hint`}>{hint}</FieldDescription>}
      {error && <FieldError id={`${fieldId}-error`}>{error}</FieldError>}
    </FieldPart>
  );
}
export function AccountUsage({ used, limit }: { used: number; limit: number }) {
  return (
    <div className="account-usage">
      <div>
        <strong>
          {used} / {limit}
        </strong>
        <span> accounts used / reserved</span>
      </div>
      <div className="progress-track">
        <div style={{ width: `${Math.min(100, (used / limit) * 100)}%` }} />
      </div>
      <small>
        {Math.max(0, limit - used)} available · Pending invitations reserve a
        seat
      </small>
    </div>
  );
}
export function Toast({ message }: { message: string }) {
  return message ? (
    <div className="toast" role="status">
      <Check size={18} />
      {message}
    </div>
  ) : null;
}
export const ExportIcon = () => <ArrowDownToLine size={16} />;
export const formatDate = (date?: string | null) => {
  if (!date || date === "—" || date === "â€”") return "—";
  const parsed = new Date(date);
  if (Number.isNaN(parsed.getTime())) return "—";
  // A date-only value ("2026-09-01") is a calendar day: format it in UTC so it never shifts a day west of UTC.
  const calendarDay = /^\d{4}-\d{2}-\d{2}$/.test(date);
  return new Intl.DateTimeFormat("en-MY", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    ...(calendarDay ? { timeZone: "UTC" } : {}),
  }).format(parsed);
};
export const money = (value: string | number) =>
  new Intl.NumberFormat("en-MY", { style: "currency", currency: "MYR" }).format(
    Number(value),
  );
/** A money figure: tabular digits, right-aligned in its cell, never wrapped. `signed` colours a negative clay and a
 *  positive change green; leave it off for plain balances. */
export function Money({ value, signed = false, className = "" }: { value: string | number | null | undefined; signed?: boolean; className?: string }) {
  if (value === null || value === undefined || value === "" || Number.isNaN(Number(value))) return <span className={moneyClass(NaN, { className })}>—</span>;
  return <span className={moneyClass(Number(value), { signed, className })}>{money(value)}</span>;
}
