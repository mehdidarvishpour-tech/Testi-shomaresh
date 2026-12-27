import React, { useRef, useState } from 'react';
import {
  FileSpreadsheet,
  Upload,
  Download,
  CheckCircle2,
  AlertCircle,
  ArrowLeftRight,
  HardDrive,
} from 'lucide-react';
import type { InventorySession } from '../types';
import { api } from '../utils/api';
import {
  type ColumnMapping,
  type ParsedSheet,
  downloadExcelTemplate,
  exportSessionToExcel,
  guessColumnMapping,
  mapRowsToImportItems,
  parseExcelFile,
} from '../utils/excel';
import { formatNumber } from '../utils/format';

interface ExcelPanelProps {
  session: InventorySession;
  operatorName: string;
  onImported: () => void;
  onWorkbookRestored?: () => void;
}

const FIELD_LABELS: Array<{ key: keyof ColumnMapping; label: string; required?: boolean }> = [
  { key: 'barcode', label: 'بارکد', required: true },
  { key: 'name', label: 'نام کالا', required: true },
  { key: 'systemQty', label: 'موجودی سیستم', required: true },
  { key: 'sku', label: 'کد کالا (SKU)' },
  { key: 'unit', label: 'واحد شمارش' },
  { key: 'category', label: 'دسته‌بندی' },
  { key: 'location', label: 'محل قفسه' },
];

export const ExcelPanel: React.FC<ExcelPanelProps> = ({
  session,
  operatorName,
  onImported,
  onWorkbookRestored,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const restoreInputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [fileName, setFileName] = useState('');
  const [parsed, setParsed] = useState<ParsedSheet | null>(null);
  const [mapping, setMapping] = useState<ColumnMapping | null>(null);
  const [mode, setMode] = useState<'merge' | 'replace'>(
    session.items.length === 0 ? 'replace' : 'merge'
  );
  const [submitting, setSubmitting] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const handleFile = async (file: File) => {
    setFeedback(null);
    try {
      const sheet = await parseExcelFile(file);
      setFileName(file.name);
      setParsed(sheet);
      setMapping(guessColumnMapping(sheet.headers));
    } catch (err) {
      setParsed(null);
      setMapping(null);
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'خواندن فایل اکسل ناموفق بود.',
      });
    }
  };

  const handleRestoreWorkbook = async (file: File) => {
    setFeedback(null);
    setRestoring(true);
    try {
      const buf = await file.arrayBuffer();
      const bytes = new Uint8Array(buf);
      let binary = '';
      const chunkSize = 0x8000;
      for (let i = 0; i < bytes.length; i += chunkSize) {
        binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
      }
      const base64 = btoa(binary);
      const res = await api.restoreWorkbook(base64);
      setFeedback({
        kind: 'ok',
        text: `فایل اکسل اصلی بازیابی شد (${formatNumber(res.sessionsCount)} پرونده).`,
      });
      onWorkbookRestored?.();
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'بازیابی فایل اکسل ناموفق بود.',
      });
    } finally {
      setRestoring(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void handleFile(file);
  };

  const previewResult = parsed && mapping ? mapRowsToImportItems(parsed.rows, mapping) : null;

  const handleConfirmImport = async () => {
    if (!previewResult || previewResult.valid.length === 0) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await api.importCatalog(session.id, {
        items: previewResult.valid,
        mode,
        operatorName,
        fileName: fileName || 'excel-import.xlsx',
      });
      setFeedback({
        kind: 'ok',
        text:
          mode === 'replace'
            ? `ایمپورت انجام شد: ${formatNumber(res.addedCount)} قلم کالا جایگزین و در فایل اکسل ذخیره شد.`
            : `ایمپورت انجام شد: ${formatNumber(res.addedCount)} قلم جدید و ${formatNumber(res.updatedCount)} قلم به‌روزرسانی شد.`,
      });
      setParsed(null);
      setMapping(null);
      setFileName('');
      onImported();
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'خطا در ثبت اطلاعات اکسل',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Master Excel Storage Banner (Database-Free) */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-slate-900 font-semibold text-base">
            <HardDrive className="w-5 h-5 text-teal-700 shrink-0" />
            <span>ذخیره‌سازی مستقیم در فایل اکسل (بدون دیتابیس)</span>
          </div>
          <p className="text-sm text-slate-600 leading-relaxed">
            تمامی پرونده‌ها، شمارش‌های زنده موبایل و سیستم، بارکدهای شناسایی‌نشده و تاریخچه تغییرات مستقیماً در فایل{' '}
            <span className="font-mono text-xs text-slate-800">inventory_data.xlsx</span> ذخیره می‌شوند.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <a
            href="/api/workbook/download"
            download="shomargar-all-data.xlsx"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-teal-700 text-white text-sm font-medium hover:bg-teal-800 transition-colors whitespace-nowrap"
          >
            <Download className="w-4 h-4 shrink-0" />
            <span>دانلود فایل اکسل کل سیستم</span>
          </a>

          <input
            ref={restoreInputRef}
            type="file"
            accept=".xlsx"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleRestoreWorkbook(f);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            disabled={restoring}
            onClick={() => restoreInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-300 bg-white text-slate-800 text-sm font-medium hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
          >
            <Upload className="w-4 h-4 shrink-0" />
            <span>{restoring ? 'در حال بازیابی...' : 'بازیابی از اکسل پشتیبان'}</span>
          </button>
        </div>
      </div>

      {/* Top two-column split: Export session report + Template download */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-slate-900 font-semibold text-base">
              <FileSpreadsheet className="w-5 h-5 text-teal-700 shrink-0" />
              <span>دریافت گزارش اکسل این پرونده</span>
            </div>
            <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
              خروجی فارسی آماده ارائه شامل سه شیت: گزارش شمارش و مغایرت‌ها، لیست بارکدهای شناسایی‌نشده و تاریخچه کامل تغییرات.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => exportSessionToExcel(session)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <Download className="w-4 h-4 shrink-0" />
              <span>دانلود گزارش پرونده (.xlsx)</span>
            </button>
            <span className="text-xs text-slate-500 tabular-nums">
              {formatNumber(session.items.length)} کالا · {formatNumber(session.unknownItems.length)} ناشناس
            </span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-slate-900 font-semibold text-base">
              <ArrowLeftRight className="w-5 h-5 text-teal-700 shrink-0" />
              <span>فایل نمونه ایمپورت سیستم</span>
            </div>
            <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
              هر فایل اکسل یا CSV با ستون‌های دلخواه پشتیبانی می‌شود و پس از آپلود می‌توانید ستون‌ها را با فیلدهای سامانه تطبیق دهید.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => downloadExcelTemplate()}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-300 bg-white text-slate-800 text-sm font-medium hover:bg-slate-50 transition-colors cursor-pointer"
            >
              <Download className="w-4 h-4 shrink-0" />
              <span>دانلود فایل نمونه اکسل</span>
            </button>
          </div>
        </div>
      </div>

      {/* Feedback alert */}
      {feedback && (
        <div
          className={`flex items-center gap-2.5 rounded-xl border px-4 py-3 text-sm ${
            feedback.kind === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          {feedback.kind === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-700" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-700" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Upload Dropzone */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <h3 className="text-base font-semibold text-slate-900 mb-1">
          ایمپورت اطلاعات کالاهای سیستم از اکسل
        </h3>
        <p className="text-sm text-slate-500 mb-4">
          فایل خروجی نرم‌افزار حسابداری یا انبار (فرمت‌های <span className="font-mono">.xlsx</span>،{' '}
          <span className="font-mono">.xls</span> یا <span className="font-mono">.csv</span>) را انتخاب یا رها کنید.
        </p>

        <input
          ref={fileInputRef}
          type="file"
          accept=".xlsx,.xls,.csv"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void handleFile(f);
            e.target.value = '';
          }}
        />

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') fileInputRef.current?.click();
          }}
          className={`flex flex-col items-center justify-center rounded-xl border border-dashed py-10 px-6 text-center transition-colors cursor-pointer ${
            dragging
              ? 'border-teal-600 bg-teal-50/70'
              : 'border-slate-300 bg-slate-50/70 hover:bg-slate-50 hover:border-slate-400'
          }`}
        >
          <div className="w-11 h-11 rounded-xl bg-white border border-slate-200 flex items-center justify-center mb-3 text-teal-700">
            <Upload className="w-5 h-5" />
          </div>
          <p className="text-sm font-medium text-slate-900">
            {fileName ? `فایل انتخاب‌شده: ${fileName}` : 'برای انتخاب فایل اکسل کلیک کنید یا فایل را اینجا رها کنید'}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            اعداد فارسی و انگلیسی در بارکد و موجودی به‌صورت خودکار یکسان‌سازی می‌شوند
          </p>
        </div>

        {/* Column Mapping & Preview */}
        {parsed && mapping && previewResult && (
          <div className="mt-6 pt-6 border-t border-slate-200 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h4 className="text-sm font-semibold text-slate-900">
                  تطبیق ستون‌های فایل «{parsed.sheetName}»
                </h4>
                <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                  {formatNumber(parsed.rows.length)} ردیف خوانده شد ·{' '}
                  {formatNumber(previewResult.valid.length)} ردیف معتبر
                  {previewResult.skipped > 0
                    ? ` · ${formatNumber(previewResult.skipped)} ردیف ناقص نادیده گرفته می‌شود`
                    : ''}
                </p>
              </div>
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setMode('merge')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    mode === 'merge'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  ادغام و به‌روزرسانی
                </button>
                <button
                  type="button"
                  onClick={() => setMode('replace')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    mode === 'replace'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  جایگزینی کل لیست
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {FIELD_LABELS.map(({ key, label, required }) => (
                <label key={key} className="block">
                  <span className="text-xs font-medium text-slate-700 mb-1 block">
                    {label} {required ? <span className="text-rose-600">*</span> : ''}
                  </span>
                  <select
                    value={mapping[key]}
                    onChange={(e) => setMapping({ ...mapping, [key]: e.target.value })}
                    className="w-full h-10 rounded-lg border border-slate-300 bg-white px-2.5 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/15"
                  >
                    <option value="">— انتخاب نشده —</option>
                    {parsed.headers.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>

            {/* Sample rows preview */}
            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-sm text-right">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                  <tr>
                    <th className="py-2.5 px-3 font-medium">بارکد</th>
                    <th className="py-2.5 px-3 font-medium">نام کالا</th>
                    <th className="py-2.5 px-3 font-medium">واحد</th>
                    <th className="py-2.5 px-3 font-medium">محل</th>
                    <th className="py-2.5 px-3 font-medium text-left">موجودی سیستم</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {previewResult.valid.slice(0, 6).map((item, idx) => (
                    <tr key={`${item.barcode}-${idx}`} className="hover:bg-slate-50/60">
                      <td className="py-2 px-3 font-mono text-xs text-slate-700 tabular-nums">
                        {item.barcode}
                      </td>
                      <td className="py-2 px-3 text-slate-900">{item.name}</td>
                      <td className="py-2 px-3 text-slate-600">{item.unit}</td>
                      <td className="py-2 px-3 text-slate-500 font-mono text-xs">
                        {item.location || '—'}
                      </td>
                      <td className="py-2 px-3 text-left font-mono tabular-nums font-medium text-slate-900">
                        {formatNumber(item.systemQty)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {previewResult.valid.length > 6 && (
              <p className="text-xs text-slate-500 tabular-nums">
                نمایش ۶ ردیف اول از مجموع {formatNumber(previewResult.valid.length)} کالای آماده ایمپورت.
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <p className="text-xs text-slate-600">
                {mode === 'replace'
                  ? 'توجه: با جایگزینی، لیست کالاهای فعلی پرونده با فایل جدید جایگزین می‌شود.'
                  : 'بارکدهای تکراری به‌روزرسانی می‌شوند و مقادیر شمارش‌شده قبلی حفظ می‌گردد.'}
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setParsed(null);
                    setMapping(null);
                    setFileName('');
                  }}
                  className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  انصراف
                </button>
                <button
                  type="button"
                  disabled={submitting || previewResult.valid.length === 0}
                  onClick={() => void handleConfirmImport()}
                  className="px-5 py-2 rounded-lg bg-teal-700 text-white text-sm font-medium hover:bg-teal-800 disabled:opacity-50 transition-colors cursor-pointer"
                >
                  {submitting
                    ? 'در حال ثبت...'
                    : `ثبت ${formatNumber(previewResult.valid.length)} قلم کالا`}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
