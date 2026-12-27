import * as XLSX from 'xlsx';
import type { ImportItemInput, InventorySession } from '../types';
import { getActionLabel, getSourceLabel, normalizeBarcode, parseLocalizedNumber } from './format';

export interface ParsedSheet {
  headers: string[];
  rows: Record<string, string>[];
  sheetName: string;
}

export interface ColumnMapping {
  barcode: string;
  name: string;
  systemQty: string;
  sku: string;
  unit: string;
  category: string;
  location: string;
}

const COLUMN_HINTS: Record<keyof ColumnMapping, string[]> = {
  barcode: ['بارکد', 'barcode', 'ean', 'upc', 'کد بارکد', 'کد میله ای', 'gtin'],
  name: ['نام کالا', 'شرح کالا', 'نام', 'عنوان', 'کالا', 'name', 'title', 'description', 'product'],
  systemQty: ['موجودی سیستم', 'موجودی', 'تعداد سیستم', 'تعداد', 'مقدار', 'qty', 'quantity', 'stock', 'system_qty', 'systemqty', 'count'],
  sku: ['کد کالا', 'sku', 'code', 'کد سیستم', 'شناسه'],
  unit: ['واحد', 'unit', 'uom', 'مقیاس'],
  category: ['گروه', 'دسته', 'دسته‌بندی', 'category', 'group'],
  location: ['محل', 'قفسه', 'راهرو', 'جایگاه', 'location', 'bin', 'shelf', 'rack'],
};

export function guessColumnMapping(headers: string[]): ColumnMapping {
  const mapping: ColumnMapping = {
    barcode: '',
    name: '',
    systemQty: '',
    sku: '',
    unit: '',
    category: '',
    location: '',
  };

  const lowerHeaders = headers.map((h) => ({ raw: h, norm: h.trim().toLowerCase() }));

  (Object.keys(COLUMN_HINTS) as Array<keyof ColumnMapping>).forEach((field) => {
    const hints = COLUMN_HINTS[field];
    // Exact match first
    const exact = lowerHeaders.find((h) => hints.some((hint) => h.norm === hint));
    if (exact) {
      mapping[field] = exact.raw;
      return;
    }
    // Substring match next
    const partial = lowerHeaders.find((h) => hints.some((hint) => h.norm.includes(hint)));
    if (partial) {
      mapping[field] = partial.raw;
    }
  });

  // Fallback by position if totally unrecognizable headers
  if (!mapping.barcode && headers[0]) mapping.barcode = headers[0];
  if (!mapping.name && headers[1]) mapping.name = headers[1];
  if (!mapping.systemQty && headers[2]) mapping.systemQty = headers[2];

  return mapping;
}

export async function parseExcelFile(file: File): Promise<ParsedSheet> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) {
    throw new Error('فایل اکسل خالی است و هیچ شیتی ندارد.');
  }
  const sheet = workbook.Sheets[sheetName];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
    defval: '',
    raw: false,
  });

  if (rawRows.length === 0) {
    throw new Error('هیچ ردیف اطلاعاتی در شیت اول یافت نشد.');
  }

  const headerSet = new Set<string>();
  rawRows.forEach((row) => {
    Object.keys(row).forEach((key) => {
      if (key && !key.startsWith('__EMPTY')) {
        headerSet.add(key);
      }
    });
  });

  const headers = Array.from(headerSet);
  const rows = rawRows.map((row) => {
    const normalized: Record<string, string> = {};
    headers.forEach((h) => {
      normalized[h] = String(row[h] ?? '').trim();
    });
    return normalized;
  });

  return { headers, rows, sheetName };
}

export function mapRowsToImportItems(
  rows: Record<string, string>[],
  mapping: ColumnMapping
): { valid: ImportItemInput[]; skipped: number } {
  const valid: ImportItemInput[] = [];
  let skipped = 0;

  for (const row of rows) {
    const barcode = normalizeBarcode(row[mapping.barcode] ?? '');
    const name = String(row[mapping.name] ?? '').trim();
    if (!barcode || !name) {
      skipped += 1;
      continue;
    }
    const systemQty = Math.max(0, parseLocalizedNumber(row[mapping.systemQty] ?? '0', 0));
    valid.push({
      barcode,
      name,
      systemQty,
      sku: mapping.sku ? String(row[mapping.sku] ?? '').trim() : '',
      unit: mapping.unit ? String(row[mapping.unit] ?? '').trim() || 'عدد' : 'عدد',
      category: mapping.category ? String(row[mapping.category] ?? '').trim() : '',
      location: mapping.location ? String(row[mapping.location] ?? '').trim() : '',
    });
  }

  return { valid, skipped };
}

export function downloadExcelTemplate(): void {
  const sampleRows = [
    {
      'بارکد': '6260123456789',
      'کد کالا': 'SKU-1001',
      'نام کالا': 'برنج هاشمی درجه یک ۱۰ کیلویی',
      'واحد': 'کیسه',
      'دسته‌بندی': 'خواربار',
      'محل قفسه': 'A-01',
      'موجودی سیستم': 24,
    },
    {
      'بارکد': '6260123456796',
      'کد کالا': 'SKU-1002',
      'نام کالا': 'روغن مایع آفتابگردان ۱.۸ لیتری',
      'واحد': 'بطری',
      'دسته‌بندی': 'روغن',
      'محل قفسه': 'A-02',
      'موجودی سیستم': 40,
    },
    {
      'بارکد': '6260123456802',
      'کد کالا': 'SKU-1003',
      'نام کالا': 'شکر سفید بسته ۱ کیلویی',
      'واحد': 'بسته',
      'دسته‌بندی': 'خواربار',
      'محل قفسه': 'B-01',
      'موجودی سیستم': 55,
    },
  ];
  const ws = XLSX.utils.json_to_sheet(sampleRows);
  ws['!cols'] = [
    { wch: 18 },
    { wch: 12 },
    { wch: 34 },
    { wch: 10 },
    { wch: 14 },
    { wch: 12 },
    { wch: 16 },
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'کالاهای سیستم');
  XLSX.writeFile(wb, 'sample-inventory-template.xlsx');
}

export function exportSessionToExcel(session: InventorySession): void {
  const wb = XLSX.utils.book_new();

  const countedRows = session.items.map((item) => {
    const variance = item.isCounted ? item.countedQty - item.systemQty : -item.systemQty;
    const status = !item.isCounted
      ? 'شمارش‌نشده'
      : variance === 0
      ? 'مطابق'
      : variance > 0
      ? 'مازاد'
      : 'کسری';
    return {
      'بارکد': item.barcode,
      'کد کالا': item.sku,
      'نام کالا': item.name,
      'دسته‌بندی': item.category,
      'محل': item.location,
      'واحد': item.unit,
      'موجودی سیستم': item.systemQty,
      'شمارش‌شده': item.isCounted ? item.countedQty : 0,
      'مغایرت': variance,
      'وضعیت': status,
      'تعداد دفعات اسکن': item.scanCount,
      'منبع آخرین ثبت': getSourceLabel(item.lastSource),
      'اپراتور': item.lastOperator || '',
      'زمان آخرین ثبت': item.lastCountedAt ? new Date(item.lastCountedAt).toLocaleString('fa-IR') : '',
      'یادداشت': item.note,
    };
  });

  const wsMain = XLSX.utils.json_to_sheet(countedRows);
  wsMain['!cols'] = [
    { wch: 18 }, { wch: 12 }, { wch: 32 }, { wch: 14 }, { wch: 10 },
    { wch: 10 }, { wch: 14 }, { wch: 14 }, { wch: 12 }, { wch: 12 },
    { wch: 14 }, { wch: 14 }, { wch: 16 }, { wch: 20 }, { wch: 26 },
  ];
  XLSX.utils.book_append_sheet(wb, wsMain, 'گزارش شمارش');

  const unknownRows = session.unknownItems.map((u) => ({
    'بارکد': u.barcode,
    'نام ثبت‌شده': u.name || 'نامشخص',
    'تعداد شمارش‌شده': u.qty,
    'دفعات اسکن': u.scanCount,
    'منبع': getSourceLabel(u.lastSource),
    'اپراتور': u.lastOperator,
    'زمان ثبت': new Date(u.updatedAt).toLocaleString('fa-IR'),
    'یادداشت': u.note,
  }));
  const wsUnknown = XLSX.utils.json_to_sheet(
    unknownRows.length > 0 ? unknownRows : [{ 'پیام': 'هیچ بارکد شناسایی‌نشده‌ای ثبت نشده است.' }]
  );
  XLSX.utils.book_append_sheet(wb, wsUnknown, 'بارکدهای ناشناس');

  const auditRows = session.auditLogs.map((log) => ({
    'زمان': new Date(log.timestamp).toLocaleString('fa-IR'),
    'عملیات': getActionLabel(log.action),
    'بارکد': log.barcode || '',
    'کالا': log.itemName || '',
    'مقدار قبلی': log.previousQty ?? '',
    'مقدار جدید': log.newQty ?? '',
    'تغییر': log.delta ?? '',
    'منبع': getSourceLabel(log.source),
    'اپراتور': log.operatorName,
    'دلیل / توضیح': log.reason || log.summary,
  }));
  const wsAudit = XLSX.utils.json_to_sheet(auditRows);
  XLSX.utils.book_append_sheet(wb, wsAudit, 'تاریخچه تغییرات');

  const safeName = session.name.replace(/[\\/:*?"<>|]/g, '-').slice(0, 40) || 'inventory';
  XLSX.writeFile(wb, `گزارش-انبارگردانی-${safeName}.xlsx`);
}

export type ReportColumnKey =
  | 'barcode'
  | 'sku'
  | 'name'
  | 'category'
  | 'location'
  | 'unit'
  | 'systemQty'
  | 'countedQty'
  | 'variance'
  | 'variancePct'
  | 'status'
  | 'scanCount'
  | 'lastSource'
  | 'lastOperator'
  | 'lastCountedAt'
  | 'note';

export interface ReportColumnDef {
  key: ReportColumnKey;
  label: string;
  numeric?: boolean;
  width: number;
}

export const REPORT_COLUMNS: ReportColumnDef[] = [
  { key: 'barcode', label: 'بارکد', width: 18 },
  { key: 'sku', label: 'کد کالا', width: 12 },
  { key: 'name', label: 'نام کالا', width: 32 },
  { key: 'category', label: 'دسته‌بندی', width: 15 },
  { key: 'location', label: 'محل قفسه', width: 12 },
  { key: 'unit', label: 'واحد', width: 10 },
  { key: 'systemQty', label: 'موجودی سیستم', numeric: true, width: 14 },
  { key: 'countedQty', label: 'تعداد شمارش', numeric: true, width: 14 },
  { key: 'variance', label: 'مغایرت', numeric: true, width: 12 },
  { key: 'variancePct', label: 'درصد مغایرت', numeric: true, width: 14 },
  { key: 'status', label: 'وضعیت', width: 14 },
  { key: 'scanCount', label: 'دفعات اسکن', numeric: true, width: 12 },
  { key: 'lastSource', label: 'منبع ثبت', width: 12 },
  { key: 'lastOperator', label: 'اپراتور', width: 16 },
  { key: 'lastCountedAt', label: 'زمان آخرین ثبت', width: 20 },
  { key: 'note', label: 'یادداشت', width: 26 },
];

export type ReportRowScope =
  | 'all'
  | 'counted'
  | 'uncounted'
  | 'variance'
  | 'shortage'
  | 'surplus'
  | 'matched';

export interface UnifiedReportRow {
  rowId: string;
  isUnknown: boolean;
  barcode: string;
  sku: string;
  name: string;
  category: string;
  location: string;
  unit: string;
  systemQty: number;
  countedQty: number;
  variance: number;
  variancePct: string;
  status: string;
  scanCount: number;
  lastSource: string;
  lastOperator: string;
  lastCountedAt: string;
  note: string;
}

export function buildUnifiedReportRows(
  session: InventorySession,
  scope: ReportRowScope,
  options?: { category?: string; includeUnknown?: boolean }
): UnifiedReportRow[] {
  const category = options?.category?.trim() || '';
  const rows: UnifiedReportRow[] = [];

  for (const item of session.items) {
    if (category && (item.category || 'عمومی') !== category) continue;
    const countedQty = item.isCounted ? item.countedQty : 0;
    const variance = Math.round((countedQty - item.systemQty) * 1000) / 1000;
    const isShortage = item.isCounted && variance < -0.0001;
    const isSurplus = item.isCounted && variance > 0.0001;
    const isMatched = item.isCounted && Math.abs(variance) < 0.0001;

    if (scope === 'counted' && !item.isCounted) continue;
    if (scope === 'uncounted' && item.isCounted) continue;
    if (scope === 'variance' && (!item.isCounted || isMatched)) continue;
    if (scope === 'shortage' && !isShortage) continue;
    if (scope === 'surplus' && !isSurplus) continue;
    if (scope === 'matched' && !isMatched) continue;

    const status = !item.isCounted
      ? 'شمارش‌نشده'
      : isMatched
      ? 'مطابق'
      : isSurplus
      ? 'مازاد'
      : 'کسری';

    const pct =
      !item.isCounted || item.systemQty === 0
        ? item.isCounted && variance > 0
          ? '+100%'
          : '—'
        : `${variance > 0 ? '+' : ''}${Math.round((variance / item.systemQty) * 1000) / 10}%`;

    rows.push({
      rowId: item.id,
      isUnknown: false,
      barcode: item.barcode,
      sku: item.sku,
      name: item.name,
      category: item.category || 'عمومی',
      location: item.location || '—',
      unit: item.unit,
      systemQty: item.systemQty,
      countedQty,
      variance: item.isCounted ? variance : -item.systemQty,
      variancePct: pct,
      status,
      scanCount: item.scanCount,
      lastSource: getSourceLabel(item.lastSource),
      lastOperator: item.lastOperator || '—',
      lastCountedAt: item.lastCountedAt
        ? new Date(item.lastCountedAt).toLocaleString('fa-IR')
        : '—',
      note: item.note || '',
    });
  }

  if (options?.includeUnknown && !category) {
    for (const u of session.unknownItems) {
      rows.push({
        rowId: u.id,
        isUnknown: true,
        barcode: u.barcode,
        sku: '—',
        name: u.name || 'بارکد شناسایی‌نشده',
        category: 'شناسایی‌نشده',
        location: '—',
        unit: 'عدد',
        systemQty: 0,
        countedQty: u.qty,
        variance: u.qty,
        variancePct: '—',
        status: 'ناشناس',
        scanCount: u.scanCount,
        lastSource: getSourceLabel(u.lastSource),
        lastOperator: u.lastOperator || '—',
        lastCountedAt: new Date(u.updatedAt).toLocaleString('fa-IR'),
        note: u.note || '',
      });
    }
  }

  return rows;
}

export function exportCustomReportExcel(
  title: string,
  rows: UnifiedReportRow[],
  selectedKeys: ReportColumnKey[],
  filePrefix = 'custom-report'
): void {
  const defs = selectedKeys
    .map((k) => REPORT_COLUMNS.find((c) => c.key === k))
    .filter((d): d is ReportColumnDef => !!d);
  if (defs.length === 0) return;

  const sheetRows = rows.map((row) => {
    const record: Record<string, string | number> = {};
    for (const def of defs) {
      record[def.label] = row[def.key];
    }
    return record;
  });

  const ws = XLSX.utils.json_to_sheet(
    sheetRows.length > 0 ? sheetRows : [{ 'پیام': 'موردی با فیلتر انتخاب‌شده یافت نشد.' }]
  );
  ws['!cols'] = defs.map((d) => ({ wch: d.width }));

  const wb = XLSX.utils.book_new();
  const safeSheet = title.replace(/[\\/:*?[\]]/g, ' ').trim().slice(0, 28) || 'گزارش';
  XLSX.utils.book_append_sheet(wb, ws, safeSheet);

  const safeFile = (title || filePrefix).replace(/[\\/:*?"<>|]/g, '-').slice(0, 42);
  XLSX.writeFile(wb, `${safeFile}.xlsx`);
}

export function exportCustomReportCsv(
  title: string,
  rows: UnifiedReportRow[],
  selectedKeys: ReportColumnKey[]
): void {
  const defs = selectedKeys
    .map((k) => REPORT_COLUMNS.find((c) => c.key === k))
    .filter((d): d is ReportColumnDef => !!d);
  if (defs.length === 0) return;

  const escapeCsv = (val: string | number) => {
    const s = String(val ?? '');
    if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  };

  const lines = [
    defs.map((d) => escapeCsv(d.label)).join(','),
    ...rows.map((row) => defs.map((d) => escapeCsv(row[d.key])).join(',')),
  ];

  // UTF-8 BOM ensures Persian text displays cleanly in Microsoft Excel
  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${(title || 'report').replace(/[\\/:*?"<>|]/g, '-').slice(0, 42)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportFinalResultWorkbook(session: InventorySession): void {
  const wb = XLSX.utils.book_new();
  const allRows = buildUnifiedReportRows(session, 'all');
  const shortageRows = buildUnifiedReportRows(session, 'shortage');
  const surplusRows = buildUnifiedReportRows(session, 'surplus');
  const uncountedRows = buildUnifiedReportRows(session, 'uncounted');

  const toSheet = (rows: UnifiedReportRow[], keys: ReportColumnKey[]) => {
    const defs = keys
      .map((k) => REPORT_COLUMNS.find((c) => c.key === k))
      .filter((d): d is ReportColumnDef => !!d);
    const data = rows.map((row) => {
      const obj: Record<string, string | number> = {};
      for (const d of defs) obj[d.label] = row[d.key];
      return obj;
    });
    const ws = XLSX.utils.json_to_sheet(
      data.length > 0 ? data : [{ 'نتیجه': 'موردی در این بخش ثبت نشده است.' }]
    );
    ws['!cols'] = defs.map((d) => ({ wch: d.width }));
    return ws;
  };

  const summarySheet = XLSX.utils.json_to_sheet([
    { 'عنوان': 'نام پرونده', 'مقدار': session.name },
    { 'عنوان': 'انبار / شعبه', 'مقدار': session.warehouse },
    { 'عنوان': 'وضعیت پرونده', 'مقدار': session.status === 'closed' ? 'بسته شده (نهایی)' : 'در حال شمارش' },
    { 'عنوان': 'کل اقلام سیستم', 'مقدار': session.totalItems },
    { 'عنوان': 'اقلام شمارش‌شده', 'مقدار': session.countedItems },
    { 'عنوان': 'اقلام شمارش‌نشده', 'مقدار': session.uncountedItems },
    { 'عنوان': 'اقلام مطابق', 'مقدار': session.matchedItems },
    { 'عنوان': 'اقلام دارای کسری', 'مقدار': shortageRows.length },
    { 'عنوان': 'جمع مقدار کسری', 'مقدار': shortageRows.reduce((s, r) => s + r.variance, 0) },
    { 'عنوان': 'اقلام دارای مازاد', 'مقدار': surplusRows.length },
    { 'عنوان': 'جمع مقدار مازاد', 'مقدار': surplusRows.reduce((s, r) => s + r.variance, 0) },
    { 'عنوان': 'بارکدهای شناسایی‌نشده', 'مقدار': session.unknownItems.length },
    { 'عنوان': 'مجموع موجودی سیستم', 'مقدار': session.totalSystemQty },
    { 'عنوان': 'مجموع شمارش‌شده', 'مقدار': session.totalCountedQty },
    { 'عنوان': 'اختلاف خالص', 'مقدار': session.netVariance },
  ]);
  summarySheet['!cols'] = [{ wch: 28 }, { wch: 36 }];
  XLSX.utils.book_append_sheet(wb, summarySheet, 'خلاصه نتیجه');

  const fullKeys: ReportColumnKey[] = [
    'barcode', 'sku', 'name', 'category', 'location', 'unit',
    'systemQty', 'countedQty', 'variance', 'variancePct', 'status',
    'lastSource', 'lastOperator', 'lastCountedAt', 'note',
  ];
  XLSX.utils.book_append_sheet(wb, toSheet(allRows, fullKeys), 'نتیجه کامل');

  const varKeys: ReportColumnKey[] = [
    'barcode', 'sku', 'name', 'location', 'unit',
    'systemQty', 'countedQty', 'variance', 'variancePct', 'lastOperator', 'note',
  ];
  XLSX.utils.book_append_sheet(wb, toSheet(shortageRows, varKeys), 'کسری‌ها');
  XLSX.utils.book_append_sheet(wb, toSheet(surplusRows, varKeys), 'مازادها');
  XLSX.utils.book_append_sheet(wb, toSheet(uncountedRows, ['barcode', 'sku', 'name', 'location', 'unit', 'systemQty']), 'شمارش‌نشده‌ها');

  const unkData = session.unknownItems.map((u) => ({
    'بارکد': u.barcode,
    'نام ثبت‌شده': u.name || 'نامشخص',
    'تعداد': u.qty,
    'اپراتور': u.lastOperator,
    'منبع': getSourceLabel(u.lastSource),
    'یادداشت': u.note,
  }));
  const wsUnk = XLSX.utils.json_to_sheet(
    unkData.length > 0 ? unkData : [{ 'نتیجه': 'بارکد شناسایی‌نشده‌ای وجود ندارد.' }]
  );
  wsUnk['!cols'] = [{ wch: 18 }, { wch: 26 }, { wch: 10 }, { wch: 16 }, { wch: 12 }, { wch: 26 }];
  XLSX.utils.book_append_sheet(wb, wsUnk, 'بارکدهای ناشناس');

  const safeName = session.name.replace(/[\\/:*?"<>|]/g, '-').slice(0, 40) || 'inventory';
  XLSX.writeFile(wb, `نتیجه-نهایی-انبارگردانی-${safeName}.xlsx`);
}
