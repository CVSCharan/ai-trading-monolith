import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useWebSocket } from './useWebSocket';
import { fetchJson } from '../lib/api';

export type EngineOperationalStatus = 'HEALTHY' | 'DEGRADED' | 'OFFLINE';

export interface EngineHealthDto {
  status: EngineOperationalStatus;
  circuitBreakerActive: boolean;
  ageSeconds: number;
  hostId: string | null;
  lastCheck: string | null;
  activeSessions?: number;
  metrics?: Record<string, unknown>;
}

export function useEngineCircuitBreaker() {
  // Real-time WebSocket updates on 'engine_status'
  const { events, connected: wsConnected } = useWebSocket(['engine_status']);
  const latestWsStatus = useMemo(() => {
    const ev = events.find((e) => e.channel === 'engine_status');
    return ev?.data as EngineHealthDto | undefined;
  }, [events]);

  // REST fallback polling every 10 seconds
  const { data: polledData, isLoading } = useQuery<EngineHealthDto>({
    queryKey: ['engine-health-status'],
    queryFn: () => fetchJson<EngineHealthDto>('/api/engine/health', { credentials: 'include' }),
    refetchInterval: 10_000,
    retry: false,
  });

  // Prefer WebSocket if present and fresh, fallback to polled REST
  const state: EngineHealthDto = latestWsStatus ?? polledData ?? {
    status: 'OFFLINE',
    circuitBreakerActive: true,
    ageSeconds: 9999,
    hostId: null,
    lastCheck: null,
  };

  const status = state.status ?? 'OFFLINE';
  const isOffline = status === 'OFFLINE';
  const isDegraded = status === 'DEGRADED';
  const isHealthy = status === 'HEALTHY';
  const circuitBreakerActive = Boolean(state.circuitBreakerActive || isOffline);

  return {
    status,
    isOffline,
    isDegraded,
    isHealthy,
    circuitBreakerActive,
    ageSeconds: state.ageSeconds ?? 0,
    hostId: state.hostId,
    lastCheck: state.lastCheck,
    isLoading: isLoading && !latestWsStatus,
    wsConnected,
  };
}
