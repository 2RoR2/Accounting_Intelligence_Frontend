// UI-05: a standalone page for ui05-data-table.spec.ts. It renders the shared DataTable with 500 synthetic rows and
// every new option: sorting, page sizes, density, selection with a bulk bar, and a filter. No backend, session or
// application route is involved.
import React from "react";
import { createRoot } from "react-dom/client";
import { DataTable, money, type Column } from "../../src/components/common/ui";

type Row = { id: string; number: string; party: string; amount: number; due: string | null };
type Harness = {
  acted: string[][];
  setDensity: (density: "comfortable" | "compact") => void;
  /** Names that arrive after the first render, by party: the Customer column shows and sorts by them. */
  setNames: (names: Record<string, string>) => void;
};
declare global {
  interface Window {
    ui05: Harness;
  }
}

const PARTIES = ["Synthetic Trading Sdn Bhd", "Example Supplies", "Demo Logistics", "Sample Stationers", "Test Printing Co"];
// 500 rows in a fixed, shuffled order, so a sort has real work to do.
const ROWS: Row[] = Array.from({ length: 500 }, (_, index) => {
  const n = (index * 7919) % 500;
  return {
    id: `row-${String(n + 1).padStart(3, "0")}`,
    number: `INV-${String(n + 1).padStart(4, "0")}`,
    party: PARTIES[n % PARTIES.length],
    amount: ((n * 37) % 1000) * 10 + 5,
    due: n % 9 === 0 ? null : `2026-${String((n % 12) + 1).padStart(2, "0")}-${String((n % 28) + 1).padStart(2, "0")}`,
  };
});
const LIMIT = 100;

const columnsFor = (names: Record<string, string>): Column<Row>[] => [
  { label: "Invoice", render: (row) => row.number, sortValue: (row) => row.number },
  { label: "Customer", render: (row) => names[row.party] ?? row.party, sortValue: (row) => names[row.party] ?? row.party },
  { label: "Due", render: (row) => row.due ?? "—", sortValue: (row) => row.due },
  { label: "Amount", render: (row) => money(row.amount), sortValue: (row) => row.amount },
];

function Page() {
  const [filter, setFilter] = React.useState("");
  const [density, setDensity] = React.useState<"comfortable" | "compact">("comfortable");
  const [picked, setPicked] = React.useState<string[]>([]);
  const [names, setNames] = React.useState<Record<string, string>>({});
  window.ui05.setDensity = setDensity;
  window.ui05.setNames = setNames;
  const rows = ROWS.filter((row) => !filter || row.party.toLowerCase().includes(filter.toLowerCase()));
  // As the app's useBulkSelection does: picks outside the shown rows drop out; "all" is the first 100 shown.
  const shown = new Set(rows.map((row) => row.id));
  const ids = picked.filter((id) => shown.has(id));
  const checked = new Set(ids);
  const all = rows.slice(0, LIMIT).map((row) => row.id);
  const allSelected = all.length > 0 && all.every((id) => checked.has(id));
  return (
    <main className="main">
      <div className="content">
        <label>
          Customer filter <input value={filter} onChange={(event) => setFilter(event.target.value)} />
        </label>
        <DataTable
          columns={columnsFor(names)}
          rows={rows}
          rowKey={(row) => row.id}
          pageSizes={[8, 25, 50, 100]}
          density={density}
          selection={{
            selected: checked,
            onToggle: (id) => setPicked(checked.has(id) ? ids.filter((item) => item !== id) : ids.length >= LIMIT ? ids : [...ids, id]),
            onToggleAll: () => setPicked(allSelected ? [] : all),
            allSelected,
            allLabel: `Select all${rows.length > LIMIT ? ` (first ${LIMIT})` : ""}`,
            label: (row) => `Select ${row.number}`,
            disabled: (_row, isChecked) => ids.length >= LIMIT && !isChecked,
            onClear: () => setPicked([]),
            actions: (
              <button type="button" className="btn primary" disabled={!ids.length}
                onClick={() => window.ui05.acted.push(rows.filter((row) => checked.has(row.id)).map((row) => row.id))}>
                Mark selected
              </button>
            ),
          }}
        />
      </div>
    </main>
  );
}

window.ui05 = { acted: [], setDensity: () => {}, setNames: () => {} };
// With html[data-shell] set ("light" or "dark"), the page sits in the app shell class the old CSS scopes rules to.
const shell = document.documentElement.dataset.shell;
const page = shell === undefined ? <Page /> : <div className={`app-shell${shell === "dark" ? " theme-dark" : ""}`}><Page /></div>;
createRoot(document.getElementById("root")!).render(page);
