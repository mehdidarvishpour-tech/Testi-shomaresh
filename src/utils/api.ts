import type {
  ImportItemInput,
  InputSource,
  InventoryItem,
  InventorySession,
  PresenceClient,
  ScanRequestPayload,
  ScanResponsePayload,
  SessionSummary,
  UnknownItem,
  AuditLog,
} from '../types';

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: {
      'Content-Type': 'application/json',
      ...(options?.headers ?? {}),
    },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `خطای سرور (${res.status})`);
  }
  return data as T;
}

export const api = {
  getConfig: () => request<{ appUrl: string }>('/api/config'),

  listSessions: () => request<{ sessions: SessionSummary[] }>('/api/sessions'),

  createSession: (payload: {
    name: string;
    warehouse: string;
    notes?: string;
    createdBy: string;
  }) =>
    request<{ session: InventorySession }>('/api/sessions', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getSession: (id: string) =>
    request<{ session: InventorySession; presence: PresenceClient[] }>(
      `/api/sessions/${encodeURIComponent(id)}`
    ),

  updateSession: (
    id: string,
    payload: {
      name?: string;
      warehouse?: string;
      notes?: string;
      status?: 'active' | 'closed';
      operatorName?: string;
      source?: InputSource;
    }
  ) =>
    request<{ session: InventorySession }>(`/api/sessions/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deleteSession: (id: string) =>
    request<{ ok: boolean }>(`/api/sessions/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  importCatalog: (
    id: string,
    payload: {
      items: ImportItemInput[];
      mode: 'replace' | 'merge';
      operatorName: string;
      fileName: string;
    }
  ) =>
    request<{
      addedCount: number;
      updatedCount: number;
      totalItems: number;
      session: InventorySession;
    }>(`/api/sessions/${encodeURIComponent(id)}/import`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  scanBarcode: (id: string, payload: ScanRequestPayload) =>
    request<ScanResponsePayload>(`/api/sessions/${encodeURIComponent(id)}/scan`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  editItem: (
    sessionId: string,
    itemId: string,
    payload: {
      countedQty?: number;
      note?: string;
      location?: string;
      reason?: string;
      resetCount?: boolean;
      operatorName: string;
      source: InputSource;
    }
  ) =>
    request<{ item: InventoryItem; auditLog: AuditLog }>(
      `/api/sessions/${encodeURIComponent(sessionId)}/items/${encodeURIComponent(itemId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    ),

  editUnknown: (
    sessionId: string,
    unknownId: string,
    payload: {
      qty?: number;
      name?: string;
      note?: string;
      reason?: string;
      operatorName: string;
      source: InputSource;
    }
  ) =>
    request<{ unknownItem: UnknownItem; auditLog: AuditLog }>(
      `/api/sessions/${encodeURIComponent(sessionId)}/unknown/${encodeURIComponent(unknownId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    ),

  promoteUnknown: (
    sessionId: string,
    unknownId: string,
    payload: {
      name: string;
      unit?: string;
      category?: string;
      location?: string;
      systemQty?: number;
      operatorName: string;
    }
  ) =>
    request<{ item: InventoryItem; auditLog: AuditLog }>(
      `/api/sessions/${encodeURIComponent(sessionId)}/unknown/${encodeURIComponent(unknownId)}/promote`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  deleteUnknown: (
    sessionId: string,
    unknownId: string,
    operatorName: string,
    source: InputSource
  ) =>
    request<{ ok: boolean }>(
      `/api/sessions/${encodeURIComponent(sessionId)}/unknown/${encodeURIComponent(unknownId)}`,
      {
        method: 'DELETE',
        body: JSON.stringify({ operatorName, source }),
      }
    ),

  restoreWorkbook: (base64: string) =>
    request<{ ok: boolean; sessionsCount: number; sessions: SessionSummary[] }>(
      '/api/workbook/restore',
      {
        method: 'POST',
        body: JSON.stringify({ base64 }),
      }
    ),

  finalizeUncounted: (sessionId: string, operatorName: string, note?: string) =>
    request<{ updatedCount: number; session: InventorySession }>(
      `/api/sessions/${encodeURIComponent(sessionId)}/finalize-uncounted`,
      {
        method: 'POST',
        body: JSON.stringify({ operatorName, note }),
      }
    ),
};
