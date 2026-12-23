"use client";
import { useRef, useState, type FormEvent } from "react";
import { ErrorState, Field, LoadingState, Panel } from "@/components/common/ui";
import { contactChanges, contactMoves, EXCLUDED_MAX, sameContacts, type ContactSettings } from "@/features/common/agents/supervision-logic";
import { useResource } from "@/features/common/hooks/use-resource";
import { paidFromAccounts } from "@/features/common/records/posting-logic";
import { REASON_MAX, savePolicySettings } from "@/lib/api/agent-supervision.service";
import { getPostingAccounts, listContacts, type Contact } from "@/lib/api/erp.service";
import { getLedgerAccounts } from "@/lib/api/ledger.service";
import { useSave, type SettingsProps } from "./use-save";

/**
 * FE-02 for AG-05's second part: the suppliers and customers no agent acts for, and the account receipts are paid from.
 * The page shows this only when the server's answer has the three settings. A list is saved whole, on top of the version
 * it was read from; when someone saved in between, the server refuses, and the person sees what changed and decides again.
 */
type Kind = "supplier" | "customer";
const LISTS = [["supplier", "suppliers", "Excluded suppliers"], ["customer", "customers", "Excluded customers"]] as const;

export function ContactSettingsPanel({ stored, admin, user, ...props }: SettingsProps & { stored: ContactSettings; admin: boolean }) {
  const [base, setBase] = useState(stored);
  const [form, setForm] = useState(stored);
  const [before, setBefore] = useState<ContactSettings>();
  const [note, setNote] = useState("");
  const { busy, failure, failureCode, clearFailure, save, codeDialog } = useSave(props);
  const contacts = useResource(async () => {
    const [supplier, customer] = await Promise.all([listContacts({ kind: "supplier", includeInactive: true }), listContacts({ kind: "customer", includeInactive: true })]);
    return { supplier, customer };
  }, `excluded-contacts:${user.id}`);
  const accounts = useResource(async () => {
    // Without the posting accounts the control accounts stay in the list; the server refuses one with its reason.
    const [ledger, posting] = await Promise.all([getLedgerAccounts(), getPostingAccounts().catch(() => [])]);
    return { all: ledger, open: paidFromAccounts(ledger.map((account) => ({ ...account, accountClass: account.accountType as "asset", isActive: true })), posting) };
  }, `receipt-account:${user.id}`);

  // Another version is in force. An unsaved change to something that moved is dropped, so it is never saved over it.
  if (stored.policyId !== base.policyId) {
    const moved = !sameContacts(stored, base) && !sameContacts(form, base) && !sameContacts(form, stored);
    if (moved) setBefore(base);
    if (moved || sameContacts(form, base)) setForm(stored);
    setBase(stored);
  }

  const changes = contactChanges(form, base);
  const changed = Object.keys(changes).length > 0;
  const accountProblem = failureCode === "AGENT_POLICY_ACCOUNT_INVALID" ? failure : undefined;
  const edit = (change: Partial<ContactSettings>) => { setForm((current) => ({ ...current, ...change })); setBefore(undefined); clearFailure(); };
  const nameOf = (kind: Kind, id: string) => contacts.data?.[kind].find((contact) => contact.id === id)?.legalName ?? `A ${kind} whose name could not be found`;
  const accountName = (id: string | null) => {
    const account = accounts.data?.all.find((item) => item.id === id);
    return id === null ? "no saved account" : account ? `${account.code} ${account.name}` : "an account that is no longer active";
  };
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!changed) return;
    if (await save(() => savePolicySettings(changes, note, base.policyId), "Settings saved.")) { setNote(""); setBefore(undefined); }
    // A contact or an account may have gone since the lists were read.
    else { void contacts.refresh(); void accounts.refresh(); }
  }
  return <>
    <Panel title="Suppliers, customers and receipts" subtitle="Who no agent acts for by itself, and the account receipts are paid from.">
      <form className="panel-body" onSubmit={submit} noValidate>
        <div className="agents-notice">
          <p>Bills, invoices and bank matches of an excluded contact always wait for a person. A person can still approve and post them.</p>
          <p>While a supplier is excluded, a bill or bank match whose supplier is not on your contact list waits too. The same goes for customers.</p>
        </div>
        {before && <div className="agents-problem" role="status">
          <p>These settings changed after you opened them. Your own change was not saved. Make it again if you still want it.</p>
          <ul>{LISTS.flatMap(([kind, key]) => [
            ...contactMoves(before[key], base[key]).added.map((id) => <li key={id}>{nameOf(kind, id)} is now excluded.</li>),
            ...contactMoves(before[key], base[key]).removed.map((id) => <li key={id}>{nameOf(kind, id)} is no longer excluded.</li>),
          ])}{before.account !== base.account && <li>Receipts are now paid from {accountName(base.account)}.</li>}</ul>
        </div>}
        {contacts.loading && <LoadingState variant="form" />}
        {contacts.error && <ErrorState message={`The suppliers and customers could not be loaded, so the ${base.suppliers.length + base.customers.length} excluded cannot be shown or changed.`} retry={() => void contacts.refresh()} />}
        {contacts.data && LISTS.map(([kind, key, title]) => <ExcludedList key={kind} kind={kind} title={title} contacts={contacts.data![kind]} ids={form[key]} saved={base[key]}
          nameOf={(id) => nameOf(kind, id)} admin={admin} busy={busy} onChange={(ids) => edit({ [key]: ids })} />)}
        <fieldset className="agents-group" disabled={!admin || busy}>
          <legend>Receipts</legend>
          {accounts.loading && <LoadingState variant="form" />}
          {accounts.error && <ErrorState message="The accounts could not be loaded." retry={() => void accounts.refresh()} />}
          {accounts.data && <div className="agents-form"><Field label="Receipts are paid from" error={accountProblem}
            hint="Used when a receipt is posted without naming an account, also in bulk. An account chosen on the receipt comes first.">
            <select value={form.account ?? ""} onChange={(event) => edit({ account: event.target.value || null })}>
              <option value="">No saved account: choose it on each receipt</option>
              {form.account && !accounts.data.open.some((account) => account.id === form.account) && <option value={form.account}>{accountName(form.account)} (cannot be used)</option>}
              {accounts.data.open.map((account) => <option key={account.id} value={account.id}>{account.code} {account.name}</option>)}
            </select>
          </Field></div>}
        </fieldset>
        {admin && changed && <Field label="Note" hint="The audit log keeps it with your name.">
          <textarea rows={2} maxLength={REASON_MAX} value={note} onChange={(event) => setNote(event.target.value)} /></Field>}
        {failure && !accountProblem && <ErrorState message={failure} />}
        {admin && <div className="agents-decide">
          {changed && <button type="button" className="btn" disabled={busy} onClick={() => { edit(base); setNote(""); }}>Undo changes</button>}
          <button type="submit" className="btn primary" disabled={busy || !changed}>{busy ? "Saving…" : "Save contacts and account"}</button>
        </div>}
      </form>
    </Panel>
    {codeDialog}
  </>;
}

function ExcludedList({ kind, title, contacts, ids, saved, nameOf, admin, busy, onChange }: {
  kind: Kind; title: string; contacts: Contact[]; ids: string[]; saved: string[]; nameOf: (id: string) => string; admin: boolean; busy: boolean; onChange: (ids: string[]) => void;
}) {
  const [choice, setChoice] = useState("");
  const picker = useRef<HTMLSelectElement>(null);
  const open = contacts.filter((contact) => !ids.includes(contact.id));
  const full = ids.length >= EXCLUDED_MAX;
  const shown = ids.map((id) => ({ id, name: nameOf(id), inactive: contacts.find((contact) => contact.id === id)?.isActive === false }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return <fieldset className="agents-group" disabled={!admin || busy}>
    <legend>{title}</legend>
    {shown.length === 0 ? <p className="agents-muted">No {kind} is excluded.</p> : <ul className="agents-items" aria-label={title}>{shown.map(({ id, name, inactive }) => (
      <li key={id} className="agents-row">
        <span className="min-w-0 wrap-anywhere">{name}{inactive && " (inactive)"}{!saved.includes(id) && <span className="agents-muted">Not saved yet</span>}</span>
        {admin && <button type="button" className="btn small" aria-label={`Remove ${name}`} onClick={() => { onChange(ids.filter((item) => item !== id)); picker.current?.focus(); }}>Remove</button>}
      </li>))}</ul>}
    {admin && <div className="agents-add">
      <Field label={`Exclude a ${kind}`} hint={full ? `The most is ${EXCLUDED_MAX}. Remove one first.` : undefined}>
        <select ref={picker} value={open.some((contact) => contact.id === choice) ? choice : ""} disabled={full || open.length === 0} onChange={(event) => setChoice(event.target.value)}>
          <option value="">{open.length ? `Choose a ${kind}` : `No other ${kind} on the list`}</option>
          {open.map((contact) => <option key={contact.id} value={contact.id}>{contact.legalName}{contact.isActive ? "" : " (inactive)"}</option>)}
        </select>
      </Field>
      <button type="button" className="btn" aria-label={`Add the ${kind}`} disabled={full || !open.some((contact) => contact.id === choice)} onClick={() => { onChange([...ids, choice]); setChoice(""); }}>Add</button>
    </div>}
  </fieldset>;
}
