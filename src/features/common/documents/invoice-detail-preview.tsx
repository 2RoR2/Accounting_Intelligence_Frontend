"use client";
import { documentKindLabel, formatChosenBy, readingFacts, typeHeadingNote } from "@/lib/glossary";
import type { Document, Extraction } from "@/types";

/**
 * How the document was read: its type and why, and the identifiers for whoever needs to trace a reading. The values
 * themselves are the header and the fields of the review page (UI-08), so they are not repeated here.
 */
export function DocumentDetailPreview({ doc, extraction }: { doc: Document; extraction: Extraction }) {
  const decision = extraction.kindDecision;
  // "No heading names its type" only when reading looked for one; "not looked for" only when nothing was
  // read at all (no type detected, no field read), never next to values reading found.
  const headingNote = typeHeadingNote(readingFacts(extraction.raw, doc.mimeType, extraction.classification, extraction.fields));
  const sources = [...(extraction.classification?.candidates ?? []), ...(extraction.classification?.unsupported_headings ?? [])];
  return <div className="panel-body document-details-toggle">
    <div className="invoice-classification" aria-label="Document classification">
      <div><span>Detected type</span><strong>{extraction.classification?.value ?? "Not provided"}</strong><small>{extraction.classification?.status ?? "Not provided"}</small></div>
      <div><span>Why this type</span><strong>{extraction.classification?.reason ?? "Not provided"}</strong></div>
      {decision && <div><span>Chosen type</span><strong>{documentKindLabel(decision.value)}</strong><small>{formatChosenBy(decision)}</small></div>}
      <div><span>Stored kind</span><strong>{doc.kind ?? doc.type}</strong></div>
      <div><span>Intake identifier</span><strong>{doc.code ?? doc.id}</strong></div>
      <div><span>Document ID</span><strong>{doc.id}</strong></div>
      <div><span>Accounting category</span><strong>{doc.category ?? "Not provided"}</strong></div>
    </div>
    {!sources.length && <p>{headingNote}</p>}
    {sources.map((item, index) => <div key={index}><p>{item.evidence?.text ?? item.matched_title ?? "Not provided"}</p><small>{item.evidence?.source_ref}</small>
      {item.evidence?.prov?.map((prov, i) => <p key={i}><a href={"/api/documents/" + encodeURIComponent(doc.id) + "/file" + (prov.page_no ? "#page=" + prov.page_no : "")} target="_blank" rel="noreferrer">Source page {prov.page_no ?? "not provided"}</a>{prov.bbox && <small> | Position on page: {JSON.stringify(prov.bbox)}</small>}</p>)}
    </div>)}
  </div>;
}
