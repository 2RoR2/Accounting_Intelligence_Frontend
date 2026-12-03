"use client";
// The node test runner renders this card with the classic JSX transform, which needs React in scope.
import React from "react";
import { HandCoins } from "lucide-react";
import { day, receivedPercent, rm } from "@/features/common/collections/collections-logic";
import type { CardModel } from "./inbox-cards";

/** The AI Inbox icon for a broken promise to pay (collections assistant). */
export const PROMISE_ICON = HandCoins;

/**
 * A broken promise to pay: what was promised and by when, what arrived since, and what is still overdue. The card
 * only links to the Collections page (its LINK action); following up with the customer is the person's job.
 */
export function PromiseVisual({ card }: { card: CardModel }) {
  const promise = card.item.promise;
  if (!promise) return null;
  const share = receivedPercent(promise);
  return <div className="ib-promise">
    <dl className="ib-facts">
      <div><dt>Promised</dt><dd><strong>{rm(promise.amount)}</strong> by {day(promise.promisedDate)}</dd></div>
      <div><dt>Late by</dt><dd>{promise.daysLate} {promise.daysLate === 1 ? "day" : "days"}</dd></div>
      <div><dt>Received since {day(promise.madeOn)}</dt><dd>{rm(promise.received)} ({share}%)</dd></div>
      <div><dt>Still overdue</dt><dd><strong>{rm(promise.netOverdue)}</strong></dd></div>
    </dl>
    <span className="ib-bar is-warn" aria-hidden="true"><span style={{ width: `${share}%` }} /></span>
    <p className="ib-promise-note">AccordAI sends nothing. Open Collections to draft a reminder or log what the customer said.</p>
  </div>;
}
