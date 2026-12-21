/**
 * UI-05: the TanStack Table (v9) set-up behind `DataTable`. The feature registry is built once, at module scope, as
 * TanStack asks; the shared component in index.tsx owns the markup, the classes and the accessibility.
 */
import {
  createPaginatedRowModel,
  rowPaginationFeature,
  tableFeatures,
  type ColumnDef,
  type RowData,
} from "@tanstack/react-table";
import type { ReactNode } from "react";

export const dataTableFeatures = tableFeatures({
  rowPaginationFeature,
  paginatedRowModel: createPaginatedRowModel(),
});
export type DataTableFeatures = typeof dataTableFeatures;

/** Rows per page when the caller does not choose: the number every list has shown so far. */
export const DEFAULT_PAGE_SIZE = 8;

/** The page to show: the one asked for, kept inside the pages that exist (a filter can leave fewer). */
export function clampPage(pageIndex: number, rowCount: number, pageSize: number) {
  const pages = Math.max(1, Math.ceil(rowCount / pageSize));
  return Math.min(Math.max(0, pageIndex), pages - 1);
}

/**
 * TanStack column definitions for the shared `Column` shape. The cell reads the latest render function through
 * `current`, so the definitions stay the same object while the labels do not change and the row models are not
 * rebuilt on every render of the calling page.
 */
export function columnDefs(
  labels: readonly string[],
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- each caller's own row type, checked where it is written
  current: { readonly columns: readonly { render: (row: any) => ReactNode }[] },
): ColumnDef<DataTableFeatures, RowData, unknown>[] {
  return labels.map((label, index) => ({
    id: `c${index}`,
    header: label,
    cell: ({ row }) => current.columns[index]?.render(row.original) ?? null,
  }));
}
