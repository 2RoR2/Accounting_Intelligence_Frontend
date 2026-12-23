"use client";
/**
 * FE-13: the figures stored in one evidence pack. A figure opens the entries that make it, and an entry opens its
 * document. Every amount and reason is the pack's own; nothing is added up or worked out here.
 */
import { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { ErrorState, LoadingState, Money } from "@/components/common/ui";
import { placeText, readFields, SourceLink } from "@/components/common/documents/source-link";
import { loadEvidence } from "@/features/common/agents/evidence-pane";
import { fieldText } from "@/features/common/agents/supervision-logic";
import { ReviewSource } from "@/features/common/documents/review/source-pages";
import { useResource } from "@/features/common/hooks/use-resource";
import { documentDisplayName } from "@/lib/document-display-name";
import { getPackFigures } from "@/lib/api/close.service";
import type { User } from "@/types";
import { shortDate } from "./close-contract";
import { canOpen, figuresFailure, sumText, type EntryDocument, type PackEntry, type PackFigure } from "./pack-figures-contract";

const PAGE = 100;
const read = (packId: string, figure?: string, offset?: number) =>
  getPackFigures(packId, figure, offset).catch((failure: unknown) => { throw new Error(figuresFailure(failure)); });

type Show = (document: EntryDocument, opener: HTMLButtonElement) => void;

function EntryRow({ entry, shown, onShow }: { entry: PackEntry; shown?: string; onShow: Show }) {
  return <li className="cl-entry" data-entry={entry.id}>
    <div className="cl-entry-head">
      <span>{shortDate(entry.date)} · {entry.description ?? "No description"}{entry.reference ? ` · ${entry.reference}` : ""}</span>
      <strong><Money value={entry.amount} /></strong>
    </div>
    <p className={entry.exception ? "cl-entry-why is-exception" : "cl-entry-why cl-muted"}>
      {entry.exception && <span className="badge amber"><span className="badge-dot" />Not cleared</span>} {entry.why}
    </p>
    {entry.documents.map((document, index) => <p className="cl-entry-doc" key={document.id ?? `${document.code}:${index}`}>
      <span>{document.code}{document.fileName ? ` · ${document.fileName}` : ""}</span>
      {document.note && <span className="cl-muted">{document.note}</span>}
      {document.id && <button type="button" className="btn small" aria-pressed={shown === document.id}
        aria-label={`Show document ${document.code}`} onClick={(event) => onShow(document, event.currentTarget)}>Show document</button>}
    </p>)}
    {entry.documentNote && <p className="cl-entry-doc cl-muted">{entry.documentNote}</p>}
    {!entry.documents.length && !entry.documentNote && <p className="cl-entry-doc cl-muted">No document</p>}
  </li>;
}

/** One page of entries. Mount it with a key of the offset, so one page never shows under another. */
function EntryPage({ packId, figure, offset, shown, onShow }: { packId: string; figure: string; offset: number; shown?: string; onShow: Show }) {
  const { data, error, refresh } = useResource(() => read(packId, figure, offset), `pack-entries:${packId}:${figure}:${offset}`);
  if (!data) {
    return error ? <ErrorState message={error} retry={() => void refresh()} />
      : <><p className="cl-muted">Loading the entries. A large pack can take a few seconds.</p><LoadingState variant="table" /></>;
  }
  return <ul className="cl-entries">
    {data.entries?.items.map((entry) => <EntryRow key={`${entry.type}:${entry.id}`} entry={entry} shown={shown} onShow={onShow} />)}
  </ul>;
}

function Entries({ packId, figure, shown, onShow }: { packId: string; figure: PackFigure; shown?: string; onShow: Show }) {
  const [offset, setOffset] = useState(0);
  const total = figure.entryCount;
  return <div className="cl-figure-body" id={`cl-figure-${figure.key}`}>
    {figure.start && <p className="cl-entry-head"><span>{figure.start.label}</span><strong><Money value={figure.start.amount} /></strong></p>}
    {total > 0 && <EntryPage key={offset} packId={packId} figure={figure.key} offset={offset} shown={shown} onShow={onShow} />}
    {total > PAGE && <div className="cl-pager">
      <button type="button" className="btn small" disabled={offset === 0} onClick={() => setOffset(offset - PAGE)}>Previous</button>
      <span role="status">{offset + 1}–{Math.min(offset + PAGE, total)} of {total}</span>
      <button type="button" className="btn small" disabled={offset + PAGE >= total} onClick={() => setOffset(offset + PAGE)}>Next</button>
    </div>}
  </div>;
}

/** The document behind an entry, with every field that was read on it. */
function PackSource({ user, document, onClose }: { user: User; document: EntryDocument; onClose: () => void }) {
  const documentId = document.id!;
  const { data, refresh } = useResource(() => loadEvidence(user, documentId), `pack-source:${documentId}`);
  const [chosen, setChosen] = useState<string>();
  const heading = useRef<HTMLHeadingElement>(null);
  const viewer = useRef<HTMLDivElement>(null);
  useEffect(() => { heading.current?.focus(); }, []);
  const doc = data?.doc, extraction = data?.extraction;
  const fields = readFields(extraction ?? null, []);
  const key = chosen ?? (fields.some((field) => field.key === "total") ? "total" : fields[0]?.key);
  const label = (name: string) => extraction?.fields[name]?.label ?? name;
  const evidence = (name: string) => extraction?.fields[name]?.evidence ?? [];
  const choose = (name: string) => { setChosen(name); viewer.current?.scrollIntoView({ block: "nearest" }); };
  return <section className="cl-source" aria-label={`Source document ${document.code}`}>
    <button type="button" className="btn small cl-source-close" onClick={onClose}><span className="cl-narrow">Back to figures</span><span className="cl-wide">Close source</span></button>
    <h3 className="agents-subhead" ref={heading} tabIndex={-1}>Source: {document.code}</h3>
    <p className="cl-muted">This is today&apos;s reading of the document.</p>
    <div className="agents-source review-doc" ref={viewer}>
      {!data ? <LoadingState /> : doc && extraction
        ? <ReviewSource documentId={documentId} name={documentDisplayName(doc, doc.name)} mimeType={doc.mimeType} extraction={extraction}
          fields={fields.map((field) => ({ key: field.key, label: label(field.key), evidence: evidence(field.key) }))}
          selected={key ? { key, label: label(key), evidence: evidence(key) } : undefined} onSelectField={choose} />
        : <div className="agents-missing" role="alert">
          <p>The document could not be loaded.</p>
          <button type="button" className="btn" onClick={() => void refresh()}>Try again</button>
        </div>}
    </div>
    {fields.length > 0 && <ul className="agents-fields" aria-label="Fields found on the page">
      {fields.map((field) => <li key={field.key}>
        <SourceLink selected={key === field.key} onSelect={() => choose(field.key)} label={label(field.key)}
          value={fieldText(field.key, field.value, extraction?.fields.currency?.value)} place={placeText(evidence(field.key), field.pages)} />
      </li>)}
    </ul>}
  </section>;
}

export function PackFiguresView({ packId, user }: { packId: string; user: User }) {
  const { data, error, refresh } = useResource(() => read(packId), `pack-figures:${packId}`);
  const [open, setOpen] = useState<string>();
  const [source, setSource] = useState<EntryDocument>();
  const opener = useRef<HTMLButtonElement | null>(null);
  const show: Show = (document, button) => { opener.current = button; setSource(document); };
  // The list is hidden under the source on a narrow screen, so the focus goes back once it is shown again.
  const [closed, setClosed] = useState(0);
  useEffect(() => { if (closed) opener.current?.focus(); }, [closed]);
  const close = () => { setSource(undefined); setClosed((count) => count + 1); };
  return <section className={source ? "cl-figures has-source" : "cl-figures"} aria-label="Figures in this pack">
    <div className="cl-figures-split">
      <div className="cl-figure-list">
        <h3 className="agents-subhead">Figures</h3>
        <p className="cl-muted">These figures are the ones stored in this pack.</p>
        {!data && (error ? <ErrorState message={error} retry={() => void refresh()} /> : <LoadingState variant="table" />)}
        {data && <ul className="cl-figure-rows">
          {data.figures.map((figure) => {
            const expanded = open === figure.key, sum = sumText(figure, data.figures);
            const line = <>
              <span>{figure.label}{figure.entryCount > 0 ? ` (${figure.entryCount})` : ""}</span>
              <strong>{figure.amount === null ? <span className="cl-muted">Not recorded in this pack</span> : <Money value={figure.amount} />}</strong>
            </>;
            return <li key={figure.key} data-figure={figure.key}>
              {canOpen(figure)
                ? <button type="button" className="cl-figure" aria-expanded={expanded} aria-controls={expanded ? `cl-figure-${figure.key}` : undefined}
                  onClick={() => { setOpen(expanded ? undefined : figure.key); setSource(undefined); }}>
                  {expanded ? <ChevronDown size={14} aria-hidden="true" /> : <ChevronRight size={14} aria-hidden="true" />}{line}
                </button>
                : <div className="cl-figure"><span />{line}
                  <small className="cl-muted">{sum ? `Made of: ${sum}` : figure.entryType ? "No entries" : ""}</small>
                </div>}
              {expanded && <Entries packId={packId} figure={figure} shown={source?.id ?? undefined} onShow={show} />}
            </li>;
          })}
        </ul>}
      </div>
      {source && <PackSource key={source.id} user={user} document={source} onClose={close} />}
    </div>
  </section>;
}
