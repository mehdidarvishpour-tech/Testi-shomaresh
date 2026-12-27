export type SessionStatus = 'active' | 'closed';
export type InputSource = 'mobile' | 'desktop';
export type AuditAction =
  | 'session_created'
  | 'session_updated'
  | 'catalog_imported'
  | 'scan_add'
  | 'scan_set'
  | 'count_edited'
  | 'unknown_created'
  | 'unknown_updated'
  | 'unknown_deleted'
  | 'unknown_promoted';

export interface InventoryItem {
  id: string;
  barcode: string;
  sku: string;
  name: string;
  unit: string;
  category: string;
  location: string;
  systemQty: number;
  countedQty: number;
  isCounted: boolean;
  scanCount: number;
  lastCountedAt: string | null;
  lastSource: InputSource | null;
  lastOperator: string | null;
  note: string;
}

export interface UnknownItem {
  id: string;
  barcode: string;
  name: string;
  qty: number;
  note: string;
  createdAt: string;
  updatedAt: string;
  lastSource: InputSource;
  lastOperator: string;
  scanCount: number;
}

export interface AuditLog {
  id: string;
  timestamp: string;
  action: AuditAction;
  itemId?: string;
  unknownId?: string;
  barcode?: string;
  itemName?: string;
  previousQty?: number;
  newQty?: number;
  delta?: number;
  previousNote?: string;
  newNote?: string;
  source: InputSource;
  operatorName: string;
  deviceId?: string;
  reason?: string;
  summary: string;
}

export interface SessionSummary {
  id: string;
  name: string;
  warehouse: string;
  notes: string;
  status: SessionStatus;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
  totalItems: number;
  countedItems: number;
  uncountedItems: number;
  matchedItems: number;
  varianceItems: number;
  unknownItemsCount: number;
  totalSystemQty: number;
  totalCountedQty: number;
  totalUnknownQty: number;
  netVariance: number;
  connectedDevices: number;
}

export interface InventorySession extends SessionSummary {
  items: InventoryItem[];
  unknownItems: UnknownItem[];
  auditLogs: AuditLog[];
}

export interface PresenceClient {
  deviceId: string;
  name: string;
  role: InputSource;
  connectedAt: string;
}

export interface ScanRequestPayload {
  clientTxId: string;
  barcode: string;
  mode: 'add' | 'set';
  qty: number;
  source: InputSource;
  operatorName: string;
  deviceId?: string;
  note?: string;
  unknownName?: string;
  reason?: string;
}

export interface ScanResponsePayload {
  matched: boolean;
  deduplicated?: boolean;
  item?: InventoryItem;
  unknownItem?: UnknownItem;
  auditLog?: AuditLog;
}

export interface ImportItemInput {
  barcode: string;
  sku?: string;
  name: string;
  unit?: string;
  category?: string;
  location?: string;
  systemQty: number;
}

export interface PendingOfflineScan extends ScanRequestPayload {
  sessionId: string;
  queuedAt: string;
}

export type ServerWsEvent =
  | { type: 'sync:init'; sessionId: string; presence: PresenceClient[] }
  | { type: 'presence:update'; sessionId: string; presence: PresenceClient[] }
  | { type: 'sessions:changed' }
  | { type: 'session:updated'; sessionId: string; session: SessionSummary }
  | { type: 'catalog:imported'; sessionId: string; items: InventoryItem[]; summary: SessionSummary; auditLog: AuditLog }
  | { type: 'item:updated'; sessionId: string; item: InventoryItem; summary: SessionSummary; auditLog: AuditLog }
  | { type: 'unknown:updated'; sessionId: string; unknownItem: UnknownItem; summary: SessionSummary; auditLog: AuditLog }
  | { type: 'unknown:deleted'; sessionId: string; unknownId: string; summary: SessionSummary; auditLog: AuditLog }
  | { type: 'unknown:promoted'; sessionId: string; unknownId: string; item: InventoryItem; summary: SessionSummary; auditLog: AuditLog };
