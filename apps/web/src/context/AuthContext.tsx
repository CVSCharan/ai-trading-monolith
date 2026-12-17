// ============================================
// AuthContext — session, role, logout
// Wraps the entire app. Fetches /api/auth/session on mount.
// ============================================

import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from '../components/ui/use-toast';
import { resolveApiUrl } from '../lib/api';

export type UserRole = 'SUPER_ADMIN' | 'DEMO';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
}

interface AuthContextValue {
  user: AuthUser | null;
  isLoading: boolean;
  isDemo: boolean;
  isSuperAdmin: boolean;
  refetch: () => void;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [tick, setTick] = useState(0);
  const lastExpiredToastAt = useRef(0);
  const lastSessionCheckAt = useRef(0);

  const refetch = () => setTick((t) => t + 1);

  useEffect(() => {
    const handleExpired = () => {
      setUser((prev) => {
        if (!prev) return null;
        const now = Date.now();
        if (now - lastExpiredToastAt.current > 5_000) {
          lastExpiredToastAt.current = now;
          toast({
            title: 'Session expired',
            description: 'Your session is no longer valid. Please sign in again.',
            variant: 'warning',
          });
        }
        return null;
      });
    };

    window.addEventListener('auth:expired', handleExpired);
    return () => window.removeEventListener('auth:expired', handleExpired);
  }, []);

  useEffect(() => {
    if (!user) return;
    const verifyOnFocus = () => {
      if (document.visibilityState === 'hidden') return;
      const now = Date.now();
      if (now - lastSessionCheckAt.current < 30_000) return;
      lastSessionCheckAt.current = now;
      fetch(resolveApiUrl('/api/auth/session'), { credentials: 'include' })
        .then(async (res) => {
          if (!res.ok) {
            window.dispatchEvent(new CustomEvent('auth:expired'));
            return;
          }
          const data = (await res.json()) as { user?: AuthUser };
          if (!data.user) {
            window.dispatchEvent(new CustomEvent('auth:expired'));
          }
        })
        .catch(() => {
          // Ignore transient network errors on background focus check
        });
    };

    window.addEventListener('focus', verifyOnFocus);
    document.addEventListener('visibilitychange', verifyOnFocus);
    return () => {
      window.removeEventListener('focus', verifyOnFocus);
      document.removeEventListener('visibilitychange', verifyOnFocus);
    };
  }, [user]);

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    fetch(resolveApiUrl('/api/auth/session'), { credentials: 'include' })
      .then(async (res) => {
        if (!cancelled) {
          if (res.ok) {
            const data = await res.json() as { user: AuthUser };
            setUser(data.user ?? null);
          } else {
            setUser(null);
          }
        }
      })
      .catch(() => {
        if (!cancelled) setUser(null);
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => { cancelled = true; };
  }, [tick]);

  const logout = async () => {
    try {
      await fetch(resolveApiUrl('/api/auth/sign-out'), {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
        signal: AbortSignal.timeout(4_000),
      });
    } catch {
      // ignore timeout/network error; still clear local session state
    } finally {
      queryClient.clear();
      setUser(null);
    }
  };

  const value: AuthContextValue = {
    user,
    isLoading,
    isDemo: user?.role === 'DEMO',
    isSuperAdmin: user?.role === 'SUPER_ADMIN',
    refetch,
    logout,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
