"use client";
import React from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { shortFigure, type FigureRef } from "./figures";

// Styles: src/styles/figures.css (global, loaded by the root layout, so the Node test runner never imports CSS).

/**
 * One bound figure inside AI text: a short value ("RM 2,006") that opens its source. Hover or keyboard focus shows
 * the server's full label and exact value; screen readers hear both. `figure.href` must already be a safe in-app
 * path (each surface checks it with its own rule before it gets here); without one the pill is plain text.
 */
export function FigurePill({ figure, shown, onNavigate }: { figure: FigureRef; shown?: string; onNavigate?: () => void }) {
  const value = shown ?? figure.display;
  const tip = `${figure.label}: ${figure.detail ?? figure.display}`;
  if (!figure.href) {
    return <span className="fig-pill is-static" data-tip={tip} tabIndex={0} aria-label={tip}>{shortFigure(value)}</span>;
  }
  return (
    <Link href={figure.href} className="fig-pill" data-tip={tip} aria-label={`${tip}. Open the source.`} onClick={onNavigate}>
      {shortFigure(value)}
    </Link>
  );
}

/** Every figure behind an answer as a compact two-column table: what it is, and its exact value linked to its source. */
export function FigureTable({ figures, onNavigate, caption }: { figures: FigureRef[]; onNavigate?: () => void; caption?: string }) {
  if (!figures.length) return null;
  return (
    <table className="fig-table">
      {caption && <caption>{caption}</caption>}
      <tbody>
        {figures.map((figure) => (
          <tr key={figure.id}>
            <th scope="row">{figure.label}</th>
            <td>
              {figure.href
                ? <Link href={figure.href} onClick={onNavigate} aria-label={`${figure.label}: ${figure.detail ?? figure.display}. Open the source.`}>
                  {figure.detail ?? figure.display}<ArrowUpRight size={12} aria-hidden="true" />
                </Link>
                : figure.detail ?? figure.display}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
