import { afterEach, describe, expect, test } from 'bun:test';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { FlashNumber } from '../src/components/ui/flash-number';
import { SortableHeaderCell } from '../src/components/ui/sortable-table';
import { ModeToggle } from '../src/components/ui/mode-toggle';
import { TradingModeProvider } from '../src/context/TradingModeContext';

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

describe('FlashNumber', () => {
  test('renders the formatted value', () => {
    render(<FlashNumber value={100} formatted="₹100.00" />);
    expect(screen.getByText('₹100.00')).toBeTruthy();
  });

  test('flashes up when the value rises', async () => {
    const { rerender } = render(<FlashNumber value={100} formatted="₹100.00" />);
    rerender(<FlashNumber value={120} formatted="₹120.00" />);
    await waitFor(() => {
      expect(screen.getByText('₹120.00').className).toContain('animate-tick-up');
    });
  });

  test('flashes down when the value falls', async () => {
    const { rerender } = render(<FlashNumber value={100} formatted="₹100.00" />);
    rerender(<FlashNumber value={80} formatted="₹80.00" />);
    await waitFor(() => {
      expect(screen.getByText('₹80.00').className).toContain('animate-tick-down');
    });
  });

  test('does not flash when the value is unchanged', async () => {
    const { rerender } = render(<FlashNumber value={100} formatted="₹100.00" />);
    rerender(<FlashNumber value={100} formatted="₹100.00" />);
    const el = screen.getByText('₹100.00');
    expect(el.className).not.toContain('animate-tick-up');
    expect(el.className).not.toContain('animate-tick-down');
  });

  test('null values never flash', async () => {
    const { rerender } = render(<FlashNumber value={null} formatted="—" />);
    rerender(<FlashNumber value={50} formatted="₹50.00" />);
    await waitFor(() => {
      expect(screen.getByText('₹50.00').className).not.toContain('animate-tick-up');
    });
  });
});

describe('SortableHeaderCell', () => {
  const column = { key: 'pnl' as const, label: 'Net P&L', numeric: true };

  test('marks an unsorted column with aria-sort none', () => {
    render(
      <table>
        <thead>
          <tr>
            <SortableHeaderCell column={column} sortKey={null} onSort={() => {}} />
          </tr>
        </thead>
      </table>,
    );
    expect(screen.getByRole('columnheader').getAttribute('aria-sort')).toBe('none');
  });

  test('announces ascending and descending states', () => {
    const { rerender } = render(
      <table>
        <thead>
          <tr>
            <SortableHeaderCell column={column} sortKey="pnl" sortDir="asc" onSort={() => {}} />
          </tr>
        </thead>
      </table>,
    );
    expect(screen.getByRole('columnheader').getAttribute('aria-sort')).toBe('ascending');

    rerender(
      <table>
        <thead>
          <tr>
            <SortableHeaderCell column={column} sortKey="pnl" sortDir="desc" onSort={() => {}} />
          </tr>
        </thead>
      </table>,
    );
    expect(screen.getByRole('columnheader').getAttribute('aria-sort')).toBe('descending');
  });

  test('clicking the header button requests a sort for its column', () => {
    let requested: string | null = null;
    render(
      <table>
        <thead>
          <tr>
            <SortableHeaderCell column={column} sortKey={null} onSort={(k) => (requested = k)} />
          </tr>
        </thead>
      </table>,
    );
    fireEvent.click(screen.getByRole('button'));
    expect(requested).toBe('pnl');
  });
});

describe('ModeToggle', () => {
  test('switches the global mode on click', () => {
    render(
      <TradingModeProvider>
        <ModeToggle />
      </TradingModeProvider>,
    );
    const paper = screen.getByRole('button', { name: 'PAPER' });
    const live = screen.getByRole('button', { name: 'LIVE' });

    expect(paper.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(live);
    expect(live.getAttribute('aria-pressed')).toBe('true');
    expect(paper.getAttribute('aria-pressed')).toBe('false');
    expect(window.localStorage.getItem('groww-trading:trading-mode')).toBe('live');
  });
});
