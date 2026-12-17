// ============================================
// EffectsPreferenceContext — Three.js / motion loading policy (UX-05)
//
// Production-grade loading policy for the decorative Three.js backdrop:
//  - The heavy `three` chunk is ONLY fetched when the user actually wants it.
//    Consumers gate `<Suspense><QuantFieldCanvas/></Suspense>` behind
//    `threeEnabled`, so disabling the effect means the ~600kB module graph is
//    never requested at all (keeps login/boot bundle and first paint lean).
//  - Preference persists to `localStorage` and syncs across tabs via
//    `storage` events, so the UI never flashes between themes/panes.
//  - Default honours the OS `prefers-reduced-motion` signal the first time,
//    a UX-05 / a11y requirement (web.dev/reduced-motion).
// ============================================

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

const STORAGE_KEY = "groww-trading:effects:threeEnabled";
const DENSITY_KEY = "groww-trading:ui:compactDensity";

interface EffectsPreferenceContextValue {
  /** User-facing master switch: gate the Three.js chunk entirely. */
  threeEnabled: boolean;
  setThreeEnabled: (enabled: boolean) => void;
  /** Compact density mode for high-density desks (tighter tables/cards). */
  compactDensity: boolean;
  setCompactDensity: (enabled: boolean) => void;
}

const EffectsPreferenceContext =
  createContext<EffectsPreferenceContextValue | null>(null);

/** Read the persisted preference; default to the OS reduced-motion signal. */
function readPersisted(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw !== null) return raw === "1";
  } catch {
    // localStorage unavailable (private mode / storage disabled) -> fall through
  }
  // First visit: prefer a calm default unless the user's OS asked for motion.
  const prefersReduced =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  // Also default off on metered connections / low-memory devices where a
  // WebGL backdrop is pure cost with no informational value.
  const nav = window.navigator as Navigator & {
    deviceMemory?: number;
    connection?: { saveData?: boolean };
  };
  const lowMemory =
    typeof nav.deviceMemory === "number" && nav.deviceMemory <= 2;
  const saveData = nav.connection?.saveData === true;
  return !prefersReduced && !lowMemory && !saveData;
}

export function EffectsPreferenceProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [threeEnabled, setThreeEnabledState] = useState<boolean>(readPersisted);
  const [compactDensity, setCompactDensityState] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    try {
      return window.localStorage.getItem(DENSITY_KEY) === "1";
    } catch {
      return false;
    }
  });

  // Keep other tabs in sync so the same preference applies everywhere.
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY) {
        setThreeEnabledState(event.newValue === "1");
      } else if (event.key === DENSITY_KEY) {
        setCompactDensityState(event.newValue === "1");
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  // Respect a live OS reduced-motion change unless the user set an explicit choice.
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const mql = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = (event: MediaQueryListEvent) => {
      let explicit = false;
      try {
        explicit = window.localStorage.getItem(STORAGE_KEY) !== null;
      } catch {
        explicit = false;
      }
      if (!explicit) setThreeEnabledState(!event.matches);
    };
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, []);

  const setThreeEnabled = useCallback((enabled: boolean) => {
    setThreeEnabledState(enabled);
    try {
      window.localStorage.setItem(STORAGE_KEY, enabled ? "1" : "0");
    } catch {
      // Non-fatal: preference just won't persist for this session.
    }
  }, []);

  const setCompactDensity = useCallback((enabled: boolean) => {
    setCompactDensityState(enabled);
    try {
      window.localStorage.setItem(DENSITY_KEY, enabled ? "1" : "0");
    } catch {
      // Non-fatal: preference just won't persist for this session.
    }
  }, []);

  const value = useMemo<EffectsPreferenceContextValue>(
    () => ({ threeEnabled, setThreeEnabled, compactDensity, setCompactDensity }),
    [threeEnabled, setThreeEnabled, compactDensity, setCompactDensity],
  );

  return (
    <EffectsPreferenceContext.Provider value={value}>
      {children}
    </EffectsPreferenceContext.Provider>
  );
}

export function useThreeEffects(): EffectsPreferenceContextValue {
  const ctx = useContext(EffectsPreferenceContext);
  if (!ctx) {
    throw new Error(
      "useThreeEffects must be used within an <EffectsPreferenceProvider>",
    );
  }
  return ctx;
}
