"use client";

import React, { useRef } from "react";
import { ChevronDown, FileSpreadsheet, FileText } from "lucide-react";

export type ExportFormat = "xlsx" | "pdf" | "csv";

/**
 * The same export controls on every report: Excel (the working paper) and PDF (to send) as the two main buttons, and
 * CSV, which is only for importing into other software, tucked under "More".
 */
export function ExportButtons({ disabled, busy, onExport }: {
  disabled: boolean;
  busy: ExportFormat | null;
  onExport: (format: ExportFormat) => void;
}) {
  const more = useRef<HTMLDetailsElement>(null);
  const label = (format: ExportFormat, text: string) => (busy === format ? "Preparing…" : text);
  return <>
    <button type="button" className="btn" disabled={disabled} onClick={() => onExport("xlsx")}>
      <FileSpreadsheet size={15} aria-hidden="true" /> {label("xlsx", "Export Excel")}
    </button>
    <button type="button" className="btn" disabled={disabled} onClick={() => onExport("pdf")}>
      <FileText size={15} aria-hidden="true" /> {label("pdf", "Export PDF")}
    </button>
    <details className="rp-more" ref={more}>
      <summary className="btn ghost" aria-label="More export formats">More <ChevronDown size={14} aria-hidden="true" /></summary>
      <div className="rp-more-menu">
        <button type="button" className="btn ghost" disabled={disabled}
          onClick={() => { if (more.current) more.current.open = false; onExport("csv"); }}>
          {label("csv", "CSV (for importing into other software)")}
        </button>
      </div>
    </details>
  </>;
}
