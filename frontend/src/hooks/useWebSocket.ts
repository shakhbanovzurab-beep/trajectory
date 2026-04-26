import { useEffect, useRef } from "react";

import { useAppStore } from "@/lib/store";

type Listener = (event: WsEvent) => void;

export interface WsEvent {
  type: string;
  [key: string]: unknown;
}

interface ChannelHandle {
  socket: WebSocket | null;
  reconnectTimer: ReturnType<typeof setTimeout> | null;
  listeners: Set<Listener>;
  closing: boolean;
}

const channel: ChannelHandle = {
  socket: null,
  reconnectTimer: null,
  listeners: new Set(),
  closing: false,
};

const RECONNECT_DELAY_MS = 2000;

function buildUrl(): string {
  const proto = window.location.protocol === "https:" ? "wss" : "ws";
  return `${proto}://${window.location.host}/ws`;
}

function connect(token: string): void {
  if (channel.socket || !token) return;
  channel.closing = false;
  const ws = new WebSocket(buildUrl());
  channel.socket = ws;
  ws.onopen = () => {
    ws.send(JSON.stringify({ type: "auth", token }));
  };
  ws.onmessage = (event) => {
    try {
      const parsed = JSON.parse(event.data) as WsEvent;
      for (const listener of channel.listeners) listener(parsed);
    } catch {
      /* ignore malformed payload */
    }
  };
  ws.onclose = () => {
    channel.socket = null;
    if (channel.closing) return;
    scheduleReconnect();
  };
  ws.onerror = () => {
    ws.close();
  };
}

function scheduleReconnect(): void {
  if (channel.reconnectTimer) return;
  channel.reconnectTimer = setTimeout(() => {
    channel.reconnectTimer = null;
    const token = useAppStore.getState().accessToken;
    if (token) connect(token);
  }, RECONNECT_DELAY_MS);
}

export function disconnectWebSocket(): void {
  channel.closing = true;
  if (channel.reconnectTimer) {
    clearTimeout(channel.reconnectTimer);
    channel.reconnectTimer = null;
  }
  if (channel.socket) {
    channel.socket.close();
    channel.socket = null;
  }
}

export function useWebSocket(listener: Listener): void {
  const token = useAppStore((state) => state.accessToken);
  const listenerRef = useRef(listener);
  listenerRef.current = listener;

  useEffect(() => {
    if (!token) return;
    connect(token);
    const wrapper: Listener = (event) => listenerRef.current(event);
    channel.listeners.add(wrapper);
    return () => {
      channel.listeners.delete(wrapper);
    };
  }, [token]);
}
