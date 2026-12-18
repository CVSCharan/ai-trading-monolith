import { describe, expect, test } from 'bun:test';
import { nextSortState, sortAnnouncement, sortRows, type SortableColumn } from '../src/components/ui/sortable-table';

interface Row {
  id: string;
  pnl: number | null;
  symbol: string;
}

const rows: Row[] = [
  { id: 'a', pnl: 120, symbol: 'NIFTY' },
  { id: 'b', pnl: null, symbol: 'BANKNIFTY' },
  { id: 'c', pnl: -50, symbol: 'FINNIFTY' },
  { id: 'd', pnl: 40, symbol: 'SENSEX' },
];

const get = (row: Row, key: 'pnl' | 'symbol'): number | string | null =>
  key === 'pnl' ? row.pnl : row.symbol;

describe('sortRows', () => {
  test('returns the original array when no sort key is active', () => {
    expect(sortRows(rows, null, 'asc', get)).toBe(rows);
  });

  test('sorts numbers ascending and descending', () => {
    expect(sortRows(rows, 'pnl', 'asc', get).map((r) => r.id)).toEqual(['c', 'd', 'a', 'b']);
    expect(sortRows(rows, 'pnl', 'desc', get).map((r) => r.id)).toEqual(['a', 'd', 'c', 'b']);
  });

  test('keeps nullish values at the bottom in both directions', () => {
    for (const dir of ['asc', 'desc'] as const) {
      const sorted = sortRows(rows, 'pnl', dir, get);
      expect(sorted[sorted.length - 1]!.id).toBe('b');
    }
  });

  test('sorts strings locale-aware', () => {
    expect(sortRows(rows, 'symbol', 'asc', get).map((r) => r.symbol)).toEqual([
      'BANKNIFTY',
      'FINNIFTY',
      'NIFTY',
      'SENSEX',
    ]);
  });

  test('does not mutate the input array', () => {
    const before = rows.map((r) => r.id);
    sortRows(rows, 'pnl', 'asc', get);
    expect(rows.map((r) => r.id)).toEqual(before);
  });
});

describe('nextSortState', () => {
  test('new column starts ascending', () => {
    expect(nextSortState<'pnl' | 'symbol'>({ sortKey: null, sortDir: 'asc' }, 'pnl')).toEqual({
      sortKey: 'pnl',
      sortDir: 'asc',
    });
  });

  test('same column toggles direction', () => {
    expect(nextSortState<'pnl' | 'symbol'>({ sortKey: 'pnl', sortDir: 'asc' }, 'pnl')).toEqual({
      sortKey: 'pnl',
      sortDir: 'desc',
    });
    expect(nextSortState<'pnl' | 'symbol'>({ sortKey: 'pnl', sortDir: 'desc' }, 'pnl')).toEqual({
      sortKey: 'pnl',
      sortDir: 'asc',
    });
  });

  test('different column resets to ascending', () => {
    expect(nextSortState<'pnl' | 'symbol'>({ sortKey: 'pnl', sortDir: 'desc' }, 'symbol')).toEqual({
      sortKey: 'symbol',
      sortDir: 'asc',
    });
  });
});

describe('sortAnnouncement', () => {
  const columns: SortableColumn<'pnl' | 'symbol'>[] = [
    { key: 'pnl', label: 'Net P&L' },
    { key: 'symbol', label: 'Contract' },
  ];

  test('is empty without an active sort', () => {
    expect(sortAnnouncement(columns, null, 'asc')).toBe('');
  });

  test('names the column label and direction', () => {
    expect(sortAnnouncement(columns, 'pnl', 'desc')).toBe('Sorted by Net P&L desc');
  });

  test('falls back to the key when the column is unknown', () => {
    expect(sortAnnouncement([], 'symbol', 'asc')).toBe('Sorted by symbol asc');
  });
});
