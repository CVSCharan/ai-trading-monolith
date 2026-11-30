import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

export interface WsEvent {
  channel: string;
  data: unknown;
  timestamp: string;
}

interface WebSocketContextValue {
  connected: boolean;
  events: WsEvent[];
  subscribeChannels: (channels: string[]) => () => void;
}

const WebSocketContext = createContext<WebSocketContextValue | null>(null);

export function WebSocketProvider({ children }: { children: React.ReactNode }) {
  const [connected, setConnected] = useState(false);
  const [events, setEvents] = useState<WsEvent[]>([]);
  const wsRef = useRef<WebSocket | null>(null);
  const refCountsRef = useRef<Map<string, number>>(new Map());

  useEffect(() => {
    let cancelled = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let delay = 1000;

    function connect() {
      if (cancelled) return;
      let wsBase = '';
      const customWsUrl = import.meta.env.VITE_WS_URL;
      const customApiUrl = import.meta.env.VITE_API_URL;

      if (customWsUrl) {
        wsBase = customWsUrl.replace(/\/+$/, '');
      } else if (customApiUrl) {
        try {
          const parsed = new URL(customApiUrl, window.location.href);
          const proto = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
          wsBase = `${proto}//${parsed.host}`;
        } catch {
          const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
          wsBase = `${protocol}//${window.location.host}`;
        }
      } else {
        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        wsBase = `${protocol}//${window.location.host}`;
      }

      const url = `${wsBase}/api/market/ws`;
      const ws = new WebSocket(url);
      wsRef.current = ws;

      ws.onopen = () => {
        setConnected(true);
        delay = 1000;
        const activeChannels = Array.from(refCountsRef.current.keys());
        if (activeChannels.length > 0) {
          ws.send(JSON.stringify({ action: 'subscribe', channels: activeChannels }));
        }
      };

      ws.onmessage = (evt) => {
        try {
          const parsed = JSON.parse(String(evt.data)) as WsEvent;
          if (parsed.channel) {
            setEvents((prev) => [parsed, ...prev].slice(0, 80));
          }
        } catch {
          // Ignore non-event ack frames
        }
      };

      ws.onclose = () => {
        setConnected(false);
        if (!cancelled) {
          reconnectTimer = setTimeout(() => {
            delay = Math.min(30_000, delay * 2);
            connect();
          }, delay);
        }
      };
    }

    connect();

    return () => {
      cancelled = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, []);

  const subscribeChannels = useCallback((channels: string[]) => {
    const newlyAdded: string[] = [];
    for (const ch of channels) {
      const prev = refCountsRef.current.get(ch) ?? 0;
      refCountsRef.current.set(ch, prev + 1);
      if (prev === 0) newlyAdded.push(ch);
    }

    if (newlyAdded.length > 0 && wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ action: 'subscribe', channels: newlyAdded }));
    }

    return () => {
      for (const ch of channels) {
        const prev = refCountsRef.current.get(ch) ?? 0;
        if (prev <= 1) {
          refCountsRef.current.delete(ch);
        } else {
          refCountsRef.current.set(ch, prev - 1);
        }
      }
    };
  }, []);

  const value = useMemo<WebSocketContextValue>(
    () => ({ connected, events, subscribeChannels }),
    [connected, events, subscribeChannels]
  );

  return <WebSocketContext.Provider value={value}>{children}</WebSocketContext.Provider>;
}

export function useSharedWebSocket(channels: string[]) {
  const ctx = useContext(WebSocketContext);
  const channelsKey = channels.join(',');
  const stableChannels = useMemo(
    () => (channelsKey ? channelsKey.split(',') : []),
    [channelsKey]
  );

  useEffect(() => {
    if (!ctx || stableChannels.length === 0) return;
    return ctx.subscribeChannels(stableChannels);
  }, [ctx, stableChannels]);

  return useMemo(() => {
    if (!ctx) {
      return { connected: false, events: [] as WsEvent[], lastEvent: null as WsEvent | null };
    }
    const channelSet = new Set(stableChannels);
    const filtered = stableChannels.length === 0
      ? ctx.events
      : ctx.events.filter((e) => channelSet.has(e.channel));
    return {
      connected: ctx.connected,
      events: filtered,
      lastEvent: filtered[0] ?? null,
    };
  }, [ctx, stableChannels]);
}
