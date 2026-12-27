import React, { useMemo, useState } from 'react';
import { History, Search, Smartphone, Monitor } from 'lucide-react';
import type { AuditLog } from '../types';
import {
  formatDateTime,
  formatNumber,
  formatSigned,
  getActionLabel,
  getSourceLabel,
  normalizeDigits,
} from '../utils/format';

interface AuditTrailPanelProps {
  logs: AuditLog[];
}

type FilterMode = 'all' | 'mobile' | 'desktop' | 'edits' | 'unknown' | 'import';

export const AuditTrailPanel: React.FC<AuditTrailPanelProps> = ({ logs }) => {
  const [filter, setFilter] = useState<FilterMode>('all');
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = normalizeDigits(query.trim().toLowerCase());
    return logs.filter((log) => {
      if (filter === 'mobile' && log.source !== 'mobile') return false;
      if (filter === 'desktop' && log.source !== 'desktop') return false;
      if (filter === 'edits' && log.action !== 'count_edited' && log.action !== 'scan_set')
        return false;
      if (
        filter === 'unknown' &&
        !['unknown_created', 'unknown_updated', 'unknown_deleted', 'unknown_promoted'].includes(
          log.action
        )
      )
        return false;
      if (filter === 'import' && log.action !== 'catalog_imported') return false;

      if (!q) return true;
      return (
        (log.barcode && log.barcode.toLowerCase().includes(q)) ||
        (log.itemName && log.itemName.toLowerCase().includes(q)) ||
        log.operatorName.toLowerCase().includes(q) ||
        log.summary.toLowerCase().includes(q) ||
        (log.reason && log.reason.toLowerCase().includes(q))
      );
    });
  }, [logs, filter, query]);

  const filterTabs: Array<{ id: FilterMode; label: string }> = [
    { id: 'all', label: 'همه رویدادها' },
    { id: 'mobile', label: 'از موبایل' },
    { id: 'desktop', label: 'از سیستم' },
    { id: 'edits', label: 'ویرایش‌ها' },
    { id: 'unknown', label: 'بارکد ناشناس' },
    { id: 'import', label: 'ایمپورت اکسل' },
  ];

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="p-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-2 overflow-x-auto pb-1 lg:pb-0">
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg shrink-0">
            {filterTabs.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setFilter(t.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  filter === t.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <div className="relative w-full lg:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="جستجو در بارکد، کالا، اپراتور یا دلیل..."
            className="w-full h-9 rounded-lg border border-slate-300 bg-white pr-9 pl-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/15"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="py-14 px-6 text-center">
          <History className="w-8 h-8 text-slate-300 mx-auto mb-2.5" />
          <p className="text-sm font-medium text-slate-700">هیچ تغییری با این فیلتر یافت نشد.</p>
          <p className="text-xs text-slate-500 mt-1">
            هر اسکن موبایل، ثبت بارکد ناشناس و ویرایش مقدار در این بخش با نام اپراتور و زمان دقیق ثبت می‌شود.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-right">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
              <tr>
                <th className="py-2.5 px-4 font-medium whitespace-nowrap">زمان</th>
                <th className="py-2.5 px-4 font-medium whitespace-nowrap">نوع تغییر</th>
                <th className="py-2.5 px-4 font-medium">کالا / بارکد</th>
                <th className="py-2.5 px-4 font-medium whitespace-nowrap">تغییر مقدار</th>
                <th className="py-2.5 px-4 font-medium whitespace-nowrap">اپراتور و منبع</th>
                <th className="py-2.5 px-4 font-medium">توضیح / دلیل</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((log) => (
                <tr key={log.id} className="hover:bg-slate-50/60 transition-colors">
                  <td className="py-3 px-4 text-xs text-slate-500 whitespace-nowrap font-mono tabular-nums">
                    {formatDateTime(log.timestamp)}
                  </td>
                  <td className="py-3 px-4 text-xs font-medium text-slate-900 whitespace-nowrap">
                    {getActionLabel(log.action)}
                  </td>
                  <td className="py-3 px-4 min-w-[180px]">
                    {log.itemName ? (
                      <div className="text-slate-900 font-medium leading-snug">{log.itemName}</div>
                    ) : (
                      <span className="text-slate-400 text-xs">—</span>
                    )}
                    {log.barcode && (
                      <div className="text-[11px] font-mono text-slate-500 tabular-nums mt-0.5">
                        {log.barcode}
                      </div>
                    )}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap font-mono text-xs tabular-nums">
                    {log.previousQty !== undefined && log.newQty !== undefined ? (
                      <div className="flex items-center gap-1.5">
                        <span className="text-slate-400">{formatNumber(log.previousQty)}</span>
                        <span className="text-slate-300">←</span>
                        <span className="text-slate-900 font-semibold">
                          {formatNumber(log.newQty)}
                        </span>
                        {log.delta !== undefined && log.delta !== 0 && (
                          <span
                            className={`font-semibold ${
                              log.delta > 0 ? 'text-emerald-700' : 'text-rose-700'
                            }`}
                          >
                            ({formatSigned(log.delta)})
                          </span>
                        )}
                      </div>
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <div className="flex items-center gap-1.5 text-xs text-slate-800">
                      {log.source === 'mobile' ? (
                        <Smartphone className="w-3.5 h-3.5 text-teal-700 shrink-0" />
                      ) : (
                        <Monitor className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                      )}
                      <span>{log.operatorName}</span>
                      <span className="text-slate-300">·</span>
                      <span className="text-slate-500">{getSourceLabel(log.source)}</span>
                    </div>
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-600 max-w-[260px]">
                    {log.reason ? (
                      <div>
                        <span className="text-slate-900">{log.reason}</span>
                      </div>
                    ) : (
                      <span>{log.summary}</span>
                    )}
                    {log.previousNote !== undefined && log.newNote !== undefined && (
                      <div className="text-[11px] text-slate-400 mt-0.5 truncate">
                        یادداشت قبلی: {log.previousNote || 'خالی'}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
