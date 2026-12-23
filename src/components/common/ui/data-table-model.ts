/**
 * UI-05: the TanStack Table (v9) set-up behind `DataTable`, and the small rules it follows. The feature registry is
 * built once, at module scope, as TanStack asks; the shared component in index.tsx owns the markup, the classes and
 * the accessibility.
 */
import {
  createPaginatedRowModel,
  createSortedRowModel,
  rowPaginationFeature,
  rowSortingFeature,
  tableFeatures,
  type ColumnDef,
  type RowData,
  type SortFn,
} from "@tanstack/react-table";
import type { ReactNode } from "react";

export const dataTableFeatures = tableFeatures({
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  rowPaginationFeature,
  paginatedRowModel: createPaginatedRowModel(),
});
export type DataTableFeatures = typeof dataTableFeatures;

/** Rows per page when the caller does not choose: the number every list has shown so far. */
export const DEFAULT_PAGE_SIZE = 8;
/** UI-10: "Rows per page" on every list; the first is the starting size. */
export const LIST_PAGE_SIZES = [DEFAULT_PAGE_SIZE, 25, 50];

/** The number behind an amount or a count, from a number or a text such as "1,000.01"; none sorts last. */
export function sortNumber(value: unknown): number | undefined {
  const text = String(value === undefined || value === null ? "" : value).replace(/,/g, "").trim();
  const number = text ? Number(text) : Number.NaN;
  return Number.isNaN(number) ? undefined : number;
}

/** The moment a date or timestamp names, so offsets do not change the order; none sorts last. */
export function sortDate(value: unknown): number | undefined {
  const time = typeof value === "string" ? Date.parse(value) : Number.NaN;
  return Number.isNaN(time) ? undefined : time;
}

const SEVERITY_RANK = ["LOW", "MEDIUM", "HIGH"];
/** Severity by rank, not spelling. */
export function sortSeverity(value: unknown): number | undefined {
  const rank = SEVERITY_RANK.indexOf(String(value).toUpperCase());
  return rank < 0 ? undefined : rank;
}
/** Rows that fade in after a filter (plan 5.8): the first ten on the page only. */
export const FADE_ROWS = 10;

/** The page to show: the one asked for, kept inside the pages that exist (a filter can leave fewer). */
export function clampPage(pageIndex: number, rowCount: number, pageSize: number) {
  const pages = Math.max(1, Math.ceil(rowCount / pageSize));
  return Math.min(Math.max(0, pageIndex), pages - 1);
}

/** After a change of page size, the page that still holds the first row the reader was looking at. */
export function pageAfterResize(pageIndex: number, oldSize: number, newSize: number) {
  return Math.floor((pageIndex * oldSize) / newSize);
}

/** A value a column sorts by. Empty values (null, undefined, "") always go last, in either direction. */
export type SortValue = string | number | null | undefined;

const collator = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

/** Ascending order for two sort values: numbers by size, text in reading order with numbers inside it by size. */
export function compareSortValues(a: SortValue, b: SortValue) {
  if (typeof a === "number" && typeof b === "number") return a - b;
  return collator.compare(String(a), String(b));
}

const sortFn: SortFn<DataTableFeatures, RowData> = (a, b, id) =>
  compareSortValues(a.getValue<SortValue>(id), b.getValue<SortValue>(id));

/** The shape `DataTable` needs from each column to build the TanStack definitions. */
export type ColumnShape = {
  label: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- each caller's own row type, checked where it is written
  render: (row: any) => ReactNode;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- as above
  sortValue?: (row: any) => SortValue;
};

/** What decides the column definitions: the labels and which columns sort. The render functions do not. */
export function columnKey(columns: readonly ColumnShape[]) {
  return JSON.stringify(columns.map((column) => [column.label, !!column.sortValue]));
}

/**
 * TanStack column definitions for the shared `Column` shape. Cells and sort values read the latest functions through
 * `current`, so the definitions stay the same object while `columnKey` does not change and the row models are not
 * rebuilt on every render of the calling page.
 */
export function columnDefs(
  key: string,
  current: { readonly columns: readonly ColumnShape[] },
): ColumnDef<DataTableFeatures, RowData, unknown>[] {
  const shape = JSON.parse(key) as [string, boolean][];
  return shape.map(([label, sorts], index) => ({
    id: `c${index}`,
    header: label,
    cell: ({ row }) => current.columns[index]?.render(row.original) ?? null,
    ...(sorts
      ? {
          accessorFn: (row: RowData) => {
            const value = current.columns[index]?.sortValue?.(row);
            return value === null || value === "" ? undefined : value;
          },
          enableSorting: true,
          sortFn,
          sortUndefined: "last" as const,
          sortDescFirst: false,
        }
      : { enableSorting: false }),
  }));
}

/** True when two lists hold the same row keys, in any order. */
export function sameKeys(previous: ReadonlySet<string>, keys: readonly string[]) {
  if (previous.size !== new Set(keys).size) return false;
  return keys.every((key) => previous.has(key));
}

/** The row checkbox to move to for a key press, or undefined when the key does not move. */
export function nextFocusIndex(key: string, index: number, count: number): number | undefined {
  if (!count) return undefined;
  if (key === "ArrowDown") return Math.min(index + 1, count - 1);
  if (key === "ArrowUp") return Math.max(index - 1, 0);
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  return undefined;
}
