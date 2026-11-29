import { useSharedWebSocket, type WsEvent } from '../context/WebSocketContext';

export type { WsEvent };

export function useWebSocket(channels: string[]) {
  return useSharedWebSocket(channels);
}
