"use client";
import { isoDate } from "@/lib/format";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import {
  AlertTriangle, ArrowDownToLine, Check, Copy, FileText, MessageCircle, Send, X,
} from "lucide-react";
import { EmptyState, ErrorState, PageHeader, Panel } from "@/components/common/ui";
import { useResource } from "@/features/common/hooks/use-resource";
import { copyToClipboard } from "@/features/common/inbox/ai-inbox-page";
import {
  addNote, downloadStatements, getCollections, getCustomerCollections, getReminder, openStatementPdf,
} from "./collections-api";
import {
  BUCKET_LABEL, PROMISE_LABEL, STAGE_LABEL, ageingSegments, ago, day, describeNote, draftClipboard, isMonth, monthOf,
  noteBody, openInvoiceHref, plural, reminderBody, rm, wordingText,
  type Channel, type CustomerDetail, type CustomerRow, type Language, type NoteForm, type Overview, type Stage,
  type StatementsFormat,
} from "./collections-logic";
import "./collections.css";

const todayIso = () => isoDate();

function StagePill({ stage }: { stage: Stage | null }) {
  if (!stage) return <span className="col-stage is-none">Not overdue</span>;
  return <span className={`col-stage is-${stage}`}>{STAGE_LABEL[stage]}<span className="col-sr"> reminder stage</span></span>;
}

function AgeingBar({ row }: { row: Pick<CustomerRow, "buckets"> }) {
  const segments = ageingSegments(row.buckets);
  const label = segments.map((s) => `${BUCKET_LABEL[s.bucket]} ${rm(s.amount)}`).join(", ");
  return <span className="col-bar" role="img" aria-label={label ? `Overdue by age: ${label}` : "Nothing overdue"}>
    {segments.map((s) => <span key={s.bucket} className={`col-seg b-${s.bucket.replace("+", "p")}`} style={{ width: `${s.percent}%` }}
      title={`${BUCKET_LABEL[s.bucket]}: ${rm(s.amount)}`} />)}
  </span>;
}

function Tile({ label, value, detail, tone }: { label: string; value: string; detail: string; tone?: "bad" | "good" }) {
  return <div className={`col-tile${tone ? ` is-${tone}` : ""}`}>
    <span className="col-tile-label">{label}</span>
    <strong>{value}</strong>
    <small>{detail}</small>
  </div>;
}

function Tiles({ data }: { data: Overview }) {
  const s = data.summary;
  return <div className="col-tiles">
    <Tile label="Total overdue" value={rm(s.totalOverdue)}
      detail={`After unapplied credits · as of ${day(data.asOf)}`} />
    <Tile label="Customers overdue" value={String(s.customersOverdue)}
      detail={`${s.byStage.friendly} friendly · ${s.byStage.firm} firm · ${s.byStage.final} final`} />
    <Tile label="Promised this week" value={rm(s.promisedThisWeek)}
      detail={s.promisesThisWeek ? plural(s.promisesThisWeek, "promise") : "No promises due"} tone={s.promisesThisWeek ? "good" : undefined} />
    <Tile label="Broken promises" value={String(s.brokenPromises)}
      detail={s.brokenPromises ? "Date passed without the money" : "None"} tone={s.brokenPromises ? "bad" : undefined} />
  </div>;
}

function Flags({ row }: { row: CustomerRow }) {
  return <>
    {row.promise && <span className={`col-flag is-${row.promise.status}`}>{PROMISE_LABEL[row.promise.status]} {rm(row.promise.amount)} · {day(row.promise.promisedDate)}</span>}
    {row.dispute && <span className="col-flag is-dispute">Disputed</span>}
  </>;
}

function RankedList({ data, onOpen }: { data: Overview; onOpen: (id: string) => void }) {
  if (data.customers.length === 0) return <EmptyState message={`No customer has an overdue balance on ${day(data.asOf)}.`} />;
  return <>
    {/* The rows' own names carry every figure, so this header is for the eye only. */}
    <div className="col-head" aria-hidden="true"><span>#</span><span>Customer</span><span>Stage</span><span>Age of debt</span>
      <span className="col-num">Overdue</span><span className="col-when">Last paid</span><span className="col-when">Last reminder</span></div>
    <ol className="col-list" aria-label="Overdue customers, most urgent first">
    {data.customers.map((row, index) => <li key={row.customerId}>
      <button type="button" className="col-row" onClick={() => onOpen(row.customerId)}
        aria-label={`${index + 1}. ${row.name}: ${rm(row.netOverdue)} overdue, oldest ${plural(row.daysOverdue, "day")} late. Open details`}>
        <span className="col-rank" aria-hidden="true">{index + 1}</span>
        <span className="col-who">
          <strong>{row.name}</strong>
          <small>{row.oldest ? `Oldest ${row.oldest.number} · ${plural(row.daysOverdue, "day")} late` : ""}</small>
          <span className="col-flags"><Flags row={row} /></span>
        </span>
        <span className="col-stage-cell"><StagePill stage={row.stage} /></span>
        <span className="col-age"><AgeingBar row={row} /></span>
        <span className="col-num"><strong>{rm(row.netOverdue)}</strong>
          {Number(row.unappliedCredits) > 0 && <small>{rm(row.unappliedCredits)} credit netted</small>}</span>
        <span className="col-when"><small>Last paid</small><span>{row.lastPayment ? day(row.lastPayment.date) : "No payment"}</span></span>
        <span className="col-when"><small>Last reminder</small><span>{ago(row.daysSinceReminder)}</span></span>
      </button>
    </li>)}
    </ol>
  </>;
}

function StatementsControl({ asOf }: { asOf: string }) {
  const [period, setPeriod] = useState("");
  const [format, setFormat] = useState<StatementsFormat>("zip");
  const [state, setState] = useState<{ busy: boolean; error: string }>({ busy: false, error: "" });
  const month = period || monthOf(asOf || todayIso());
  const run = async () => {
    if (!isMonth(month)) { setState({ busy: false, error: "Choose a month." }); return; }
    setState({ busy: true, error: "" });
    try {
      await downloadStatements(month, format);
      setState({ busy: false, error: "" });
    } catch (error) {
      setState({ busy: false, error: error instanceof Error ? error.message : "The statements could not be downloaded." });
    }
  };
  return <div className="col-statements">
    <div className="col-statements-row" role="group" aria-label="Download all statements">
      <input type="month" aria-label="Statement month" value={month} onChange={(e) => setPeriod(e.target.value)} />
      <select aria-label="File type" value={format} onChange={(e) => setFormat(e.target.value as StatementsFormat)}>
        <option value="zip">PDFs (ZIP)</option>
        <option value="xlsx">Excel</option>
      </select>
      <button type="button" className="btn primary" onClick={() => void run()} disabled={state.busy}>
        <ArrowDownToLine size={16} aria-hidden="true" /> {state.busy ? "Preparing…" : "Download all statements"}
      </button>
    </div>
    {state.error && <p className="col-error" role="alert">{state.error}</p>}
  </div>;
}

// ---------------------------------------------------------------- the detail drawer

function InvoiceTable({ detail, base }: { detail: CustomerDetail; base: string }) {
  if (detail.invoices.length === 0) return <p className="col-muted">No open invoices.</p>;
  return <div className="col-table-wrap"><table className="col-table">
    <caption className="col-sr">Open invoices of {detail.name}</caption>
    <thead><tr><th scope="col">Invoice</th><th scope="col">Due</th><th scope="col" className="num">Total</th>
      <th scope="col" className="num">Paid or credited</th><th scope="col" className="num">Outstanding</th><th scope="col" className="num">Late</th></tr></thead>
    <tbody>{detail.invoices.map((invoice) => <tr key={`${invoice.source}-${invoice.id ?? invoice.number}`} className={invoice.overdue ? "is-overdue" : ""}>
      <th scope="row">{(() => { const href = openInvoiceHref(base, invoice);
        return href ? <Link href={href}>{invoice.number}</Link> : invoice.number; })()}<small>{day(invoice.date)}</small></th>
      <td>{day(invoice.dueDate ?? invoice.date)}</td>
      <td className="num">{rm(invoice.total)}</td>
      <td className="num">{Number(invoice.paid) > 0 ? rm(invoice.paid) : "—"}</td>
      <td className="num"><strong>{rm(invoice.outstanding)}</strong></td>
      <td className="num">{invoice.overdue ? plural(invoice.daysOverdue, "day") : "Not due"}</td>
    </tr>)}</tbody>
  </table></div>;
}

function CopyDraft({ text, label }: { text: string; label: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  return <>
    <button type="button" className="btn primary small" onClick={() => void copyToClipboard(text).then((ok) => setState(ok ? "copied" : "failed"))}>
      {state === "copied" ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />} {state === "copied" ? "Copied" : label}
    </button>
    <span className="col-sr" role="status">{state === "copied" ? "Copied to the clipboard." : state === "failed" ? "Could not copy. Select the text and copy it yourself." : ""}</span>
  </>;
}

function ReminderSection({ detail, asOf, onLogged }: { detail: CustomerDetail; asOf?: string; onLogged: () => void }) {
  const [channel, setChannel] = useState<Channel>("email");
  const [language, setLanguage] = useState<Language>("en");
  const stage = detail.stage;
  // Nothing to draft when nothing is overdue: no request is made (the server would answer 409).
  const draft = useResource(() => (stage ? getReminder(detail.customerId, channel, language, asOf) : Promise.resolve(undefined)),
    `reminder:${detail.customerId}:${channel}:${language}:${asOf ?? ""}:${stage ?? "none"}`);
  const [log, setLog] = useState<{ busy: boolean; done: Channel | null; error: string }>({ busy: false, done: null, error: "" });
  if (!stage) return <p className="col-muted">Nothing is overdue, so there is no reminder to draft.</p>;
  const logSent = async () => {
    setLog({ busy: true, done: null, error: "" });
    try {
      await addNote(detail.customerId, reminderBody(channel, stage));
      setLog({ busy: false, done: channel, error: "" });
      onLogged();
    } catch (error) {
      setLog({ busy: false, done: null, error: error instanceof Error ? error.message : "Could not record it." });
    }
  };
  const d = draft.data;
  const logged = log.done === channel;
  return <div className="col-reminder">
    <div className="col-reminder-controls">
      <div className="col-toggle" role="group" aria-label="Channel">
        {(["email", "whatsapp"] as const).map((value) => <button key={value} type="button" aria-pressed={channel === value}
          onClick={() => setChannel(value)}>{value === "email" ? "Email" : "WhatsApp"}</button>)}
      </div>
      <div className="col-toggle" role="group" aria-label="Language">
        {(["en", "ms"] as const).map((value) => <button key={value} type="button" aria-pressed={language === value}
          onClick={() => setLanguage(value)}>{value === "en" ? "English" : "Bahasa Melayu"}</button>)}
      </div>
    </div>
    {d ? <>
      {d.warnings.map((warning) => <p key={warning} className="col-warning" role="note"><AlertTriangle size={14} aria-hidden="true" /> {warning}</p>)}
      <div className="col-draft" lang={d.language}>
        <dl className="col-draft-head">
          <div><dt>Stage</dt><dd><StagePill stage={d.stage} /> {d.stageLabel}</dd></div>
          <div><dt>To</dt><dd>{d.to ?? "No address on the contact"}</dd></div>
          {d.subject && <div><dt>Subject</dt><dd>{d.subject}</dd></div>}
        </dl>
        <pre className="col-draft-body">{d.body}</pre>
      </div>
      <p className="col-wording">{wordingText(d)}</p>
      <div className="col-draft-actions">
        <CopyDraft text={draftClipboard(d)} label={channel === "email" ? "Copy email" : "Copy WhatsApp"} />
        {d.statement && <button type="button" className="btn small"
          onClick={() => void openStatementPdf(d.statement!.pdfPath, `statement-${detail.code ?? "customer"}.pdf`)}>
          <FileText size={14} aria-hidden="true" /> Statement PDF</button>}
        <button type="button" className="btn small" disabled={log.busy || logged} onClick={() => void logSent()}>
          {logged ? <Check size={14} aria-hidden="true" /> : <Send size={14} aria-hidden="true" />} {logged ? "Logged" : `I sent it by ${channel === "email" ? "email" : "WhatsApp"}`}
        </button>
      </div>
      <p className="col-notice"><strong>Nothing is sent from here.</strong> Copy the text into your own email or WhatsApp, then log that you sent it.</p>
      {log.error && <p className="col-error" role="alert">{log.error}</p>}
    </> : draft.loading ? <p className="col-muted" role="status">Drafting…</p>
      : <ErrorState message={draft.error || "The draft could not be loaded."} retry={draft.refresh} />}
  </div>;
}

const EMPTY_FORM: NoteForm = { type: "promise", amount: "", promisedDate: "", text: "" };
const NOTE_KINDS = [["promise", "Promise to pay"], ["dispute", "Dispute"], ["note", "Note"], ["resolved", "Resolved"]] as const;

function NoteFormView({ customerId, onSaved }: { customerId: string; onSaved: () => void }) {
  const [form, setForm] = useState<NoteForm>(EMPTY_FORM);
  const [state, setState] = useState<{ busy: boolean; error: string; saved: string }>({ busy: false, error: "", saved: "" });
  const id = useId();
  const submit = async () => {
    const { body, error } = noteBody(form, todayIso());
    if (!body) { setState({ busy: false, error: error ?? "", saved: "" }); return; }
    setState({ busy: true, error: "", saved: "" });
    try {
      await addNote(customerId, body);
      setForm({ ...EMPTY_FORM, type: form.type });
      setState({ busy: false, error: "", saved: "Saved to the log." });
      onSaved();
    } catch (failure) {
      setState({ busy: false, error: failure instanceof Error ? failure.message : "Could not save.", saved: "" });
    }
  };
  return <form className="col-note-form" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
    <div className="col-toggle" role="group" aria-label="What happened">
      {NOTE_KINDS.map(([value, label]) =>
        <button key={value} type="button" aria-pressed={form.type === value} onClick={() => setForm({ ...form, type: value })}>{label}</button>)}
    </div>
    {form.type === "promise" && <div className="col-note-row">
      <label htmlFor={`${id}-amount`}>Amount (RM)<input id={`${id}-amount`} inputMode="decimal" placeholder="1500.00" value={form.amount}
        onChange={(e) => setForm({ ...form, amount: e.target.value })} /></label>
      <label htmlFor={`${id}-date`}>Pay by<input id={`${id}-date`} type="date" min={todayIso()} value={form.promisedDate}
        onChange={(e) => setForm({ ...form, promisedDate: e.target.value })} /></label>
    </div>}
    <label htmlFor={`${id}-text`}>{form.type === "dispute" ? "What is disputed" : form.type === "note" ? "Note" : "Note (optional)"}
      <textarea id={`${id}-text`} rows={2} maxLength={500} value={form.text} onChange={(e) => setForm({ ...form, text: e.target.value })} /></label>
    <div className="col-note-actions">
      <button type="submit" className="btn primary small" disabled={state.busy}>{state.busy ? "Saving…" : "Add to log"}</button>
      <span role="status" className="col-muted">{state.saved}</span>
    </div>
    {state.error && <p className="col-error" role="alert">{state.error}</p>}
  </form>;
}

function NotesLog({ detail }: { detail: CustomerDetail }) {
  if (detail.notes.length === 0) return <p className="col-muted">Nothing logged yet.</p>;
  return <ol className="col-notes" aria-label="Logged follow-ups, newest first">{detail.notes.map((note) => <li key={note.id} className={`is-${note.type}`}>
    <span>{describeNote(note)}</span>
    <small>{note.by} · {day(note.at)}</small>
  </li>)}</ol>;
}

function CustomerDrawer({ customerId, asOf, base, onClose, onChanged }: {
  customerId: string; asOf?: string; base: string; onClose: () => void; onChanged: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const detail = useResource(() => getCustomerCollections(customerId, asOf), `collections-customer:${customerId}:${asOf ?? ""}`);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => dialog?.close();
  }, []);
  const changed = () => { void detail.refresh(); onChanged(); };
  const d = detail.data;
  return <dialog ref={ref} className="col-drawer" aria-labelledby={titleId} onCancel={(e) => { e.preventDefault(); onClose(); }}
    onClick={(e) => { if (e.target === ref.current) onClose(); }}>
    <div className="col-drawer-inner">
      <header className="col-drawer-head">
        <div>
          <h2 id={titleId}>{d?.name ?? "Customer"}</h2>
          {d && <p><StagePill stage={d.stage} /> <strong>{rm(d.netOverdue)}</strong> overdue
            {d.daysOverdue > 0 && <> · oldest {plural(d.daysOverdue, "day")}</>}
            {Number(d.notDue) > 0 && <> · {rm(d.notDue)} not due yet</>}</p>}
        </div>
        <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}><X size={20} /></button>
      </header>
      {d ? <div className="col-drawer-body">
        {(Number(d.unappliedCredits) > 0 || Number(d.partPaid) > 0) && <p className="col-netting">
          {Number(d.partPaid) > 0 && <>Already paid or credited on these invoices: <strong>{rm(d.partPaid)}</strong>. </>}
          {Number(d.unappliedCredits) > 0 && <>Unapplied payments and credit notes netted: <strong>{rm(d.unappliedCredits)}</strong>.</>}
        </p>}
        {d.promise && <p className={`col-promise is-${d.promise.status}`}>{PROMISE_LABEL[d.promise.status]}: {rm(d.promise.amount)} by {day(d.promise.promisedDate)}
          {" "}(recorded {day(d.promise.madeOn)} by {d.promise.by}); received since {rm(d.promise.received)}.</p>}
        {d.dispute && <p className="col-promise is-broken">Disputed since {day(d.dispute.since)}: {d.dispute.reason}</p>}
        <section aria-labelledby={`${titleId}-inv`}><h3 id={`${titleId}-inv`}>Open invoices</h3><InvoiceTable detail={d} base={base} /></section>
        <section aria-labelledby={`${titleId}-rem`}><h3 id={`${titleId}-rem`}><MessageCircle size={16} aria-hidden="true" /> Reminder draft</h3>
          <ReminderSection detail={d} asOf={asOf} onLogged={changed} /></section>
        <section aria-labelledby={`${titleId}-log`}><h3 id={`${titleId}-log`}>Follow-up log</h3>
          <NoteFormView customerId={d.customerId} onSaved={changed} />
          <NotesLog detail={d} /></section>
        <p className="col-links"><Link href={`${base}/contacts/${d.customerId}`}>Open the contact and its full statement of account</Link></p>
      </div> : detail.loading ? <p className="col-muted col-drawer-body" role="status">Loading…</p>
        : <div className="col-drawer-body"><ErrorState message={detail.error || "This customer could not be loaded."} retry={detail.refresh} /></div>}
    </div>
  </dialog>;
}

// ---------------------------------------------------------------- the page

function Skeleton() {
  return <div aria-busy="true" role="status" aria-label="Loading collections">
    <div className="col-tiles">{[0, 1, 2, 3].map((i) => <div className="col-tile" key={i}><div className="col-skel" /><div className="col-skel wide" /></div>)}</div>
    <div className="panel"><div className="col-skel tall" /></div>
  </div>;
}

const CUSTOMER_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** `base` is the signed-in role's area, `/workspace` or `/company`. `?customer=<id>` opens that customer (the AI Inbox links here). */
export function CollectionsPage({ base }: { base: string }) {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const [asOf, setAsOf] = useState("");
  const selected = params.get("customer");
  const overview = useResource(() => getCollections(asOf || undefined), `collections:${asOf}`);
  const data = overview.data;
  const open = (id: string | null) => {
    const next = new URLSearchParams(params.toString());
    if (id) next.set("customer", id); else next.delete("customer");
    const query = next.toString();
    router.replace(`${pathname}${query ? `?${query}` : ""}`, { scroll: false });
  };
  return <div className="dashboard-page collections">
    <PageHeader eyebrow="Sales" title="Collections"
      description="Who owes you, how late, and what to say. You decide and send; nothing is sent from here."
      actions={<div className="col-controls">
        <label className="col-asof">As of<input type="date" value={asOf || data?.asOf || ""} max={todayIso()}
          onChange={(e) => setAsOf(e.target.value)} /></label>
        <StatementsControl asOf={data?.asOf ?? ""} />
      </div>} />
    {data ? <>
      <Tiles data={data} />
      <Panel className="col-panel" title="Overdue customers"
        subtitle={`Most urgent first: amount × days late. ${data.stages.map((s) => `${STAGE_LABEL[s.key]} ${s.fromDay}${s.toDay ? `–${s.toDay}` : "+"} days`).join(" · ")}.`}>
        <div className="col-legend" aria-hidden="true">{(["1-30", "31-60", "61-90", "90+"] as const).map((b) =>
          <span key={b}><i className={`col-seg b-${b.replace("+", "p")}`} /> {BUCKET_LABEL[b]}</span>)}</div>
        <RankedList data={data} onOpen={open} />
      </Panel>
    </> : overview.loading ? <Skeleton /> : <ErrorState message={overview.error || "Collections could not be loaded."} retry={overview.refresh} />}
    {selected && CUSTOMER_ID.test(selected) && <CustomerDrawer key={`${selected}:${asOf}`} customerId={selected} asOf={asOf || undefined} base={base}
      onClose={() => open(null)} onChanged={() => void overview.refresh()} />}
  </div>;
}
