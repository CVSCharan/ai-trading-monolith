// SortableTable — accessible sorting for TableHead with aria-sort (UX-10).
// The comparator/toggle logic is exported as pure functions so it can be
// unit-tested without a DOM; `useTableSort` is the thin React wrapper.

import React from 'react';

export interface SortableColumn<K extends string> {
  key: K;
  label: React.ReactNode;
  className?: string;
  /** Numeric columns announce a numeric sort and align sort direction to value order. */
  numeric?: boolean;
}

export function SortableHeaderCell<K extends string>({
  column,
  sortKey,
  sortDir,
  onSort,
}: {
  column: SortableColumn<K>;
  sortKey?: K | null;
  sortDir?: 'asc' | 'desc';
  onSort: (key: K) => void;
}) {
  const active = sortKey === column.key;
  const dir = active ? (sortDir ?? 'asc') : null;
  return (
    <th
      scope="col"
      aria-sort={active ? (dir === 'asc' ? 'ascending' : 'descending') : 'none'}
      className={column.className}
    >
      {column.numeric ? (
        <button
          type="button"
          onClick={() => onSort(column.key)}
          className="inline-flex items-center gap-1 text-left font-medium uppercase tracking-wider"
          aria-label={`Sort by ${String(column.label).toLowerCase()} ${
            dir === 'asc' ? 'ascending' : 'descending'
          }`}
        >
          {column.label}
          {active && <span aria-hidden="true">{dir === 'asc' ? '▲' : '▼'}</span>}
        </button>
      ) : (
        column.label
      )}
    </th>
  );
}

/**
 * Pure, stable sort used by the table hook. Nullish values always sink to the
 * bottom regardless of direction; numbers compare numerically, everything else
 * falls back to a locale-aware string compare.
 */
export function sortRows<R, K extends string>(
  rows: R[],
  sortKey: K | null,
  sortDir: 'asc' | 'desc',
  get: (row: R, key: K) => number | string | null | undefined
): R[] {
  if (!sortKey) return rows;
  const dir = sortDir === 'asc' ? 1 : -1;
  const copy = [...rows];
  copy.sort((a, b) => {
    const av = get(a, sortKey);
    const bv = get(b, sortKey);
    if (av == null && bv == null) return 0;
    if (av == null) return 1;
    if (bv == null) return -1;
    if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * dir;
    return String(av).localeCompare(String(bv)) * dir;
  });
  return copy;
}

/** Next sort state when a column header is clicked: new column -> asc, same column -> toggle. */
export function nextSortState<K extends string>(
  current: { sortKey: K | null; sortDir: 'asc' | 'desc' },
  clicked: K
): { sortKey: K; sortDir: 'asc' | 'desc' } {
  if (current.sortKey === clicked) {
    return { sortKey: clicked, sortDir: current.sortDir === 'asc' ? 'desc' : 'asc' };
  }
  return { sortKey: clicked, sortDir: 'asc' };
}

/** Human/screen-reader announcement for the active sort. */
export function sortAnnouncement<K extends string>(
  columns: SortableColumn<K>[],
  sortKey: K | null,
  sortDir: 'asc' | 'desc'
): string {
  if (!sortKey) return '';
  return `Sorted by ${String(columns.find((c) => c.key === sortKey)?.label ?? sortKey)} ${sortDir}`;
}

/** Shared row/column sorter + toggle logic (stable: returns a new array only when changed). */
export function useTableSort<K extends string, R>(
  rows: R[],
  options: {
    /** Return the sortable value for a row + column key. */
    get: (row: R, key: K) => number | string | null | undefined;
    /** Columns that may be toggled; others keep rows in original order. */
    columns: SortableColumn<K>[];
  }
): {
  sorted: R[];
  columns: SortableColumn<K>[];
  sortKey: K | null;
  sortDir: 'asc' | 'desc';
  onSort: (key: K) => void;
  announcement: string;
} {
  const [sortKey, setSortKey] = React.useState<K | null>(null);
  const [sortDir, setSortDir] = React.useState<'asc' | 'desc'>('asc');

  const onSort = React.useCallback(
    (key: K) => {
      const next = nextSortState({ sortKey, sortDir }, key);
      setSortKey(next.sortKey);
      setSortDir(next.sortDir);
    },
    [sortKey, sortDir]
  );

  // Destructure so the memo depends on stable values, not the caller's fresh options object.
  const { get, columns } = options;

  const sorted = React.useMemo(
    () => sortRows(rows, sortKey, sortDir, get),
    [rows, sortKey, sortDir, get]
  );

  const announcement = sortAnnouncement(columns, sortKey, sortDir);

  return { sorted, columns, sortKey, sortDir, onSort, announcement };
}
