import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  InputSource,
  InventorySession,
  PendingOfflineScan,
  PresenceClient,
  ScanRequestPayload,
  ScanResponsePayload,
  ServerWsEvent,
  SessionSummary,
} from '../types';
import { api } from '../utils/api';
import { getOrCreateDeviceId } from '../utils/format';

const OFFLINE_QUEUE_KEY = 'shomargar_offline_scans_v1';

function readOfflineQueue(): PendingOfflineScan[] {
  try {
    const raw = localStorage.getItem(OFFLINE_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeOfflineQueue(queue: PendingOfflineScan[]): void {
  try {
    localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(queue));
  } catch {
    // ignore storage errors
  }
}

interface UseLiveSessionOptions {
  sessionId: string | null;
  role: InputSource;
  operatorName: string;
}

export function useLiveSession({ sessionId, role, operatorName }: UseLiveSessionOptions) {
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [session, setSession] = useState<InventorySession | null>(null);
  const [presence, setPresence] = useState<PresenceClient[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [recentFlashIds, setRecentFlashIds] = useState<Record<string, number>>({});
  const [offlineQueue, setOfflineQueue] = useState<PendingOfflineScan[]>(() => readOfflineQueue());
  const wsRef = useRef<WebSocket | null>(null);
  const deviceIdRef = useRef<string>(getOrCreateDeviceId(role));
  const flushingRef = useRef(false);

  const flashId = useCallback((id: string) => {
    const stamp = Date.now();
    setRecentFlashIds((prev) => ({ ...prev, [id]: stamp }));
    setTimeout(() => {
      setRecentFlashIds((prev) => {
        if (prev[id] !== stamp) return prev;
        const copy = { ...prev };
        delete copy[id];
        return copy;
      });
    }, 2000);
  }, []);

  const refreshSessions = useCallback(async () => {
    try {
      const res = await api.listSessions();
      setSessions(res.sessions);
      return res.sessions;
    } catch (err) {
      console.error('Failed to load sessions:', err);
      return [];
    }
  }, []);

  const refreshActiveSession = useCallback(async (targetId: string) => {
    try {
      const res = await api.getSession(targetId);
      setSession(res.session);
      setPresence(res.presence);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در دریافت اطلاعات پرونده');
      setSession(null);
    } finally {
      setLoading(false);
    }
  }, []);

  // Initial load of sessions
  useEffect(() => {
    let active = true;
    void (async () => {
      const list = await refreshSessions();
      if (!active) return;
      if (!sessionId && list.length === 0) {
        setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [refreshSessions, sessionId]);

  // Fetch active session when ID changes
  useEffect(() => {
    if (!sessionId) {
      setSession(null);
      setPresence([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    void refreshActiveSession(sessionId);
  }, [sessionId, refreshActiveSession]);

  // WebSocket live connection with automatic reconnect + state resync
  useEffect(() => {
    if (!sessionId) {
      setWsConnected(false);
      return;
    }

    let cancelled = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let attempt = 0;

    const connect = () => {
      if (cancelled) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const params = new URLSearchParams({
        sessionId,
        role,
        name: operatorName,
        deviceId: deviceIdRef.current,
      });
      const socket = new WebSocket(`${protocol}//${window.location.host}/ws?${params.toString()}`);
      wsRef.current = socket;

      socket.onopen = () => {
        if (cancelled) return;
        setWsConnected(true);
        if (attempt > 0) {
          void refreshActiveSession(sessionId);
          void refreshSessions();
        }
        attempt = 0;
      };

      socket.onmessage = (event) => {
        if (cancelled) return;
        try {
          const msg = JSON.parse(String(event.data)) as ServerWsEvent;
          if (msg.type === 'sessions:changed') {
            void refreshSessions();
            return;
          }
          if (msg.sessionId !== sessionId) return;

          if (msg.type === 'sync:init' || msg.type === 'presence:update') {
            setPresence(msg.presence);
          } else if (msg.type === 'session:updated') {
            setSession((prev) => (prev ? { ...prev, ...msg.session } : prev));
            void refreshSessions();
          } else if (msg.type === 'catalog:imported') {
            setSession((prev) =>
              prev
                ? {
                    ...prev,
                    ...msg.summary,
                    items: msg.items,
                    auditLogs: [msg.auditLog, ...prev.auditLogs.filter((l) => l.id !== msg.auditLog.id)],
                  }
                : prev
            );
            void refreshSessions();
          } else if (msg.type === 'item:updated') {
            setSession((prev) => {
              if (!prev) return prev;
              const exists = prev.items.some((i) => i.id === msg.item.id);
              const nextItems = exists
                ? prev.items.map((i) => (i.id === msg.item.id ? msg.item : i))
                : [msg.item, ...prev.items];
              const nextLogs = prev.auditLogs.some((l) => l.id === msg.auditLog.id)
                ? prev.auditLogs
                : [msg.auditLog, ...prev.auditLogs];
              return { ...prev, ...msg.summary, items: nextItems, auditLogs: nextLogs };
            });
            flashId(msg.item.id);
          } else if (msg.type === 'unknown:updated') {
            setSession((prev) => {
              if (!prev) return prev;
              const exists = prev.unknownItems.some((u) => u.id === msg.unknownItem.id);
              const nextUnknown = exists
                ? prev.unknownItems.map((u) => (u.id === msg.unknownItem.id ? msg.unknownItem : u))
                : [msg.unknownItem, ...prev.unknownItems];
              const nextLogs = prev.auditLogs.some((l) => l.id === msg.auditLog.id)
                ? prev.auditLogs
                : [msg.auditLog, ...prev.auditLogs];
              return { ...prev, ...msg.summary, unknownItems: nextUnknown, auditLogs: nextLogs };
            });
            flashId(msg.unknownItem.id);
          } else if (msg.type === 'unknown:deleted') {
            setSession((prev) => {
              if (!prev) return prev;
              const nextLogs = prev.auditLogs.some((l) => l.id === msg.auditLog.id)
                ? prev.auditLogs
                : [msg.auditLog, ...prev.auditLogs];
              return {
                ...prev,
                ...msg.summary,
                unknownItems: prev.unknownItems.filter((u) => u.id !== msg.unknownId),
                auditLogs: nextLogs,
              };
            });
          } else if (msg.type === 'unknown:promoted') {
            setSession((prev) => {
              if (!prev) return prev;
              const nextItems = prev.items.some((i) => i.id === msg.item.id)
                ? prev.items.map((i) => (i.id === msg.item.id ? msg.item : i))
                : [msg.item, ...prev.items];
              const nextLogs = prev.auditLogs.some((l) => l.id === msg.auditLog.id)
                ? prev.auditLogs
                : [msg.auditLog, ...prev.auditLogs];
              return {
                ...prev,
                ...msg.summary,
                items: nextItems,
                unknownItems: prev.unknownItems.filter((u) => u.id !== msg.unknownId),
                auditLogs: nextLogs,
              };
            });
            flashId(msg.item.id);
          }
        } catch {
          // ignore malformed messages
        }
      };

      socket.onclose = () => {
        if (cancelled) return;
        setWsConnected(false);
        attempt += 1;
        const delay = Math.min(8000, 1000 * Math.pow(1.4, attempt));
        reconnectTimer = setTimeout(connect, delay);
      };

      socket.onerror = () => {
        socket.close();
      };
    };

    connect();

    return () => {
      cancelled = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [sessionId, role, operatorName, flashId, refreshActiveSession, refreshSessions]);

  // Keep presence name synced when operator edits their name
  useEffect(() => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'presence:rename', name: operatorName }));
    }
  }, [operatorName]);

  // Flush queued offline scans when online
  const flushOfflineQueue = useCallback(async () => {
    if (flushingRef.current) return;
    const current = readOfflineQueue();
    if (current.length === 0) return;
    flushingRef.current = true;
    const remaining: PendingOfflineScan[] = [];
    for (const scan of current) {
      try {
        await api.scanBarcode(scan.sessionId, {
          clientTxId: scan.clientTxId,
          barcode: scan.barcode,
          mode: scan.mode,
          qty: scan.qty,
          source: scan.source,
          operatorName: scan.operatorName,
          deviceId: scan.deviceId,
          note: scan.note,
          unknownName: scan.unknownName,
          reason: scan.reason,
        });
      } catch (err) {
        // Keep in queue only on network failures
        if (err instanceof TypeError || !navigator.onLine) {
          remaining.push(scan);
        }
      }
    }
    writeOfflineQueue(remaining);
    setOfflineQueue(remaining);
    flushingRef.current = false;
    if (sessionId && current.length !== remaining.length) {
      void refreshActiveSession(sessionId);
    }
  }, [sessionId, refreshActiveSession]);

  useEffect(() => {
    if (wsConnected) {
      void flushOfflineQueue();
    }
    const onOnline = () => void flushOfflineQueue();
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [wsConnected, flushOfflineQueue]);

  // Submit scan with automatic offline queuing on network failure
  const submitScan = useCallback(
    async (
      targetSessionId: string,
      payload: Omit<ScanRequestPayload, 'deviceId'>
    ): Promise<ScanResponsePayload & { queuedOffline?: boolean }> => {
      const fullPayload: ScanRequestPayload = {
        ...payload,
        deviceId: deviceIdRef.current,
      };
      if (!navigator.onLine) {
        const queued: PendingOfflineScan = {
          ...fullPayload,
          sessionId: targetSessionId,
          queuedAt: new Date().toISOString(),
        };
        const next = [...readOfflineQueue(), queued];
        writeOfflineQueue(next);
        setOfflineQueue(next);
        return { matched: false, queuedOffline: true };
      }
      try {
        return await api.scanBarcode(targetSessionId, fullPayload);
      } catch (err) {
        if (err instanceof TypeError) {
          const queued: PendingOfflineScan = {
            ...fullPayload,
            sessionId: targetSessionId,
            queuedAt: new Date().toISOString(),
          };
          const next = [...readOfflineQueue(), queued];
          writeOfflineQueue(next);
          setOfflineQueue(next);
          return { matched: false, queuedOffline: true };
        }
        throw err;
      }
    },
    []
  );

  return {
    sessions,
    session,
    presence,
    loading,
    error,
    wsConnected,
    recentFlashIds,
    offlineQueue,
    deviceId: deviceIdRef.current,
    refreshSessions,
    refreshActiveSession,
    submitScan,
    flushOfflineQueue,
  };
}
