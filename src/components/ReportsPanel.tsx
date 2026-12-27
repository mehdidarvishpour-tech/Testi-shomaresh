import React, { useMemo, useState } from 'react';
import {
  TrendingDown,
  TrendingUp,
  FileSpreadsheet,
  SlidersHorizontal,
  Download,
  Printer,
  ChevronRight,
  ChevronLeft,
  Save,
  Trash2,
  Check,
} from 'lucide-react';
import type { InventorySession } from '../types';
import {
  REPORT_COLUMNS,
  type ReportColumnKey,
  type ReportRowScope,
  buildUnifiedReportRows,
  exportCustomReportCsv,
  exportCustomReportExcel,
  exportFinalResultWorkbook,
} from '../utils/excel';
import { formatNumber, formatSigned } from '../utils/format';

interface ReportsPanelProps {
  session: InventorySession;
}

type ReportSubTab = 'variance' | 'exports' | 'builder';
type VarianceFilter = 'variance' | 'shortage' | 'surplus' | 'matched' | 'uncounted';

interface SavedTemplate {
  id: string;
  name: string;
  scope: ReportRowScope;
  columns: ReportColumnKey[];
  includeUnknown: boolean;
}

const TEMPLATES_KEY = 'shomargar_report_templates_v1';

const DEFAULT_COLUMNS: ReportColumnKey[] = [
  'barcode',
  'name',
  'systemQty',
  'countedQty',
  'variance',
  'status',
];

function loadSavedTemplates(): SavedTemplate[] {
  try {
    const raw = localStorage.getItem(TEMPLATES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function persistTemplates(list: SavedTemplate[]): void {
  try {
    localStorage.setItem(TEMPLATES_KEY, JSON.stringify(list));
  } catch {
    // ignore storage errors
  }
}

export const ReportsPanel: React.FC<ReportsPanelProps> = ({ session }) => {
  const [subTab, setSubTab] = useState<ReportSubTab>('variance');
  const [varianceFilter, setVarianceFilter] = useState<VarianceFilter>('variance');
  const [sortByAbsDesc, setSortByAbsDesc] = useState(true);

  // Custom Report Builder state
  const [reportTitle, setReportTitle] = useState('گزارش سفارشی انبارگردانی');
  const [scope, setScope] = useState<ReportRowScope>('all');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [includeUnknown, setIncludeUnknown] = useState(false);
  const [selectedCols, setSelectedCols] = useState<ReportColumnKey[]>(DEFAULT_COLUMNS);
  const [templates, setTemplates] = useState<SavedTemplate[]>(() => loadSavedTemplates());
  const [templateName, setTemplateName] = useState('');

  const categories = useMemo(() => {
    const set = new Set<string>();
    session.items.forEach((i) => set.add(i.category || 'عمومی'));
    return Array.from(set).sort();
  }, [session.items]);

  const shortageRows = useMemo(() => buildUnifiedReportRows(session, 'shortage'), [session]);
  const surplusRows = useMemo(() => buildUnifiedReportRows(session, 'surplus'), [session]);
  const matchedRows = useMemo(() => buildUnifiedReportRows(session, 'matched'), [session]);
  const uncountedRows = useMemo(() => buildUnifiedReportRows(session, 'uncounted'), [session]);

  const shortageTotal = shortageRows.reduce((s, r) => s + r.variance, 0);
  const surplusTotal = surplusRows.reduce((s, r) => s + r.variance, 0);

  const displayedVarianceRows = useMemo(() => {
    const base = buildUnifiedReportRows(session, varianceFilter);
    return [...base].sort((a, b) =>
      sortByAbsDesc
        ? Math.abs(b.variance) - Math.abs(a.variance)
        : a.variance - b.variance
    );
  }, [session, varianceFilter, sortByAbsDesc]);

  const customRows = useMemo(
    () =>
      buildUnifiedReportRows(session, scope, {
        category: categoryFilter,
        includeUnknown,
      }),
    [session, scope, categoryFilter, includeUnknown]
  );

  const toggleColumn = (key: ReportColumnKey) => {
    setSelectedCols((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const moveColumn = (index: number, dir: -1 | 1) => {
    setSelectedCols((prev) => {
      const target = index + dir;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const temp = copy[index];
      copy[index] = copy[target];
      copy[target] = temp;
      return copy;
    });
  };

  const handleSaveTemplate = () => {
    const name = templateName.trim() || reportTitle.trim();
    if (!name || selectedCols.length === 0) return;
    const next: SavedTemplate[] = [
      {
        id: `tpl-${Date.now()}`,
        name,
        scope,
        columns: selectedCols,
        includeUnknown,
      },
      ...templates.slice(0, 11),
    ];
    setTemplates(next);
    persistTemplates(next);
    setTemplateName('');
  };

  const handleDeleteTemplate = (id: string) => {
    const next = templates.filter((t) => t.id !== id);
    setTemplates(next);
    persistTemplates(next);
  };

  const scopeOptions: Array<{ id: ReportRowScope; label: string }> = [
    { id: 'all', label: 'همه کالاها' },
    { id: 'counted', label: 'فقط شمارش‌شده' },
    { id: 'uncounted', label: 'فقط شمارش‌نشده' },
    { id: 'variance', label: 'فقط دارای مغایرت' },
    { id: 'shortage', label: 'فقط کسری' },
    { id: 'surplus', label: 'فقط مازاد' },
    { id: 'matched', label: 'فقط مطابق' },
  ];

  const customSystemTotal = customRows.reduce((s, r) => s + r.systemQty, 0);
  const customCountedTotal = customRows.reduce((s, r) => s + r.countedQty, 0);
  const customVarianceTotal = customRows.reduce((s, r) => s + r.variance, 0);

  return (
    <div className="space-y-5">
      {/* Sub-navigation tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl">
          <button
            type="button"
            onClick={() => setSubTab('variance')}
            className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
              subTab === 'variance'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <TrendingDown className="w-4 h-4 shrink-0" />
            <span>گزارش کسری و مازاد</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('builder')}
            className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
              subTab === 'builder'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <SlidersHorizontal className="w-4 h-4 shrink-0" />
            <span>گزارش‌ساز سلیقه‌ای</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('exports')}
            className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
              subTab === 'exports'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <FileSpreadsheet className="w-4 h-4 shrink-0" />
            <span>اکسل خروجی نتیجه</span>
          </button>
        </div>
      </div>

      {/* SUB-TAB 1: SHORTAGE & SURPLUS REPORTS */}
      {subTab === 'variance' && (
        <div className="space-y-5">
          {/* Variance Summary KPI Strip */}
          <div className="bg-white border border-slate-200 rounded-xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x lg:divide-x-reverse divide-slate-200">
            <div className="p-5">
              <div className="text-xs text-rose-700 inline-flex items-center gap-1">
                <TrendingDown className="w-3.5 h-3.5" />
                <span>اقلام دارای کسری</span>
              </div>
              <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-rose-700">
                {formatNumber(shortageRows.length)}
              </div>
              <div className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
                مجموع کسری: {formatSigned(shortageTotal)}
              </div>
            </div>
            <div className="p-5">
              <div className="text-xs text-teal-800 inline-flex items-center gap-1">
                <TrendingUp className="w-3.5 h-3.5" />
                <span>اقلام دارای مازاد</span>
              </div>
              <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-teal-800">
                {formatNumber(surplusRows.length)}
              </div>
              <div className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
                مجموع مازاد: {formatSigned(surplusTotal)}
              </div>
            </div>
            <div className="p-5">
              <div className="text-xs text-emerald-700">اقلام مطابق با سیستم</div>
              <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-emerald-700">
                {formatNumber(matchedRows.length)}
              </div>
              <div className="text-xs text-slate-500 mt-1 tabular-nums">
                شمارش‌نشده: {formatNumber(uncountedRows.length)} قلم
              </div>
            </div>
            <div className="p-5">
              <div className="text-xs text-slate-500">اختلاف خالص کل</div>
              <div
                className={`mt-1.5 text-2xl font-bold font-mono tabular-nums ${
                  session.netVariance === 0
                    ? 'text-emerald-700'
                    : session.netVariance > 0
                    ? 'text-teal-800'
                    : 'text-rose-700'
                }`}
              >
                {formatSigned(session.netVariance)}
              </div>
              <div className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
                {formatNumber(session.totalCountedQty)} از {formatNumber(session.totalSystemQty)}
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
                {(
                  [
                    { id: 'variance', label: 'همه مغایرت‌ها' },
                    { id: 'shortage', label: `کسری (${formatNumber(shortageRows.length)})` },
                    { id: 'surplus', label: `مازاد (${formatNumber(surplusRows.length)})` },
                    { id: 'matched', label: `مطابق (${formatNumber(matchedRows.length)})` },
                    { id: 'uncounted', label: `شمارش‌نشده (${formatNumber(uncountedRows.length)})` },
                  ] as Array<{ id: VarianceFilter; label: string }>
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setVarianceFilter(t.id)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      varianceFilter === t.id
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSortByAbsDesc((p) => !p)}
                  className="h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                >
                  مرتب‌سازی: {sortByAbsDesc ? 'بیشترین اختلاف' : 'کمترین اختلاف'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    exportCustomReportExcel(
                      `گزارش-${varianceFilter}-${session.name}`,
                      displayedVarianceRows,
                      [
                        'barcode',
                        'sku',
                        'name',
                        'location',
                        'unit',
                        'systemQty',
                        'countedQty',
                        'variance',
                        'variancePct',
                        'status',
                        'lastOperator',
                        'note',
                      ]
                    )
                  }
                  className="h-9 px-3 rounded-lg bg-teal-700 text-white text-xs font-medium hover:bg-teal-800 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>دانلود اکسل</span>
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>چاپ</span>
                </button>
              </div>
            </div>

            {displayedVarianceRows.length === 0 ? (
              <div className="py-14 text-center text-sm text-slate-500">
                موردی در این دسته‌بندی یافت نشد.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-right">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                    <tr>
                      <th className="py-2.5 px-4 font-medium">بارکد</th>
                      <th className="py-2.5 px-4 font-medium">نام کالا</th>
                      <th className="py-2.5 px-4 font-medium text-left">موجودی سیستم</th>
                      <th className="py-2.5 px-4 font-medium text-left">شمارش</th>
                      <th className="py-2.5 px-4 font-medium text-left">مغایرت</th>
                      <th className="py-2.5 px-4 font-medium text-left">درصد</th>
                      <th className="py-2.5 px-4 font-medium">اپراتور</th>
                      <th className="py-2.5 px-4 font-medium">یادداشت</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {displayedVarianceRows.map((row) => (
                      <tr key={row.rowId} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-4 font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                          {row.barcode}
                        </td>
                        <td className="py-2.5 px-4 min-w-[200px]">
                          <div className="font-medium text-slate-900">{row.name}</div>
                          <div className="text-[11px] text-slate-500">
                            {row.category} · {row.location}
                          </div>
                        </td>
                        <td className="py-2.5 px-4 text-left font-mono tabular-nums text-slate-600">
                          {formatNumber(row.systemQty)}
                        </td>
                        <td className="py-2.5 px-4 text-left font-mono tabular-nums font-semibold text-slate-900">
                          {row.status === 'شمارش‌نشده' ? '—' : formatNumber(row.countedQty)}
                        </td>
                        <td
                          className={`py-2.5 px-4 text-left font-mono tabular-nums font-semibold whitespace-nowrap ${
                            row.status === 'مطابق'
                              ? 'text-emerald-700'
                              : row.variance > 0
                              ? 'text-teal-700'
                              : 'text-rose-700'
                          }`}
                        >
                          {row.status === 'مطابق' ? '0 (مطابق)' : formatSigned(row.variance)}
                        </td>
                        <td className="py-2.5 px-4 text-left font-mono tabular-nums text-xs text-slate-500 whitespace-nowrap">
                          {row.variancePct}
                        </td>
                        <td className="py-2.5 px-4 text-xs text-slate-600 whitespace-nowrap">
                          {row.lastOperator}
                        </td>
                        <td className="py-2.5 px-4 text-xs text-slate-500 max-w-[200px] truncate">
                          {row.note || '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUB-TAB 2: CUSTOM REPORT BUILDER */}
      {subTab === 'builder' && (
        <div className="space-y-5">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5 print:hidden">
            <div className="flex flex-col md:flex-row md:items-end gap-3">
              <label className="flex-1 block">
                <span className="text-xs font-medium text-slate-700 mb-1 block">عنوان گزارش</span>
                <input
                  type="text"
                  value={reportTitle}
                  onChange={(e) => setReportTitle(e.target.value)}
                  className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm focus:border-teal-600 focus:outline-none"
                />
              </label>

              <label className="w-full md:w-52 block">
                <span className="text-xs font-medium text-slate-700 mb-1 block">فیلتر ردیف‌ها</span>
                <select
                  value={scope}
                  onChange={(e) => setScope(e.target.value as ReportRowScope)}
                  className="w-full h-10 rounded-lg border border-slate-300 bg-white px-2.5 text-sm focus:border-teal-600 focus:outline-none"
                >
                  {scopeOptions.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="w-full md:w-44 block">
                <span className="text-xs font-medium text-slate-700 mb-1 block">دسته‌بندی</span>
                <select
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  className="w-full h-10 rounded-lg border border-slate-300 bg-white px-2.5 text-sm focus:border-teal-600 focus:outline-none"
                >
                  <option value="">همه دسته‌ها</option>
                  {categories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {/* Column toggles */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-700">
                  انتخاب ستون‌های گزارش ({formatNumber(selectedCols.length)} ستون انتخاب‌شده)
                </span>
                <div className="flex items-center gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => setSelectedCols(REPORT_COLUMNS.map((c) => c.key))}
                    className="text-teal-700 hover:underline cursor-pointer"
                  >
                    انتخاب همه
                  </button>
                  <span className="text-slate-300">·</span>
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedCols(['barcode', 'name', 'countedQty', 'variance'])
                    }
                    className="text-teal-700 hover:underline cursor-pointer"
                  >
                    قالب خلاصه
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                {REPORT_COLUMNS.map((col) => {
                  const active = selectedCols.includes(col.key);
                  return (
                    <button
                      key={col.key}
                      type="button"
                      onClick={() => toggleColumn(col.key)}
                      className={`h-8 px-3 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                        active
                          ? 'border-teal-700 bg-teal-50 text-teal-900'
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {active && <Check className="w-3.5 h-3.5 text-teal-700" />}
                      <span>{col.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Column order */}
            {selectedCols.length > 0 && (
              <div className="space-y-2 pt-3 border-t border-slate-100">
                <span className="text-xs font-medium text-slate-500 block">
                  ترتیب ستون‌ها در فایل خروجی (از راست به چپ):
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {selectedCols.map((key, idx) => {
                    const def = REPORT_COLUMNS.find((c) => c.key === key);
                    if (!def) return null;
                    return (
                      <div
                        key={key}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs text-slate-800"
                      >
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveColumn(idx, -1)}
                          className="p-0.5 text-slate-500 hover:text-slate-900 disabled:opacity-25 cursor-pointer"
                          title="انتقال به راست"
                        >
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                        <span className="font-medium">{def.label}</span>
                        <button
                          type="button"
                          disabled={idx === selectedCols.length - 1}
                          onClick={() => moveColumn(idx, 1)}
                          className="p-0.5 text-slate-500 hover:text-slate-900 disabled:opacity-25 cursor-pointer"
                          title="انتقال به چپ"
                        >
                          <ChevronLeft className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100">
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeUnknown}
                  onChange={(e) => setIncludeUnknown(e.target.checked)}
                  className="w-4 h-4 accent-teal-700 cursor-pointer"
                />
                <span>بارکدهای شناسایی‌نشده ({formatNumber(session.unknownItemsCount)}) نیز در گزارش بیاید</span>
              </label>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={selectedCols.length === 0}
                  onClick={() =>
                    exportCustomReportExcel(reportTitle, customRows, selectedCols)
                  }
                  className="h-9 px-4 rounded-lg bg-teal-700 text-white text-xs font-medium hover:bg-teal-800 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>دانلود اکسل (.xlsx)</span>
                </button>
                <button
                  type="button"
                  disabled={selectedCols.length === 0}
                  onClick={() =>
                    exportCustomReportCsv(reportTitle, customRows, selectedCols)
                  }
                  className="h-9 px-3.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
                >
                  دانلود CSV
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="h-9 px-3.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>چاپ</span>
                </button>
              </div>
            </div>

            {/* Save / Load Custom Templates */}
            <div className="pt-3 border-t border-slate-100 space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={templateName}
                  onChange={(e) => setTemplateName(e.target.value)}
                  placeholder="نام قالب برای ذخیره (مثلاً گزارش قفسه‌چینی)"
                  className="flex-1 min-w-[200px] h-9 rounded-lg border border-slate-300 px-3 text-xs"
                />
                <button
                  type="button"
                  disabled={selectedCols.length === 0}
                  onClick={handleSaveTemplate}
                  className="h-9 px-3 rounded-lg border border-slate-300 bg-slate-50 text-xs font-medium text-slate-700 hover:bg-slate-100 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>ذخیره قالب</span>
                </button>
              </div>

              {templates.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] text-slate-500">قالب‌های ذخیره‌شده:</span>
                  {templates.map((tpl) => (
                    <div
                      key={tpl.id}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setReportTitle(tpl.name);
                          setScope(tpl.scope);
                          setSelectedCols(tpl.columns);
                          setIncludeUnknown(tpl.includeUnknown);
                        }}
                        className="text-slate-800 hover:text-teal-700 font-medium cursor-pointer"
                      >
                        {tpl.name}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteTemplate(tpl.id)}
                        className="text-slate-400 hover:text-rose-600 cursor-pointer"
                        aria-label="حذف قالب"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Live Preview of Custom Report */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">{reportTitle || 'پیش‌نمایش گزارش'}</h3>
                <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                  {formatNumber(customRows.length)} ردیف · جمع سیستم:{' '}
                  {formatNumber(customSystemTotal)} · جمع شمارش:{' '}
                  {formatNumber(customCountedTotal)} · اختلاف خالص:{' '}
                  {formatSigned(customVarianceTotal)}
                </p>
              </div>
            </div>

            {selectedCols.length === 0 ? (
              <div className="py-10 text-center text-sm text-slate-500">
                حداقل یک ستون را انتخاب کنید.
              </div>
            ) : customRows.length === 0 ? (
              <div className="py-10 text-center text-sm text-slate-500">
                هیچ ردیفی با این فیلتر یافت نشد.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-right">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                    <tr>
                      {selectedCols.map((key) => {
                        const def = REPORT_COLUMNS.find((c) => c.key === key);
                        if (!def) return null;
                        return (
                          <th
                            key={key}
                            className={`py-2.5 px-3 font-medium whitespace-nowrap ${
                              def.numeric ? 'text-left' : ''
                            }`}
                          >
                            {def.label}
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {customRows.map((row) => (
                      <tr key={row.rowId} className="hover:bg-slate-50/70">
                        {selectedCols.map((key) => {
                          const def = REPORT_COLUMNS.find((c) => c.key === key);
                          if (!def) return null;
                          const val = row[key];
                          return (
                            <td
                              key={key}
                              className={`py-2.5 px-3 whitespace-nowrap ${
                                def.numeric
                                  ? 'text-left font-mono tabular-nums'
                                  : key === 'barcode' || key === 'sku'
                                  ? 'font-mono text-xs tabular-nums text-slate-700'
                                  : 'text-slate-800'
                              }`}
                            >
                              {key === 'variance'
                                ? formatSigned(Number(val))
                                : typeof val === 'number'
                                ? formatNumber(val)
                                : val || '—'}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUB-TAB 3: READY EXCEL RESULT EXPORTS */}
      {subTab === 'exports' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
            <div>
              <h3 className="text-base font-bold text-slate-900">اکسل نتیجه نهایی (۶ شیت کامل)</h3>
              <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                شامل شیت خلاصه نتیجه، نتیجه کامل شمارش، کسری‌ها، مازادها، شمارش‌نشده‌ها و بارکدهای شناسایی‌نشده — مناسب ارائه به مدیریت و حسابداری.
              </p>
            </div>
            <button
              type="button"
              onClick={() => exportFinalResultWorkbook(session)}
              className="h-10 px-4 rounded-lg bg-teal-700 text-white text-sm font-medium hover:bg-teal-800 inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>دانلود اکسل نتیجه نهایی</span>
            </button>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
            <div>
              <h3 className="text-base font-bold text-slate-900">فایل اصلاح موجودی سیستم</h3>
              <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                شامل ستون‌های کلیدی بارکد، کد کالا، نام، موجودی سیستم، شمارش نهایی و اختلاف — آماده ایمپورت در نرم‌افزار حسابداری.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                exportCustomReportExcel(
                  `اصلاح-موجودی-${session.name}`,
                  buildUnifiedReportRows(session, 'variance'),
                  ['barcode', 'sku', 'name', 'unit', 'systemQty', 'countedQty', 'variance', 'status']
                )
              }
              className="h-10 px-4 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>دانلود اکسل اصلاح موجودی</span>
            </button>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
            <div>
              <h3 className="text-base font-bold text-rose-800">فقط گزارش کسری‌ها</h3>
              <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                {formatNumber(shortageRows.length)} قلم کالا با مجموع کسری {formatSigned(shortageTotal)} جهت بررسی، بازشماری و ثبت سند کسری.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                exportCustomReportExcel(
                  `گزارش-کسری-${session.name}`,
                  shortageRows,
                  ['barcode', 'sku', 'name', 'location', 'unit', 'systemQty', 'countedQty', 'variance', 'variancePct', 'lastOperator', 'note']
                )
              }
              className="h-10 px-4 rounded-lg border border-rose-200 bg-rose-50 text-rose-800 text-sm font-medium hover:bg-rose-100 inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>دانلود اکسل کسری‌ها</span>
            </button>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
            <div>
              <h3 className="text-base font-bold text-teal-800">فقط گزارش مازادها</h3>
              <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
                {formatNumber(surplusRows.length)} قلم کالا با مجموع مازاد {formatSigned(surplusTotal)} جهت کنترل و ثبت سند اضافه انبار.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                exportCustomReportExcel(
                  `گزارش-مازاد-${session.name}`,
                  surplusRows,
                  ['barcode', 'sku', 'name', 'location', 'unit', 'systemQty', 'countedQty', 'variance', 'variancePct', 'lastOperator', 'note']
                )
              }
              className="h-10 px-4 rounded-lg border border-teal-200 bg-teal-50 text-teal-900 text-sm font-medium hover:bg-teal-100 inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>دانلود اکسل مازادها</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
