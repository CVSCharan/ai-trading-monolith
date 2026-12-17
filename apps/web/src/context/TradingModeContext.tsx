// ============================================
// TradingModeContext (UX-06) — global PAPER/LIVE mode
// One source of truth so the Dashboard and Desk always agree on
// which books are being displayed; persisted to localStorage.
// ============================================

import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';

export type TradingMode = 'paper' | 'live';

const STORAGE_KEY = 'groww-trading:trading-mode';

interface TradingModeContextValue {
  mode: TradingMode;
  setMode: (mode: TradingMode) => void;
}

const TradingModeContext = createContext<TradingModeContextValue | null>(null);

function readPersisted(): TradingMode {
  if (typeof window === 'undefined') return 'paper';
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === 'live') return 'live';
  } catch {
    // storage unavailable -> fall back to the safe default
  }
  return 'paper';
}

export function TradingModeProvider({ children }: { children: React.ReactNode }) {
  const [mode, setModeState] = useState<TradingMode>(readPersisted);

  const setMode = useCallback((next: TradingMode) => {
    setModeState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // non-fatal: mode simply won't persist
    }
  }, []);

  const value = useMemo<TradingModeContextValue>(() => ({ mode, setMode }), [mode, setMode]);

  return <TradingModeContext.Provider value={value}>{children}</TradingModeContext.Provider>;
}

export function useTradingMode(): TradingModeContextValue {
  const ctx = useContext(TradingModeContext);
  if (!ctx) {
    throw new Error('useTradingMode must be used within a <TradingModeProvider>');
  }
  return ctx;
}
