"use client";

import React from "react";
import { useRef, useState, type KeyboardEvent } from "react";
import { X } from "lucide-react";
import { ChartFrame, ChartKey, ChartReadout, SeriesPlot, type ChartSeries, type ReadoutItem } from "@/components/common/charts";
import { Field, formatDate, money, Panel } from "@/components/common/ui";
import { Button } from "@/components/ui/button";
import { useResource } from "@/features/common/hooks/use-resource";
import { getForecast, type WeeklyForecast, type WeeklyItem, type WeeklyView } from "./insights-api";
import {
  compactMoney, CUSTOMER_DELAY, firstLowWeek, hasChanges, NO_CHANGES, niceScale, readMinimum, senMoney, senNumber, SUPPLIER_DELAY, weeklyBasis,
  weeklyIsEmpty, weeklyParties, weeklyPicture, weeklySummary, weeklyTable, type Party, type Scenario, type WeekColumn, type WeekItem,
} from "./insights-data";

/**
 * FE-07: the thirteen-week forecast with a minimum and what-ifs. One read; everything a person tries is worked out here,
 * in whole sen, and is gone when the page closes. Pointing and the arrows read a week; a click, a tap or Enter opens it.
 */

const VIEWS: Array<{ key: WeeklyView; label: string }> = [{ key: "committed", label: "Due dates" }, { key: "expected", label: "Payment history" }];

const MONEY_IN: ChartSeries = { key: "moneyIn", label: "Money in", kind: "bar", slot: 1 };
const MONEY_OUT: ChartSeries = { key: "moneyOut", label: "Money out", kind: "bar", slot: 2, mark: "hatch" };
const RANGE: ChartSeries = { key: "range", label: "Usual range (between the quartiles)", kind: "band", slot: 3 };
const CLOSING: ChartSeries = { key: "closing", label: "Closing balance", kind: "line", slot: 3 };

const count = (number: number, one: string) => `${number} ${one}${number === 1 ? "" : "s"}`;
const nameOf = (item: WeeklyItem) => item.party ?? "No name recorded";
const without = (keys: readonly string[], key: string) => keys.filter((other) => other !== key);

/** Changes to a party or an item that a refresh took away no longer count. */
function stillThere(scenario: Scenario, forecast: WeeklyForecast): Scenario {
  const parties = new Set(forecast.items.map((item) => item.partyKey));
  const items = new Set(forecast.items.map((item) => item.id));
  return {
    lateCustomers: scenario.lateCustomers.filter((key) => parties.has(key)),
    laterSuppliers: scenario.laterSuppliers.filter((key) => parties.has(key)),
    leftOut: scenario.leftOut.filter((id) => items.has(id)),
  };
}

function ViewSwitch({ view, onChange }: { view: WeeklyView; onChange: (view: WeeklyView) => void }) {
  return <div className="ins-toggle" role="group" aria-label="Dates used">
    {VIEWS.map((option) => <button key={option.key} type="button" aria-pressed={view === option.key}
      className={view === option.key ? "active" : ""} onClick={() => onChange(option.key)}>{option.label}</button>)}
  </div>;
}

/** An arrow key on a closed list would choose at once, so it opens the list instead. */
function openOnArrow(event: KeyboardEvent<HTMLSelectElement>) {
  if ((event.key !== "ArrowDown" && event.key !== "ArrowUp") || event.altKey || !("showPicker" in event.currentTarget)) return;
  event.preventDefault();
  event.currentTarget.showPicker();
}

function PartySelect({ label, one, parties, chosen, onChoose }: {
  label: string; one: string; parties: Party[]; chosen: readonly string[]; onChoose: (key: string) => void;
}) {
  const left = parties.filter((party) => !chosen.includes(party.key));
  return <Field label={label}>
    <select value="" disabled={left.length === 0} onKeyDown={openOnArrow} onChange={(event) => event.target.value && onChoose(event.target.value)}>
      <option value="">{left.length ? `Choose a ${one}` : `No ${parties.length ? "other " : ""}${one} in this view`}</option>
      {left.map((party) => <option key={party.key} value={party.key}>{party.name}</option>)}
    </select>
  </Field>;
}

function Changes({ forecast, scenario, onChange }: { forecast: WeeklyForecast; scenario: Scenario; onChange: (scenario: Scenario) => void }) {
  const group = useRef<HTMLDivElement>(null);
  const party = (key: string) => nameOf(forecast.items.find((item) => item.partyKey === key)!);
  const chips = [
    ...scenario.lateCustomers.map((key) => ({
      key, text: `${party(key)} pays ${CUSTOMER_DELAY} days late`, next: { ...scenario, lateCustomers: without(scenario.lateCustomers, key) },
    })),
    ...scenario.laterSuppliers.map((key) => ({
      key, text: `${party(key)} paid ${SUPPLIER_DELAY} days later`, next: { ...scenario, laterSuppliers: without(scenario.laterSuppliers, key) },
    })),
    ...scenario.leftOut.map((id) => {
      const item = forecast.items.find((other) => other.id === id)!;
      return { key: id, text: `${item.documentNumber ?? `${nameOf(item)}, ${formatDate(item.expectedDate)},`} left out`, next: { ...scenario, leftOut: without(scenario.leftOut, id) } };
    }),
  ];
  // The button that was pressed is gone afterwards, so the focus stays with the group.
  const apply = (next: Scenario) => { onChange(next); group.current?.focus(); };
  return <div ref={group} className="ins-changes" role="group" aria-label="Your changes" tabIndex={-1}>
    {chips.map((chip) => <button key={chip.key} type="button" className="ins-chip" aria-label={`${chip.text}: remove`} onClick={() => apply(chip.next)}>
      {chip.text}<X size={14} aria-hidden="true" />
    </button>)}
    {chips.length > 0 && <Button variant="outline" size="sm" onClick={() => apply(NO_CHANGES)}>Reset</Button>}
    <span>Only on this screen. Nothing is saved.</span>
  </div>;
}

/** "INV-0051 · due 13 Jan 2027", and where the item stands instead when it is not on that date. */
function itemDetail({ item, date, moved }: WeekItem, asOf: string): string {
  const due = item.dueDate === null ? null : `due ${formatDate(item.dueDate)}${item.dueDate < asOf ? " (past due)" : ""}`;
  const shown = moved ? `moved to ${formatDate(date)}` : date !== item.dueDate ? `expected ${formatDate(date)}` : null;
  if (due === null) return `${item.note ?? "Expected, not yet billed"} · ${moved ? shown : formatDate(date)}`;
  return [item.documentNumber, [due, shown].filter(Boolean).join(", ")].filter(Boolean).join(" · ");
}

function ItemList({ column, direction, asOf, onToggle }: { column: WeekColumn; direction: "in" | "out"; asOf: string; onToggle: (id: string) => void }) {
  const rows = column.items.filter((row) => row.item.direction === direction);
  const one = direction === "in" ? "invoice" : "bill";
  const title = direction === "in" ? "Money in" : "Money out";
  return <div>
    <h4>{title} · {count(rows.filter((row) => !row.leftOut).length, one)} · {senMoney(direction === "in" ? column.moneyIn : column.moneyOut)}</h4>
    {rows.length === 0 ? <p className="ins-footnote">No {one}s in this week.</p> : <ul aria-label={title}>
      {rows.map((row) => <li key={row.item.id} className={row.leftOut ? "is-out" : undefined}>
        <div>
          <strong>{nameOf(row.item)}</strong>
          <small>{itemDetail(row, asOf)}{row.leftOut && " · left out"}</small>
        </div>
        <span className="ins-week-amount">{money(row.item.amount)}</span>
        <Button variant="outline" size="sm" onClick={() => onToggle(row.item.id)}
          aria-label={`${row.leftOut ? "Put back" : "Leave out"} ${[row.item.documentNumber, nameOf(row.item)].filter(Boolean).join(", ")}`}>
          {row.leftOut ? "Put back" : "Leave out"}
        </Button>
      </li>)}
    </ul>}
  </div>;
}

function Forecast({ forecast, view }: { forecast: WeeklyForecast; view: WeeklyView }) {
  const [tried, setTried] = useState<Scenario>(NO_CHANGES);
  const [typed, setTyped] = useState("");
  const [typing, setTyping] = useState(false);
  /** The week being read, and the week whose items are listed: null follows the first week under the minimum. */
  const [read, setRead] = useState<number | null>(null);
  const [opened, setOpened] = useState<number | null>(null);

  if (weeklyIsEmpty(weeklyPicture(forecast, view, NO_CHANGES))) {
    return <ChartFrame title="Cash forecast by week" showTitle={false} summary="" empty={view === "committed"
      ? "No open invoices or bills have a recorded due date in the next 13 weeks." : "No invoices or bills are expected in the next 13 weeks."} />;
  }

  const scenario = stillThere(tried, forecast);
  const changed = hasChanges(scenario);
  const picture = weeklyPicture(forecast, view, scenario);
  const amount = readMinimum(typed);
  const minimum = amount === "invalid" ? null : amount;
  const low = firstLowWeek(picture, forecast.openingBalance, minimum);
  const open = opened ?? low?.index ?? 0;
  const active = read ?? open;
  const current = picture.columns[active];
  const week = picture.columns[open];
  const banded = view === "expected";

  const change = (next: Scenario) => { setTried(next); setRead(null); };
  const show = (index: number, reading: number | null) => { setOpened(index); setRead(reading); };
  const toggle = (id: string) => {
    show(open, null); // the list stays on this week, even when the change moves the first low week
    setTried({ ...scenario, leftOut: scenario.leftOut.includes(id) ? without(scenario.leftOut, id) : [...scenario.leftOut, id] });
  };

  const data = picture.columns.map((column) => ({
    label: column.label, moneyIn: senNumber(column.moneyIn), moneyOut: -senNumber(column.moneyOut), closing: senNumber(column.closing),
    range: column.low === null || column.high === null ? null : [senNumber(column.low), senNumber(column.high)] as [number, number],
  }));
  const scale = niceScale([
    ...data.flatMap((row) => [row.moneyIn, row.moneyOut, row.closing, ...(banded ? row.range ?? [] : [])]), ...(minimum === null ? [] : [senNumber(minimum)]),
  ]);
  const series = [MONEY_IN, MONEY_OUT, ...(banded ? [RANGE] : []), CLOSING];
  const items: ReadoutItem[] = [
    { label: "Money in", value: senMoney(current.moneyIn) },
    { label: "Money out", value: senMoney(current.moneyOut) },
    { label: "Closing balance", value: senMoney(current.closing), tone: current.closing < 0n ? "danger" : undefined },
    ...(current.low !== null && current.high !== null ? [{ label: "Usual range", value: `${senMoney(current.low)} to ${senMoney(current.high)}` }] : []),
    ...(changed ? [{ label: "Without your changes", value: senMoney(current.recorded) }] : []),
  ];
  const { hiddenReason } = forecast.lines[view];

  return <>
    {hiddenReason && <p className="ins-nodue">{VIEWS.find((option) => option.key === view)!.label}: {hiddenReason.charAt(0).toLowerCase()}{hiddenReason.slice(1)}</p>}
    <div className="ins-tries">
      <Field label="Minimum cash (RM)" error={amount === "invalid" && !typing ? "Enter an amount such as 30,000.00." : undefined}>
        <input type="text" inputMode="decimal" autoComplete="off" placeholder="None set" value={typed}
          onFocus={() => setTyping(true)} onBlur={() => setTyping(false)} onChange={(event) => { setTyped(event.target.value); setRead(null); }} />
      </Field>
      <PartySelect label={`What if a customer pays ${CUSTOMER_DELAY} days late?`} one="customer" parties={weeklyParties(forecast, "in", view)}
        chosen={scenario.lateCustomers} onChoose={(key) => change({ ...scenario, lateCustomers: [...scenario.lateCustomers, key] })} />
      <PartySelect label={`What if a supplier is paid ${SUPPLIER_DELAY} days later?`} one="supplier" parties={weeklyParties(forecast, "out", view)}
        chosen={scenario.laterSuppliers} onChoose={(key) => change({ ...scenario, laterSuppliers: [...scenario.laterSuppliers, key] })} />
    </div>
    <Changes forecast={forecast} scenario={scenario} onChange={change} />

    <ChartFrame title="Cash forecast by week" showTitle={false} summary={weeklySummary(forecast, picture, low, minimum)} table={weeklyTable(picture, changed, low)}>
      <SeriesPlot data={data} series={series} xKey="label" domain={[scale.min, scale.max]} ticks={scale.ticks} formatTick={compactMoney} thinLabels
        limit={minimum === null ? undefined : senNumber(minimum)} markers={low ? [{ index: low.index, text: "!" }] : []}
        active={active} onActive={setRead} onPick={(index) => show(index, index)}
        label="Cash forecast chart. The left and right arrow keys read each week. Enter lists its invoices and bills." />
      <ChartKey series={series} limit={minimum === null ? undefined : "Your minimum"} markers={low ? "First week under your minimum" : undefined} />
      <ChartReadout label={`${current.title}, Week\u00a0${current.week}`} items={items} />
    </ChartFrame>
    <div role="status">
      {low && <p className="ins-reason"><span className="ins-flag" aria-hidden="true" /><span>
        {low.openingBelow && "Cash is already under your minimum today. "}
        Week {picture.columns[low.index].week} closes at {senMoney(picture.columns[low.index].closing)}, which is {senMoney(low.shortfall)} under your minimum.
      </span></p>}
    </div>

    <section className="ins-week" aria-labelledby="ins-week-title">
      <div className="ins-week-head">
        <h3 id="ins-week-title">Invoices and bills in the week</h3>
        <select aria-label="Week" value={open} onChange={(event) => show(Number(event.target.value), null)}>
          {picture.columns.map((column, index) => <option key={column.week} value={index}>{column.title}</option>)}
        </select>
      </div>
      <div className="ins-week-lists">
        <ItemList column={week} direction="in" asOf={forecast.asOf} onToggle={toggle} />
        <ItemList column={week} direction="out" asOf={forecast.asOf} onToggle={toggle} />
      </div>
    </section>
    <div className="ins-basis">
      <strong>What this rests on</strong>
      {weeklyBasis(forecast, picture).map((sentence) => <p key={sentence}>{sentence}</p>)}
    </div>
  </>;
}

export function WeeklyForecastPanel() {
  const { data, error, refresh } = useResource(getForecast, "insights-forecast");
  const [view, setView] = useState<WeeklyView | null>(null);
  const shown = view ?? data?.shownLine ?? "committed";
  return <Panel className="ins-panel ins-weekly" title="Cash forecast" subtitle="A projection, not a prediction"
    action={data && <ViewSwitch view={shown} onChange={setView} />}>
    <div className="ins-panel-body">
      {data ? <Forecast forecast={data} view={shown} />
        : <ChartFrame title="Cash forecast by week" showTitle={false} summary="" error={error || undefined} onRetry={refresh} loading height={560} />}
    </div>
  </Panel>;
}
