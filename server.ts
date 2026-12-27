import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocket, WebSocketServer } from 'ws';
import * as XLSX from 'xlsx';
import type {
  AuditAction,
  AuditLog,
  ImportItemInput,
  InputSource,
  InventoryItem,
  InventorySession,
  PresenceClient,
  ServerWsEvent,
  SessionSummary,
  UnknownItem,
} from './src/types.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = path.resolve(__dirname, 'data');
const STORE_PATH = path.resolve(DATA_DIR, 'inventory_data.xlsx');
const LEGACY_JSON_PATH = path.resolve(DATA_DIR, 'inventory_store.json');

// Defensive path confinement check
if (!STORE_PATH.startsWith(DATA_DIR + path.sep)) {
  throw new Error('Invalid Excel store path configuration.');
}

interface StoredSession {
  id: string;
  name: string;
  warehouse: string;
  notes: string;
  status: 'active' | 'closed';
  createdAt: string;
  updatedAt: string;
  createdBy: string;
  items: InventoryItem[];
  unknownItems: UnknownItem[];
  auditLogs: AuditLog[];
  processedTxIds: string[];
}

interface StoreShape {
  version: number;
  sessions: StoredSession[];
}

const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';

function normalizeDigits(value: string): string {
  return value
    .replace(/[۰-۹]/g, (d) => String(PERSIAN_DIGITS.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String(ARABIC_DIGITS.indexOf(d)));
}

function normalizeBarcode(value: unknown): string {
  return normalizeDigits(String(value ?? '')).trim().replace(/\s+/g, '').slice(0, 80);
}

function cleanStr(value: unknown, maxLen: number): string {
  return String(value ?? '').trim().slice(0, maxLen);
}

function cleanNumber(value: unknown, min = 0, max = 10_000_000, fallback = 0): number {
  const raw = typeof value === 'string' ? normalizeDigits(value).replace(/[,٬،\s]/g, '') : value;
  const num = Number(raw);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.round(num * 1000) / 1000));
}

function cleanSource(value: unknown): InputSource {
  return value === 'mobile' ? 'mobile' : 'desktop';
}

function genId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function buildSeedStore(): StoreShape {
  const now = new Date();
  const ago = (minutes: number) => new Date(now.getTime() - minutes * 60_000).toISOString();

  const items: InventoryItem[] = [
    { id: 'itm-01', barcode: '6260123450012', sku: 'TRJ-101', name: 'برنج هاشمی درجه یک ۱۰ کیلویی', unit: 'کیسه', category: 'خواربار', location: 'A-01', systemQty: 24, countedQty: 24, isCounted: true, scanCount: 3, lastCountedAt: ago(18), lastSource: 'mobile', lastOperator: 'علی رضایی', note: '' },
    { id: 'itm-02', barcode: '6260123450029', sku: 'TRJ-102', name: 'روغن مایع آفتابگردان ۱.۸ لیتری', unit: 'بطری', category: 'روغن', location: 'A-02', systemQty: 40, countedQty: 38, isCounted: true, scanCount: 4, lastCountedAt: ago(14), lastSource: 'mobile', lastOperator: 'علی رضایی', note: '۲ عدد آسیب‌دیده در قفسه عقب' },
    { id: 'itm-03', barcode: '6260123450036', sku: 'TRJ-103', name: 'چای سیاه ممتاز ۵۰۰ گرمی', unit: 'بسته', category: 'نوشیدنی', location: 'B-01', systemQty: 32, countedQty: 35, isCounted: true, scanCount: 2, lastCountedAt: ago(10), lastSource: 'desktop', lastOperator: 'مدیر انبار', note: 'اصلاح پس از بازشماری کارتن بالایی' },
    { id: 'itm-04', barcode: '6260123450043', sku: 'TRJ-104', name: 'شکر سفید بسته ۱ کیلویی', unit: 'بسته', category: 'خواربار', location: 'A-03', systemQty: 55, countedQty: 55, isCounted: true, scanCount: 2, lastCountedAt: ago(25), lastSource: 'mobile', lastOperator: 'سارا محمدی', note: '' },
    { id: 'itm-05', barcode: '6260123450050', sku: 'TRJ-105', name: 'رب گوجه‌فرنگی قوطی ۸۰۰ گرمی', unit: 'قوطی', category: 'کنسرو', location: 'C-01', systemQty: 48, countedQty: 0, isCounted: false, scanCount: 0, lastCountedAt: null, lastSource: null, lastOperator: null, note: '' },
    { id: 'itm-06', barcode: '6260123450067', sku: 'TRJ-106', name: 'ماکارونی رشته‌ای ۵۰۰ گرمی', unit: 'بسته', category: 'خواربار', location: 'C-02', systemQty: 60, countedQty: 59, isCounted: true, scanCount: 5, lastCountedAt: ago(8), lastSource: 'mobile', lastOperator: 'سارا محمدی', note: '' },
    { id: 'itm-07', barcode: '6260123450074', sku: 'TRJ-107', name: 'شیر کم‌چرب استریل ۱ لیتری', unit: 'پاکت', category: 'لبنیات', location: 'D-01', systemQty: 36, countedQty: 0, isCounted: false, scanCount: 0, lastCountedAt: null, lastSource: null, lastOperator: null, note: '' },
    { id: 'itm-08', barcode: '6260123450081', sku: 'TRJ-108', name: 'مایع ظرفشویی لیمویی ۷۵۰ میلی‌لیتری', unit: 'بطری', category: 'شوینده', location: 'E-01', systemQty: 28, countedQty: 28, isCounted: true, scanCount: 1, lastCountedAt: ago(32), lastSource: 'mobile', lastOperator: 'علی رضایی', note: '' },
    { id: 'itm-09', barcode: '6260123450098', sku: 'TRJ-109', name: 'پودر لباسشویی ماشینی ۵۰۰ گرمی', unit: 'بسته', category: 'شوینده', location: 'E-02', systemQty: 45, countedQty: 0, isCounted: false, scanCount: 0, lastCountedAt: null, lastSource: null, lastOperator: null, note: '' },
    { id: 'itm-10', barcode: '6260123450104', sku: 'TRJ-110', name: 'بیسکویت سبوس‌دار ۲۰۰ گرمی', unit: 'بسته', category: 'تنقلات', location: 'F-01', systemQty: 50, countedQty: 47, isCounted: true, scanCount: 3, lastCountedAt: ago(6), lastSource: 'mobile', lastOperator: 'سارا محمدی', note: '' },
    { id: 'itm-11', barcode: '6260123450111', sku: 'TRJ-111', name: 'آب معدنی ۱.۵ لیتری (شل ۶ عددی)', unit: 'شل', category: 'نوشیدنی', location: 'B-04', systemQty: 30, countedQty: 0, isCounted: false, scanCount: 0, lastCountedAt: null, lastSource: null, lastOperator: null, note: '' },
    { id: 'itm-12', barcode: '6260123450128', sku: 'TRJ-112', name: 'کنسرو تن ماهی در روغن گیاهی', unit: 'قوطی', category: 'کنسرو', location: 'C-03', systemQty: 42, countedQty: 42, isCounted: true, scanCount: 2, lastCountedAt: ago(22), lastSource: 'desktop', lastOperator: 'مدیر انبار', note: '' },
  ];

  const unknownItems: UnknownItem[] = [
    {
      id: 'unk-01',
      barcode: '6269988776655',
      name: 'قهوه فوری ساشه‌ای (بارکد جدید)',
      qty: 6,
      note: 'در لیست اکسل سیستم موجود نبود',
      createdAt: ago(11),
      updatedAt: ago(11),
      lastSource: 'mobile',
      lastOperator: 'علی رضایی',
      scanCount: 2,
    },
  ];

  const auditLogs: AuditLog[] = [
    {
      id: 'log-05',
      timestamp: ago(6),
      action: 'scan_add',
      itemId: 'itm-10',
      barcode: '6260123450104',
      itemName: 'بیسکویت سبوس‌دار ۲۰۰ گرمی',
      previousQty: 41,
      newQty: 47,
      delta: 6,
      source: 'mobile',
      operatorName: 'سارا محمدی',
      summary: 'افزایش شمارش با موبایل (+6)',
    },
    {
      id: 'log-04',
      timestamp: ago(10),
      action: 'count_edited',
      itemId: 'itm-03',
      barcode: '6260123450036',
      itemName: 'چای سیاه ممتاز ۵۰۰ گرمی',
      previousQty: 32,
      newQty: 35,
      delta: 3,
      source: 'desktop',
      operatorName: 'مدیر انبار',
      reason: 'اصلاح پس از بازشماری کارتن بالایی',
      summary: 'ویرایش مقدار از 32 به 35 در سیستم',
    },
    {
      id: 'log-03',
      timestamp: ago(11),
      action: 'unknown_created',
      unknownId: 'unk-01',
      barcode: '6269988776655',
      itemName: 'قهوه فوری ساشه‌ای (بارکد جدید)',
      previousQty: 0,
      newQty: 6,
      delta: 6,
      source: 'mobile',
      operatorName: 'علی رضایی',
      summary: 'ثبت بارکد شناسایی‌نشده با تعداد 6',
    },
    {
      id: 'log-02',
      timestamp: ago(14),
      action: 'scan_add',
      itemId: 'itm-02',
      barcode: '6260123450029',
      itemName: 'روغن مایع آفتابگردان ۱.۸ لیتری',
      previousQty: 30,
      newQty: 38,
      delta: 8,
      source: 'mobile',
      operatorName: 'علی رضایی',
      summary: 'افزایش شمارش با موبایل (+8)',
    },
    {
      id: 'log-01',
      timestamp: ago(45),
      action: 'session_created',
      source: 'desktop',
      operatorName: 'مدیر انبار',
      summary: 'ایجاد پرونده انبارگردانی با ۱۲ قلم کالای نمونه',
    },
  ];

  return {
    version: 1,
    sessions: [
      {
        id: 'sess-main-1405',
        name: 'انبارگردانی دی ۱۴۰۵ — فروشگاه مرکزی',
        warehouse: 'انبار مرکزی و قفسه‌های سالن',
        notes: 'پرونده نمونه برای تست سریع اسکن زنده موبایل، ویرایش شمارش و ایمپورت اکسل',
        status: 'active',
        createdAt: ago(45),
        updatedAt: ago(6),
        createdBy: 'مدیر انبار',
        items,
        unknownItems,
        auditLogs,
        processedTxIds: [],
      },
    ],
  };
}

let store: StoreShape = { version: 1, sessions: [] };

const VALID_AUDIT_ACTIONS: ReadonlySet<string> = new Set([
  'session_created',
  'session_updated',
  'catalog_imported',
  'scan_add',
  'scan_set',
  'count_edited',
  'unknown_created',
  'unknown_updated',
  'unknown_deleted',
  'unknown_promoted',
]);

function buildWorkbookBuffer(data: StoreShape): Buffer {
  const wb = XLSX.utils.book_new();

  const sessionRows = data.sessions.map((s) => ({
    id: s.id,
    name: s.name,
    warehouse: s.warehouse,
    notes: s.notes,
    status: s.status,
    createdAt: s.createdAt,
    updatedAt: s.updatedAt,
    createdBy: s.createdBy,
  }));
  const wsSessions = XLSX.utils.json_to_sheet(sessionRows, {
    header: ['id', 'name', 'warehouse', 'notes', 'status', 'createdAt', 'updatedAt', 'createdBy'],
  });
  wsSessions['!cols'] = [
    { wch: 22 }, { wch: 32 }, { wch: 24 }, { wch: 34 },
    { wch: 10 }, { wch: 24 }, { wch: 24 }, { wch: 18 },
  ];
  XLSX.utils.book_append_sheet(wb, wsSessions, 'Sessions');

  const itemRows: Array<Record<string, unknown>> = [];
  const unknownRows: Array<Record<string, unknown>> = [];
  const auditRows: Array<Record<string, unknown>> = [];

  for (const s of data.sessions) {
    for (const item of s.items) {
      itemRows.push({
        sessionId: s.id,
        id: item.id,
        barcode: item.barcode,
        sku: item.sku,
        name: item.name,
        unit: item.unit,
        category: item.category,
        location: item.location,
        systemQty: item.systemQty,
        countedQty: item.countedQty,
        isCounted: item.isCounted ? 1 : 0,
        scanCount: item.scanCount,
        lastCountedAt: item.lastCountedAt ?? '',
        lastSource: item.lastSource ?? '',
        lastOperator: item.lastOperator ?? '',
        note: item.note,
      });
    }
    for (const unk of s.unknownItems) {
      unknownRows.push({
        sessionId: s.id,
        id: unk.id,
        barcode: unk.barcode,
        name: unk.name,
        qty: unk.qty,
        note: unk.note,
        createdAt: unk.createdAt,
        updatedAt: unk.updatedAt,
        lastSource: unk.lastSource,
        lastOperator: unk.lastOperator,
        scanCount: unk.scanCount,
      });
    }
    for (const log of s.auditLogs) {
      auditRows.push({
        sessionId: s.id,
        id: log.id,
        timestamp: log.timestamp,
        action: log.action,
        itemId: log.itemId ?? '',
        unknownId: log.unknownId ?? '',
        barcode: log.barcode ?? '',
        itemName: log.itemName ?? '',
        previousQty: log.previousQty ?? '',
        newQty: log.newQty ?? '',
        delta: log.delta ?? '',
        previousNote: log.previousNote ?? '',
        newNote: log.newNote ?? '',
        source: log.source,
        operatorName: log.operatorName,
        deviceId: log.deviceId ?? '',
        reason: log.reason ?? '',
        summary: log.summary,
      });
    }
  }

  const wsItems = XLSX.utils.json_to_sheet(itemRows, {
    header: [
      'sessionId', 'id', 'barcode', 'sku', 'name', 'unit', 'category', 'location',
      'systemQty', 'countedQty', 'isCounted', 'scanCount', 'lastCountedAt',
      'lastSource', 'lastOperator', 'note',
    ],
  });
  wsItems['!cols'] = [
    { wch: 20 }, { wch: 16 }, { wch: 18 }, { wch: 12 }, { wch: 32 }, { wch: 10 },
    { wch: 14 }, { wch: 10 }, { wch: 12 }, { wch: 12 }, { wch: 10 }, { wch: 10 },
    { wch: 24 }, { wch: 10 }, { wch: 16 }, { wch: 28 },
  ];
  XLSX.utils.book_append_sheet(wb, wsItems, 'Items');

  const wsUnknown = XLSX.utils.json_to_sheet(unknownRows, {
    header: [
      'sessionId', 'id', 'barcode', 'name', 'qty', 'note', 'createdAt',
      'updatedAt', 'lastSource', 'lastOperator', 'scanCount',
    ],
  });
  wsUnknown['!cols'] = [
    { wch: 20 }, { wch: 16 }, { wch: 18 }, { wch: 28 }, { wch: 10 }, { wch: 28 },
    { wch: 24 }, { wch: 24 }, { wch: 10 }, { wch: 16 }, { wch: 10 },
  ];
  XLSX.utils.book_append_sheet(wb, wsUnknown, 'UnknownItems');

  const wsAudit = XLSX.utils.json_to_sheet(auditRows, {
    header: [
      'sessionId', 'id', 'timestamp', 'action', 'itemId', 'unknownId', 'barcode',
      'itemName', 'previousQty', 'newQty', 'delta', 'previousNote', 'newNote',
      'source', 'operatorName', 'deviceId', 'reason', 'summary',
    ],
  });
  wsAudit['!cols'] = [
    { wch: 20 }, { wch: 16 }, { wch: 24 }, { wch: 18 }, { wch: 14 }, { wch: 14 },
    { wch: 18 }, { wch: 28 }, { wch: 12 }, { wch: 12 }, { wch: 10 }, { wch: 22 },
    { wch: 22 }, { wch: 10 }, { wch: 16 }, { wch: 16 }, { wch: 26 }, { wch: 36 },
  ];
  XLSX.utils.book_append_sheet(wb, wsAudit, 'AuditLogs');

  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}

function parseWorkbookToStore(buffer: Buffer): StoreShape {
  const wb = XLSX.read(buffer, { type: 'buffer' });
  const sessionsSheet = wb.Sheets['Sessions'];
  if (!sessionsSheet) {
    throw new Error('شیت Sessions در فایل اکسل یافت نشد.');
  }

  const rawSessions = XLSX.utils.sheet_to_json<Record<string, unknown>>(sessionsSheet, { defval: '' });
  if (rawSessions.length === 0) {
    throw new Error('هیچ پرونده‌ای در شیت Sessions وجود ندارد.');
  }
  if (rawSessions.length > 200) {
    throw new Error('تعداد پرونده‌ها بیش از حد مجاز است.');
  }

  const sessionMap = new Map<string, StoredSession>();
  const sessions: StoredSession[] = [];
  const nowIso = new Date().toISOString();

  for (const r of rawSessions) {
    const id = cleanStr(r.id, 80) || genId('sess');
    if (sessionMap.has(id)) continue;
    const name = cleanStr(r.name, 140);
    if (!name) continue;
    const session: StoredSession = {
      id,
      name,
      warehouse: cleanStr(r.warehouse, 120) || 'انبار اصلی',
      notes: cleanStr(r.notes, 500),
      status: r.status === 'closed' ? 'closed' : 'active',
      createdAt: cleanStr(r.createdAt, 40) || nowIso,
      updatedAt: cleanStr(r.updatedAt, 40) || nowIso,
      createdBy: cleanStr(r.createdBy, 80) || 'مدیر انبار',
      items: [],
      unknownItems: [],
      auditLogs: [],
      processedTxIds: [],
    };
    sessionMap.set(id, session);
    sessions.push(session);
  }

  if (sessions.length === 0) {
    throw new Error('هیچ پرونده معتبری در فایل اکسل یافت نشد.');
  }

  const itemsSheet = wb.Sheets['Items'];
  if (itemsSheet) {
    const rawItems = XLSX.utils.sheet_to_json<Record<string, unknown>>(itemsSheet, { defval: '' });
    if (rawItems.length > 50_000) {
      throw new Error('تعداد کالاها بیش از حد مجاز است.');
    }
    for (const r of rawItems) {
      const target = sessionMap.get(cleanStr(r.sessionId, 80));
      if (!target) continue;
      const barcode = normalizeBarcode(r.barcode);
      const name = cleanStr(r.name, 200);
      if (!barcode || !name) continue;
      const lastSourceRaw = cleanStr(r.lastSource, 16);
      const isCountedVal = r.isCounted === 1 || r.isCounted === '1' || r.isCounted === true || String(r.isCounted).toLowerCase() === 'true';
      target.items.push({
        id: cleanStr(r.id, 80) || genId('itm'),
        barcode,
        sku: cleanStr(r.sku, 80),
        name,
        unit: cleanStr(r.unit, 40) || 'عدد',
        category: cleanStr(r.category, 80),
        location: cleanStr(r.location, 80),
        systemQty: cleanNumber(r.systemQty, 0, 10_000_000, 0),
        countedQty: cleanNumber(r.countedQty, 0, 10_000_000, 0),
        isCounted: isCountedVal,
        scanCount: Math.floor(cleanNumber(r.scanCount, 0, 1_000_000, 0)),
        lastCountedAt: cleanStr(r.lastCountedAt, 40) || null,
        lastSource: lastSourceRaw === 'mobile' ? 'mobile' : lastSourceRaw === 'desktop' ? 'desktop' : null,
        lastOperator: cleanStr(r.lastOperator, 80) || null,
        note: cleanStr(r.note, 500),
      });
    }
  }

  const unknownSheet = wb.Sheets['UnknownItems'];
  if (unknownSheet) {
    const rawUnknown = XLSX.utils.sheet_to_json<Record<string, unknown>>(unknownSheet, { defval: '' });
    for (const r of rawUnknown.slice(0, 10_000)) {
      const target = sessionMap.get(cleanStr(r.sessionId, 80));
      if (!target) continue;
      const barcode = normalizeBarcode(r.barcode);
      if (!barcode) continue;
      target.unknownItems.push({
        id: cleanStr(r.id, 80) || genId('unk'),
        barcode,
        name: cleanStr(r.name, 200),
        qty: cleanNumber(r.qty, 0, 10_000_000, 0),
        note: cleanStr(r.note, 500),
        createdAt: cleanStr(r.createdAt, 40) || nowIso,
        updatedAt: cleanStr(r.updatedAt, 40) || nowIso,
        lastSource: cleanSource(r.lastSource),
        lastOperator: cleanStr(r.lastOperator, 80) || 'اپراتور موبایل',
        scanCount: Math.floor(cleanNumber(r.scanCount, 1, 1_000_000, 1)),
      });
    }
  }

  const auditSheet = wb.Sheets['AuditLogs'];
  if (auditSheet) {
    const rawAudit = XLSX.utils.sheet_to_json<Record<string, unknown>>(auditSheet, { defval: '' });
    for (const r of rawAudit.slice(0, 20_000)) {
      const target = sessionMap.get(cleanStr(r.sessionId, 80));
      if (!target) continue;
      const rawAction = cleanStr(r.action, 40);
      const action: AuditAction = VALID_AUDIT_ACTIONS.has(rawAction)
        ? (rawAction as AuditAction)
        : 'count_edited';
      const optNum = (v: unknown) => (v === '' || v === null || v === undefined ? undefined : cleanNumber(v, -10_000_000, 10_000_000, 0));
      target.auditLogs.push({
        id: cleanStr(r.id, 80) || genId('log'),
        timestamp: cleanStr(r.timestamp, 40) || nowIso,
        action,
        itemId: cleanStr(r.itemId, 80) || undefined,
        unknownId: cleanStr(r.unknownId, 80) || undefined,
        barcode: normalizeBarcode(r.barcode) || undefined,
        itemName: cleanStr(r.itemName, 200) || undefined,
        previousQty: optNum(r.previousQty),
        newQty: optNum(r.newQty),
        delta: optNum(r.delta),
        previousNote: cleanStr(r.previousNote, 500) || undefined,
        newNote: cleanStr(r.newNote, 500) || undefined,
        source: cleanSource(r.source),
        operatorName: cleanStr(r.operatorName, 80) || 'کاربر سیستم',
        deviceId: cleanStr(r.deviceId, 80) || undefined,
        reason: cleanStr(r.reason, 300) || undefined,
        summary: cleanStr(r.summary, 400),
      });
    }
  }

  return { version: 1, sessions };
}

function writeStoreSync(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpPath = path.resolve(DATA_DIR, `inventory_data.${process.pid}.tmp.xlsx`);
  const buffer = buildWorkbookBuffer(store);
  fs.writeFileSync(tmpPath, buffer);
  fs.renameSync(tmpPath, STORE_PATH);
}

function loadStore(): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(STORE_PATH)) {
      const buf = fs.readFileSync(STORE_PATH);
      store = parseWorkbookToStore(buf);
      return;
    }
    // Migrate legacy JSON store once if present, then remove JSON file so only Excel remains
    if (fs.existsSync(LEGACY_JSON_PATH)) {
      try {
        const raw = fs.readFileSync(LEGACY_JSON_PATH, 'utf-8');
        const parsed = JSON.parse(raw) as StoreShape;
        if (parsed && Array.isArray(parsed.sessions) && parsed.sessions.length > 0) {
          store = parsed;
          writeStoreSync();
          fs.unlinkSync(LEGACY_JSON_PATH);
          return;
        }
      } catch {
        // Fall through to seed Excel file
      }
    }
    store = buildSeedStore();
    writeStoreSync();
  } catch (err) {
    console.error('Failed to read Excel store, creating fresh workbook:', err);
    store = buildSeedStore();
    writeStoreSync();
  }
}

let saveTimer: NodeJS.Timeout | null = null;
function saveStore(): void {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try {
      writeStoreSync();
    } catch (err) {
      console.error('Failed to persist Excel store:', err);
    }
  }, 50);
}

function flushStoreNow(): void {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  writeStoreSync();
}

// Track live WebSocket clients by session room
interface ConnectedSocket {
  ws: WebSocket;
  sessionId: string;
  client: PresenceClient;
  alive: boolean;
}

const roomSockets = new Map<string, Set<ConnectedSocket>>();
const globalSockets = new Set<WebSocket>();

function getPresenceForSession(sessionId: string): PresenceClient[] {
  const sockets = roomSockets.get(sessionId);
  if (!sockets) return [];
  const byDevice = new Map<string, PresenceClient>();
  for (const s of sockets) {
    byDevice.set(s.client.deviceId, s.client);
  }
  return Array.from(byDevice.values());
}

function broadcastToRoom(sessionId: string, event: ServerWsEvent): void {
  const sockets = roomSockets.get(sessionId);
  if (!sockets || sockets.size === 0) return;
  const payload = JSON.stringify(event);
  for (const entry of sockets) {
    if (entry.ws.readyState === WebSocket.OPEN) {
      entry.ws.send(payload);
    }
  }
}

function broadcastGlobal(event: ServerWsEvent): void {
  const payload = JSON.stringify(event);
  for (const ws of globalSockets) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(payload);
    }
  }
}

function computeSummary(s: StoredSession): SessionSummary {
  let countedItems = 0;
  let matchedItems = 0;
  let varianceItems = 0;
  let totalSystemQty = 0;
  let totalCountedQty = 0;

  for (const item of s.items) {
    totalSystemQty += item.systemQty;
    if (item.isCounted) {
      countedItems += 1;
      totalCountedQty += item.countedQty;
      if (Math.abs(item.countedQty - item.systemQty) < 0.0001) {
        matchedItems += 1;
      } else {
        varianceItems += 1;
      }
    }
  }

  const totalUnknownQty = s.unknownItems.reduce((sum, u) => sum + u.qty, 0);

  return {
    id: s.id,
    name: s.name,
    warehouse: s.warehouse,
    notes: s.notes,
    status: s.status,
    createdAt: s.createdAt,
    updatedAt: s.updatedAt,
    createdBy: s.createdBy,
    totalItems: s.items.length,
    countedItems,
    uncountedItems: s.items.length - countedItems,
    matchedItems,
    varianceItems,
    unknownItemsCount: s.unknownItems.length,
    totalSystemQty: Math.round(totalSystemQty * 1000) / 1000,
    totalCountedQty: Math.round(totalCountedQty * 1000) / 1000,
    totalUnknownQty: Math.round(totalUnknownQty * 1000) / 1000,
    netVariance: Math.round((totalCountedQty - totalSystemQty) * 1000) / 1000,
    connectedDevices: getPresenceForSession(s.id).length,
  };
}

function toFullSession(s: StoredSession): InventorySession {
  return {
    ...computeSummary(s),
    items: s.items,
    unknownItems: s.unknownItems,
    auditLogs: s.auditLogs,
  };
}

function pushAudit(
  session: StoredSession,
  entry: Omit<AuditLog, 'id' | 'timestamp'>
): AuditLog {
  const log: AuditLog = {
    ...entry,
    id: genId('log'),
    timestamp: new Date().toISOString(),
  };
  session.auditLogs.unshift(log);
  if (session.auditLogs.length > 2000) {
    session.auditLogs.length = 2000;
  }
  session.updatedAt = log.timestamp;
  return log;
}

function findSession(id: string): StoredSession | undefined {
  return store.sessions.find((s) => s.id === id);
}

loadStore();

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '10mb' }));

  // Basic security headers (no X-Frame-Options because AI Studio runs inside an iframe)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Public runtime info (only non-secret APP_URL for QR code generation)
  app.get('/api/config', (_req: Request, res: Response) => {
    const appUrl = cleanStr(process.env.APP_URL || '', 300);
    const validAppUrl = /^https?:\/\//i.test(appUrl) ? appUrl.replace(/\/+$/, '') : '';
    res.json({ appUrl: validAppUrl, storage: 'excel', workbookFile: 'inventory_data.xlsx' });
  });

  // Download live master Excel workbook containing all sessions, items, unknown barcodes, and audit logs
  app.get('/api/workbook/download', (_req: Request, res: Response) => {
    try {
      flushStoreNow();
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader('Content-Disposition', 'attachment; filename="shomargar-all-data.xlsx"');
      res.sendFile(STORE_PATH);
    } catch (err) {
      console.error('Failed to send Excel workbook:', err);
      res.status(500).json({ error: 'خطا در تهیه فایل اکسل اصلی.' });
    }
  });

  // Restore entire system state from a previously downloaded master Excel workbook
  app.post('/api/workbook/restore', (req: Request, res: Response) => {
    const rawBase64 = typeof req.body?.base64 === 'string' ? req.body.base64 : '';
    if (!rawBase64) {
      res.status(400).json({ error: 'فایل اکسل پشتیبان ارسال نشده است.' });
      return;
    }
    const cleanB64 = rawBase64.includes(',') ? rawBase64.split(',')[1] : rawBase64;
    if (cleanB64.length > 12_000_000) {
      res.status(400).json({ error: 'حجم فایل اکسل بیش از حد مجاز است.' });
      return;
    }
    try {
      const buffer = Buffer.from(cleanB64, 'base64');
      const restored = parseWorkbookToStore(buffer);
      store = restored;
      flushStoreNow();
      broadcastGlobal({ type: 'sessions:changed' });
      const list = store.sessions
        .map(computeSummary)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      res.json({ ok: true, sessionsCount: list.length, sessions: list });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'ساختار فایل اکسل پشتیبان معتبر نیست.',
      });
    }
  });

  // List sessions
  app.get('/api/sessions', (_req: Request, res: Response) => {
    const list = store.sessions
      .map(computeSummary)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    res.json({ sessions: list });
  });

  // Create session
  app.post('/api/sessions', (req: Request, res: Response) => {
    const name = cleanStr(req.body?.name, 140);
    if (!name) {
      res.status(400).json({ error: 'نام پرونده انبارگردانی الزامی است.' });
      return;
    }
    const warehouse = cleanStr(req.body?.warehouse, 120) || 'انبار اصلی';
    const notes = cleanStr(req.body?.notes, 500);
    const createdBy = cleanStr(req.body?.createdBy, 80) || 'مدیر انبار';
    const now = new Date().toISOString();

    const session: StoredSession = {
      id: genId('sess'),
      name,
      warehouse,
      notes,
      status: 'active',
      createdAt: now,
      updatedAt: now,
      createdBy,
      items: [],
      unknownItems: [],
      auditLogs: [],
      processedTxIds: [],
    };
    pushAudit(session, {
      action: 'session_created',
      source: 'desktop',
      operatorName: createdBy,
      summary: `ایجاد پرونده «${name}»`,
    });

    store.sessions.unshift(session);
    saveStore();
    broadcastGlobal({ type: 'sessions:changed' });

    res.status(201).json({ session: toFullSession(session) });
  });

  // Get single session
  app.get('/api/sessions/:id', (req: Request, res: Response) => {
    const session = findSession(cleanStr(req.params.id, 80));
    if (!session) {
      res.status(404).json({ error: 'پرونده انبارگردانی یافت نشد.' });
      return;
    }
    res.json({
      session: toFullSession(session),
      presence: getPresenceForSession(session.id),
    });
  });

  // Update session metadata/status
  app.patch('/api/sessions/:id', (req: Request, res: Response) => {
    const session = findSession(cleanStr(req.params.id, 80));
    if (!session) {
      res.status(404).json({ error: 'پرونده انبارگردانی یافت نشد.' });
      return;
    }
    const operatorName = cleanStr(req.body?.operatorName, 80) || 'مدیر انبار';
    const source = cleanSource(req.body?.source);
    const changes: string[] = [];

    if (typeof req.body?.name === 'string') {
      const nextName = cleanStr(req.body.name, 140);
      if (nextName && nextName !== session.name) {
        session.name = nextName;
        changes.push('نام پرونده');
      }
    }
    if (typeof req.body?.warehouse === 'string') {
      const nextWarehouse = cleanStr(req.body.warehouse, 120);
      if (nextWarehouse !== session.warehouse) {
        session.warehouse = nextWarehouse;
        changes.push('نام انبار');
      }
    }
    if (typeof req.body?.notes === 'string') {
      session.notes = cleanStr(req.body.notes, 500);
      changes.push('توضیحات');
    }
    if (req.body?.status === 'active' || req.body?.status === 'closed') {
      if (req.body.status !== session.status) {
        session.status = req.body.status;
        changes.push(req.body.status === 'closed' ? 'بستن پرونده' : 'بازگشایی پرونده');
      }
    }

    if (changes.length > 0) {
      pushAudit(session, {
        action: 'session_updated',
        source,
        operatorName,
        summary: `به‌روزرسانی پرونده: ${changes.join('، ')}`,
      });
      saveStore();
      const summary = computeSummary(session);
      broadcastToRoom(session.id, { type: 'session:updated', sessionId: session.id, session: summary });
      broadcastGlobal({ type: 'sessions:changed' });
    }

    res.json({ session: toFullSession(session) });
  });

  // Delete session
  app.delete('/api/sessions/:id', (req: Request, res: Response) => {
    const id = cleanStr(req.params.id, 80);
    const idx = store.sessions.findIndex((s) => s.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'پرونده انبارگردانی یافت نشد.' });
      return;
    }
    store.sessions.splice(idx, 1);
    saveStore();
    broadcastGlobal({ type: 'sessions:changed' });
    res.json({ ok: true });
  });

  // Import Excel catalog items
  app.post('/api/sessions/:id/import', (req: Request, res: Response) => {
    const session = findSession(cleanStr(req.params.id, 80));
    if (!session) {
      res.status(404).json({ error: 'پرونده انبارگردانی یافت نشد.' });
      return;
    }
    const rawItems = Array.isArray(req.body?.items) ? (req.body.items as ImportItemInput[]) : null;
    if (!rawItems || rawItems.length === 0) {
      res.status(400).json({ error: 'هیچ کالای معتبری برای ایمپورت ارسال نشده است.' });
      return;
    }
    if (rawItems.length > 25_000) {
      res.status(400).json({ error: 'تعداد ردیف‌ها بیش از حد مجاز (۲۵,۰۰۰ قلم) است.' });
      return;
    }

    const mode = req.body?.mode === 'replace' ? 'replace' : 'merge';
    const operatorName = cleanStr(req.body?.operatorName, 80) || 'مدیر انبار';
    const fileName = cleanStr(req.body?.fileName, 140) || 'فایل اکسل';

    let addedCount = 0;
    let updatedCount = 0;
    const byBarcode = new Map<string, InventoryItem>();

    if (mode === 'merge') {
      for (const existing of session.items) {
        byBarcode.set(existing.barcode, existing);
      }
    }

    const nextItems: InventoryItem[] = mode === 'replace' ? [] : [...session.items];

    for (const raw of rawItems) {
      const barcode = normalizeBarcode(raw?.barcode);
      const name = cleanStr(raw?.name, 200);
      if (!barcode || !name) continue;
      const systemQty = cleanNumber(raw?.systemQty, 0, 10_000_000, 0);
      const sku = cleanStr(raw?.sku, 80);
      const unit = cleanStr(raw?.unit, 40) || 'عدد';
      const category = cleanStr(raw?.category, 80);
      const location = cleanStr(raw?.location, 80);

      const existing = byBarcode.get(barcode);
      if (existing) {
        existing.name = name;
        existing.systemQty = systemQty;
        if (sku) existing.sku = sku;
        if (unit) existing.unit = unit;
        if (category) existing.category = category;
        if (location) existing.location = location;
        updatedCount += 1;
      } else {
        const created: InventoryItem = {
          id: genId('itm'),
          barcode,
          sku: sku || `SKU-${nextItems.length + 1}`,
          name,
          unit,
          category,
          location,
          systemQty,
          countedQty: 0,
          isCounted: false,
          scanCount: 0,
          lastCountedAt: null,
          lastSource: null,
          lastOperator: null,
          note: '',
        };
        nextItems.push(created);
        byBarcode.set(barcode, created);
        addedCount += 1;
      }
    }

    session.items = nextItems;
    const auditLog = pushAudit(session, {
      action: 'catalog_imported',
      source: 'desktop',
      operatorName,
      reason: fileName,
      summary:
        mode === 'replace'
          ? `جایگزینی لیست کالاها از «${fileName}» (${addedCount} قلم)`
          : `ادغام لیست کالاها از «${fileName}» (${addedCount} جدید، ${updatedCount} به‌روزرسانی)`,
    });

    saveStore();
    const summary = computeSummary(session);
    broadcastToRoom(session.id, {
      type: 'catalog:imported',
      sessionId: session.id,
      items: session.items,
      summary,
      auditLog,
    });
    broadcastGlobal({ type: 'sessions:changed' });

    res.json({
      addedCount,
      updatedCount,
      totalItems: session.items.length,
      session: toFullSession(session),
    });
  });

  // Live scan / count endpoint (idempotent via clientTxId)
  app.post('/api/sessions/:id/scan', (req: Request, res: Response) => {
    const session = findSession(cleanStr(req.params.id, 80));
    if (!session) {
      res.status(404).json({ error: 'پرونده انبارگردانی یافت نشد.' });
      return;
    }
    if (session.status === 'closed') {
      res.status(409).json({ error: 'این پرونده بسته شده و امکان ثبت شمارش جدید وجود ندارد.' });
      return;
    }

    const barcode = normalizeBarcode(req.body?.barcode);
    if (!barcode) {
      res.status(400).json({ error: 'بارکد معتبر نیست.' });
      return;
    }
    const mode = req.body?.mode === 'set' ? 'set' : 'add';
    const qty = cleanNumber(req.body?.qty, mode === 'add' ? -100_000 : 0, 10_000_000, 1);
    const source = cleanSource(req.body?.source);
    const operatorName = cleanStr(req.body?.operatorName, 80) || (source === 'mobile' ? 'اپراتور موبایل' : 'کاربر سیستم');
    const deviceId = cleanStr(req.body?.deviceId, 80);
    const note = cleanStr(req.body?.note, 500);
    const unknownName = cleanStr(req.body?.unknownName, 200);
    const reason = cleanStr(req.body?.reason, 300);
    const clientTxId = cleanStr(req.body?.clientTxId, 100);

    // Idempotency check for offline retry safety
    if (clientTxId && session.processedTxIds.includes(clientTxId)) {
      const existingItem = session.items.find((i) => i.barcode === barcode);
      const existingUnknown = session.unknownItems.find((u) => u.barcode === barcode);
      res.json({
        matched: !!existingItem,
        deduplicated: true,
        item: existingItem,
        unknownItem: existingUnknown,
      });
      return;
    }

    if (clientTxId) {
      session.processedTxIds.push(clientTxId);
      if (session.processedTxIds.length > 1000) {
        session.processedTxIds.shift();
      }
    }

    const now = new Date().toISOString();
    const matchedItem = session.items.find((i) => i.barcode === barcode);

    if (matchedItem) {
      const prevQty = matchedItem.isCounted ? matchedItem.countedQty : 0;
      const nextQty = mode === 'set' ? Math.max(0, qty) : Math.max(0, Math.round((prevQty + qty) * 1000) / 1000);
      const delta = Math.round((nextQty - prevQty) * 1000) / 1000;

      matchedItem.countedQty = nextQty;
      matchedItem.isCounted = true;
      matchedItem.scanCount += 1;
      matchedItem.lastCountedAt = now;
      matchedItem.lastSource = source;
      matchedItem.lastOperator = operatorName;
      if (note) matchedItem.note = note;

      const action: AuditAction = mode === 'set' ? 'scan_set' : 'scan_add';
      const auditLog = pushAudit(session, {
        action,
        itemId: matchedItem.id,
        barcode: matchedItem.barcode,
        itemName: matchedItem.name,
        previousQty: prevQty,
        newQty: nextQty,
        delta,
        source,
        operatorName,
        deviceId,
        reason,
        summary:
          mode === 'set'
            ? `ثبت مقدار ${nextQty} برای «${matchedItem.name}» از ${source === 'mobile' ? 'موبایل' : 'سیستم'}`
            : `اسکن ${source === 'mobile' ? 'موبایل' : 'سیستم'}: ${delta >= 0 ? '+' : ''}${delta} (جمع: ${nextQty})`,
      });

      saveStore();
      const summary = computeSummary(session);
      broadcastToRoom(session.id, {
        type: 'item:updated',
        sessionId: session.id,
        item: matchedItem,
        summary,
        auditLog,
      });
      broadcastGlobal({ type: 'sessions:changed' });

      res.json({ matched: true, item: matchedItem, auditLog });
      return;
    }

    // Barcode not found -> log/update in unknownItems
    let unknownItem = session.unknownItems.find((u) => u.barcode === barcode);
    if (unknownItem) {
      const prevQty = unknownItem.qty;
      const nextQty = mode === 'set' ? Math.max(0, qty) : Math.max(0, Math.round((prevQty + qty) * 1000) / 1000);
      const delta = Math.round((nextQty - prevQty) * 1000) / 1000;
      unknownItem.qty = nextQty;
      unknownItem.scanCount += 1;
      unknownItem.updatedAt = now;
      unknownItem.lastSource = source;
      unknownItem.lastOperator = operatorName;
      if (unknownName) unknownItem.name = unknownName;
      if (note) unknownItem.note = note;

      const auditLog = pushAudit(session, {
        action: 'unknown_updated',
        unknownId: unknownItem.id,
        barcode: unknownItem.barcode,
        itemName: unknownItem.name || `بارکد ${unknownItem.barcode}`,
        previousQty: prevQty,
        newQty: nextQty,
        delta,
        source,
        operatorName,
        deviceId,
        reason,
        summary: `افزودن به بارکد ناشناس ${unknownItem.barcode} (${delta >= 0 ? '+' : ''}${delta} → ${nextQty})`,
      });

      saveStore();
      const summary = computeSummary(session);
      broadcastToRoom(session.id, {
        type: 'unknown:updated',
        sessionId: session.id,
        unknownItem,
        summary,
        auditLog,
      });
      broadcastGlobal({ type: 'sessions:changed' });
      res.json({ matched: false, unknownItem, auditLog });
      return;
    }

    const initialQty = Math.max(0, qty);
    unknownItem = {
      id: genId('unk'),
      barcode,
      name: unknownName,
      qty: initialQty,
      note,
      createdAt: now,
      updatedAt: now,
      lastSource: source,
      lastOperator: operatorName,
      scanCount: 1,
    };
    session.unknownItems.unshift(unknownItem);

    const auditLog = pushAudit(session, {
      action: 'unknown_created',
      unknownId: unknownItem.id,
      barcode: unknownItem.barcode,
      itemName: unknownItem.name || `بارکد ${unknownItem.barcode}`,
      previousQty: 0,
      newQty: initialQty,
      delta: initialQty,
      source,
      operatorName,
      deviceId,
      reason,
      summary: `ثبت بارکد شناسایی‌نشده ${barcode} با تعداد ${initialQty}`,
    });

    saveStore();
    const summary = computeSummary(session);
    broadcastToRoom(session.id, {
      type: 'unknown:updated',
      sessionId: session.id,
      unknownItem,
      summary,
      auditLog,
    });
    broadcastGlobal({ type: 'sessions:changed' });
    res.json({ matched: false, unknownItem, auditLog });
  });

  // Edit a counted item (desktop or mobile) with full audit tracking
  app.patch('/api/sessions/:id/items/:itemId', (req: Request, res: Response) => {
    const session = findSession(cleanStr(req.params.id, 80));
    if (!session) {
      res.status(404).json({ error: 'پرونده انبارگردانی یافت نشد.' });
      return;
    }
    if (session.status === 'closed') {
      res.status(409).json({ error: 'این پرونده بسته شده و قابل ویرایش نیست.' });
      return;
    }
    const item = session.items.find((i) => i.id === cleanStr(req.params.itemId, 80));
    if (!item) {
      res.status(404).json({ error: 'کالای مورد نظر یافت نشد.' });
      return;
    }

    const source = cleanSource(req.body?.source);
    const operatorName = cleanStr(req.body?.operatorName, 80) || (source === 'mobile' ? 'اپراتور موبایل' : 'کاربر سیستم');
    const reason = cleanStr(req.body?.reason, 300);
    const resetCount = req.body?.resetCount === true;
    const prevQty = item.isCounted ? item.countedQty : 0;
    const prevNote = item.note;
    const now = new Date().toISOString();

    if (resetCount) {
      item.countedQty = 0;
      item.isCounted = false;
      item.lastCountedAt = null;
      item.lastSource = null;
      item.lastOperator = null;
    } else {
      if (req.body?.countedQty !== undefined) {
        item.countedQty = cleanNumber(req.body.countedQty, 0, 10_000_000, prevQty);
        item.isCounted = true;
      }
      if (typeof req.body?.note === 'string') {
        item.note = cleanStr(req.body.note, 500);
      }
      if (typeof req.body?.location === 'string') {
        item.location = cleanStr(req.body.location, 80);
      }
      item.lastCountedAt = now;
      item.lastSource = source;
      item.lastOperator = operatorName;
    }

    const delta = Math.round((item.countedQty - prevQty) * 1000) / 1000;
    const auditLog = pushAudit(session, {
      action: 'count_edited',
      itemId: item.id,
      barcode: item.barcode,
      itemName: item.name,
      previousQty: prevQty,
      newQty: item.countedQty,
      delta,
      previousNote: !resetCount && prevNote !== item.note ? prevNote : undefined,
      newNote: !resetCount && prevNote !== item.note ? item.note : undefined,
      source,
      operatorName,
      reason: resetCount ? reason || 'بازنشانی شمارش به حالت شمارش‌نشده' : reason,
      summary: resetCount
        ? `بازنشانی شمارش «${item.name}» از ${prevQty} به شمارش‌نشده`
        : prevQty !== item.countedQty
        ? `ویرایش شمارش «${item.name}» از ${prevQty} به ${item.countedQty}`
        : `ویرایش مشخصات/یادداشت «${item.name}»`,
    });

    saveStore();
    const summary = computeSummary(session);
    broadcastToRoom(session.id, {
      type: 'item:updated',
      sessionId: session.id,
      item,
      summary,
      auditLog,
    });
    broadcastGlobal({ type: 'sessions:changed' });

    res.json({ item, auditLog });
  });

  // Mark all uncounted items as counted with quantity 0 during end-of-inventory closing
  app.post('/api/sessions/:id/finalize-uncounted', (req: Request, res: Response) => {
    const session = findSession(cleanStr(req.params.id, 80));
    if (!session) {
      res.status(404).json({ error: 'پرونده انبارگردانی یافت نشد.' });
      return;
    }
    if (session.status === 'closed') {
      res.status(409).json({ error: 'این پرونده قبلاً بسته شده است.' });
      return;
    }

    const operatorName = cleanStr(req.body?.operatorName, 80) || 'مدیر انبار';
    const note = cleanStr(req.body?.note, 300) || 'ثبت صفر در مرحله پایان انبارگردانی';
    const now = new Date().toISOString();
    let updatedCount = 0;

    for (const item of session.items) {
      if (!item.isCounted) {
        item.isCounted = true;
        item.countedQty = 0;
        item.lastCountedAt = now;
        item.lastSource = 'desktop';
        item.lastOperator = operatorName;
        if (!item.note) item.note = note;
        updatedCount += 1;
      }
    }

    if (updatedCount > 0) {
      const auditLog = pushAudit(session, {
        action: 'count_edited',
        source: 'desktop',
        operatorName,
        reason: note,
        summary: `تکمیل صفر برای ${updatedCount} قلم شمارش‌نشده در عملیات پایان انبارگردانی`,
      });
      saveStore();
      const summary = computeSummary(session);
      broadcastToRoom(session.id, {
        type: 'catalog:imported',
        sessionId: session.id,
        items: session.items,
        summary,
        auditLog,
      });
      broadcastGlobal({ type: 'sessions:changed' });
    }

    res.json({ updatedCount, session: toFullSession(session) });
  });

  // Edit unknown barcode item
  app.patch('/api/sessions/:id/unknown/:unknownId', (req: Request, res: Response) => {
    const session = findSession(cleanStr(req.params.id, 80));
    if (!session) {
      res.status(404).json({ error: 'پرونده انبارگردانی یافت نشد.' });
      return;
    }
    if (session.status === 'closed') {
      res.status(409).json({ error: 'این پرونده بسته شده و قابل ویرایش نیست.' });
      return;
    }
    const unk = session.unknownItems.find((u) => u.id === cleanStr(req.params.unknownId, 80));
    if (!unk) {
      res.status(404).json({ error: 'بارکد ناشناس یافت نشد.' });
      return;
    }

    const source = cleanSource(req.body?.source);
    const operatorName = cleanStr(req.body?.operatorName, 80) || 'کاربر سیستم';
    const reason = cleanStr(req.body?.reason, 300);
    const prevQty = unk.qty;

    if (req.body?.qty !== undefined) {
      unk.qty = cleanNumber(req.body.qty, 0, 10_000_000, prevQty);
    }
    if (typeof req.body?.name === 'string') {
      unk.name = cleanStr(req.body.name, 200);
    }
    if (typeof req.body?.note === 'string') {
      unk.note = cleanStr(req.body.note, 500);
    }
    unk.updatedAt = new Date().toISOString();
    unk.lastSource = source;
    unk.lastOperator = operatorName;

    const delta = Math.round((unk.qty - prevQty) * 1000) / 1000;
    const auditLog = pushAudit(session, {
      action: 'unknown_updated',
      unknownId: unk.id,
      barcode: unk.barcode,
      itemName: unk.name || `بارکد ${unk.barcode}`,
      previousQty: prevQty,
      newQty: unk.qty,
      delta,
      source,
      operatorName,
      reason,
      summary: `ویرایش بارکد ناشناس ${unk.barcode} از ${prevQty} به ${unk.qty}`,
    });

    saveStore();
    const summary = computeSummary(session);
    broadcastToRoom(session.id, {
      type: 'unknown:updated',
      sessionId: session.id,
      unknownItem: unk,
      summary,
      auditLog,
    });
    broadcastGlobal({ type: 'sessions:changed' });

    res.json({ unknownItem: unk, auditLog });
  });

  // Promote an unknown barcode into the session catalog (systemQty = 0)
  app.post('/api/sessions/:id/unknown/:unknownId/promote', (req: Request, res: Response) => {
    const session = findSession(cleanStr(req.params.id, 80));
    if (!session) {
      res.status(404).json({ error: 'پرونده انبارگردانی یافت نشد.' });
      return;
    }
    if (session.status === 'closed') {
      res.status(409).json({ error: 'این پرونده بسته شده است.' });
      return;
    }
    const unkIdx = session.unknownItems.findIndex((u) => u.id === cleanStr(req.params.unknownId, 80));
    if (unkIdx === -1) {
      res.status(404).json({ error: 'بارکد ناشناس یافت نشد.' });
      return;
    }
    const unk = session.unknownItems[unkIdx];
    const name = cleanStr(req.body?.name, 200) || unk.name || `کالای جدید (${unk.barcode})`;
    const unit = cleanStr(req.body?.unit, 40) || 'عدد';
    const category = cleanStr(req.body?.category, 80) || 'ثبت‌شده در حین شمارش';
    const operatorName = cleanStr(req.body?.operatorName, 80) || 'مدیر انبار';
    const systemQty = cleanNumber(req.body?.systemQty, 0, 10_000_000, 0);
    const now = new Date().toISOString();

    const newItem: InventoryItem = {
      id: genId('itm'),
      barcode: unk.barcode,
      sku: `NEW-${session.items.length + 1}`,
      name,
      unit,
      category,
      location: cleanStr(req.body?.location, 80),
      systemQty,
      countedQty: unk.qty,
      isCounted: true,
      scanCount: unk.scanCount,
      lastCountedAt: now,
      lastSource: unk.lastSource,
      lastOperator: unk.lastOperator,
      note: unk.note,
    };

    session.items.unshift(newItem);
    session.unknownItems.splice(unkIdx, 1);

    const auditLog = pushAudit(session, {
      action: 'unknown_promoted',
      itemId: newItem.id,
      unknownId: unk.id,
      barcode: newItem.barcode,
      itemName: newItem.name,
      previousQty: unk.qty,
      newQty: newItem.countedQty,
      delta: 0,
      source: 'desktop',
      operatorName,
      summary: `تبدیل بارکد ناشناس ${unk.barcode} به کالای پرونده («${name}»)`,
    });

    saveStore();
    const summary = computeSummary(session);
    broadcastToRoom(session.id, {
      type: 'unknown:promoted',
      sessionId: session.id,
      unknownId: unk.id,
      item: newItem,
      summary,
      auditLog,
    });
    broadcastGlobal({ type: 'sessions:changed' });

    res.json({ item: newItem, auditLog });
  });

  // Delete unknown barcode item
  app.delete('/api/sessions/:id/unknown/:unknownId', (req: Request, res: Response) => {
    const session = findSession(cleanStr(req.params.id, 80));
    if (!session) {
      res.status(404).json({ error: 'پرونده انبارگردانی یافت نشد.' });
      return;
    }
    const unkIdx = session.unknownItems.findIndex((u) => u.id === cleanStr(req.params.unknownId, 80));
    if (unkIdx === -1) {
      res.status(404).json({ error: 'بارکد ناشناس یافت نشد.' });
      return;
    }
    const [removed] = session.unknownItems.splice(unkIdx, 1);
    const operatorName = cleanStr(req.body?.operatorName || req.query?.operatorName, 80) || 'مدیر انبار';
    const source = cleanSource(req.body?.source || req.query?.source);

    const auditLog = pushAudit(session, {
      action: 'unknown_deleted',
      unknownId: removed.id,
      barcode: removed.barcode,
      itemName: removed.name || `بارکد ${removed.barcode}`,
      previousQty: removed.qty,
      newQty: 0,
      delta: -removed.qty,
      source,
      operatorName,
      summary: `حذف بارکد ناشناس ${removed.barcode} (تعداد قبلی: ${removed.qty})`,
    });

    saveStore();
    const summary = computeSummary(session);
    broadcastToRoom(session.id, {
      type: 'unknown:deleted',
      sessionId: session.id,
      unknownId: removed.id,
      summary,
      auditLog,
    });
    broadcastGlobal({ type: 'sessions:changed' });

    res.json({ ok: true });
  });

  // Create HTTP server & attach WebSocket server strictly on /ws (noServer avoids intercepting other upgrades)
  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (req, socket, head) => {
    try {
      const reqUrl = new URL(req.url || '/', 'http://localhost');
      if (reqUrl.pathname === '/ws') {
        wss.handleUpgrade(req, socket, head, (ws) => {
          wss.emit('connection', ws, req);
        });
      }
    } catch {
      socket.destroy();
    }
  });

  wss.on('connection', (ws, req) => {
    const reqUrl = new URL(req.url || '/ws', 'http://localhost');
    const sessionId = cleanStr(reqUrl.searchParams.get('sessionId'), 80);
    const role = cleanSource(reqUrl.searchParams.get('role'));
    const name = cleanStr(reqUrl.searchParams.get('name'), 80) || (role === 'mobile' ? 'موبایل' : 'سیستم');
    const deviceId = cleanStr(reqUrl.searchParams.get('deviceId'), 80) || genId('dev');

    globalSockets.add(ws);

    let entry: ConnectedSocket | null = null;
    if (sessionId) {
      entry = {
        ws,
        sessionId,
        alive: true,
        client: {
          deviceId,
          name,
          role,
          connectedAt: new Date().toISOString(),
        },
      };
      if (!roomSockets.has(sessionId)) {
        roomSockets.set(sessionId, new Set());
      }
      roomSockets.get(sessionId)!.add(entry);

      const presence = getPresenceForSession(sessionId);
      ws.send(JSON.stringify({ type: 'sync:init', sessionId, presence }));
      broadcastToRoom(sessionId, { type: 'presence:update', sessionId, presence });
      broadcastGlobal({ type: 'sessions:changed' });
    }

    ws.on('pong', () => {
      if (entry) entry.alive = true;
    });

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(String(raw)) as { type?: string; name?: string };
        if (msg.type === 'ping') {
          ws.send(JSON.stringify({ type: 'pong' }));
          return;
        }
        if (msg.type === 'presence:rename' && entry && typeof msg.name === 'string') {
          const updatedName = cleanStr(msg.name, 80);
          if (updatedName) {
            entry.client.name = updatedName;
            broadcastToRoom(entry.sessionId, {
              type: 'presence:update',
              sessionId: entry.sessionId,
              presence: getPresenceForSession(entry.sessionId),
            });
          }
        }
      } catch {
        // ignore malformed frames
      }
    });

    ws.on('close', () => {
      globalSockets.delete(ws);
      if (entry) {
        const set = roomSockets.get(entry.sessionId);
        if (set) {
          set.delete(entry);
          if (set.size === 0) roomSockets.delete(entry.sessionId);
        }
        broadcastToRoom(entry.sessionId, {
          type: 'presence:update',
          sessionId: entry.sessionId,
          presence: getPresenceForSession(entry.sessionId),
        });
        broadcastGlobal({ type: 'sessions:changed' });
      }
    });
  });

  // Periodic heartbeat to clean stale sockets
  const heartbeat = setInterval(() => {
    for (const set of roomSockets.values()) {
      for (const entry of set) {
        if (!entry.alive) {
          entry.ws.terminate();
          continue;
        }
        entry.alive = false;
        entry.ws.ping();
      }
    }
  }, 30_000);

  server.on('close', () => clearInterval(heartbeat));

  // Dev vs Prod asset serving
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        allowedHosts: true,
        ws: {
          server,
          path: '/__vite_ws',
        },
        watch: null,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get(/^(?!\/api\/|\/ws).*/, (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Inventory server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
