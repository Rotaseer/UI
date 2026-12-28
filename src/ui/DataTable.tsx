import { useMemo, useState, type ReactNode } from "react";
import { EmptyState } from "./EmptyState";
import "./primitives.css";

export interface Column<T> {
  key: string;
  header: string;
  render: (row: T) => ReactNode;
  // Makes the column sortable. Numbers sort as numbers, text with localeCompare.
  sortValue?: (row: T) => string | number;
  num?: boolean;
}

interface Props<T> {
  columns: Array<Column<T>>;
  rows: T[];
  rowKey: (row: T) => string;
  label: string;
  selectedKey?: string;
  empty?: string;
}

type Sort = { key: string; dir: "ascending" | "descending" } | null;

export function sortRows<T>(rows: T[], column: Column<T> | undefined, dir: "ascending" | "descending"): T[] {
  if (!column?.sortValue) return rows;
  const value = column.sortValue;
  const sign = dir === "ascending" ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = value(a);
    const y = value(b);
    return sign * (typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y)));
  });
}

// A dense table: sticky header, sortable columns, a focusable scroll area and data-label on every cell for small screens.
export function DataTable<T>({ columns, rows, rowKey, label, selectedKey, empty }: Props<T>) {
  const [sort, setSort] = useState<Sort>(null);
  const shown = useMemo(() => sortRows(rows, columns.find((column) => column.key === sort?.key), sort?.dir ?? "ascending"), [rows, columns, sort]);
  if (rows.length === 0) return <EmptyState title={empty ?? "Nothing to show"} />;
  const toggle = (key: string) => setSort((current) => (current?.key === key ? (current.dir === "ascending" ? { key, dir: "descending" } : null) : { key, dir: "ascending" }));
  return (
    <div className="table-wrap ui-table-wrap" role="region" aria-label={label} tabIndex={0}>
      <table className="ui-table">
        <caption className="sr-only">{label}</caption>
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column.key} scope="col" className={column.num ? "num" : undefined} aria-sort={sort?.key === column.key ? sort.dir : column.sortValue ? "none" : undefined}>
                {column.sortValue
                  ? <button type="button" className="ui-sort" onClick={() => toggle(column.key)}>{column.header}</button>
                  : column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {shown.map((row) => {
            const key = rowKey(row);
            return (
              <tr key={key} className={selectedKey === key ? "selected" : undefined}>
                {columns.map((column) => <td key={column.key} data-label={column.header} className={column.num ? "num" : undefined}>{column.render(row)}</td>)}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
