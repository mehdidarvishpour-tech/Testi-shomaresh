import React, { useMemo, useState } from 'react';
import { X, History, Smartphone, Monitor, Minus, Plus, RotateCcw } from 'lucide-react';
import type { AuditLog, InputSource, InventoryItem } from '../types';
import { api } from '../utils/api';
import {
  formatDateTime,
  formatNumber,
  formatSigned,
  getActionLabel,
  getSourceLabel,
  parseLocalizedNumber,
} from '../utils/format';

interface EditItemModalProps {
  sessionId: string;
  item: InventoryItem;
  logs: AuditLog[];
  operatorName: string;
  source: InputSource;
  sessionClosed: boolean;
  initialTab?: 'edit' | 'history';
  onClose: () => void;
}

export const EditItemModal: React.FC<EditItemModalProps> = ({
  sessionId,
  item,
  logs,
  operatorName,
  source,
  sessionClosed,
  initialTab = 'edit',
  onClose,
}) => {
  const [tab, setTab] = useState<'edit' | 'history'>(initialTab);
  const [qtyInput, setQtyInput] = useState(String(item.isCounted ? item.countedQty : 0));
  const [location, setLocation] = useState(item.location);
  const [note, setNote] = useState(item.note);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const itemLogs = useMemo(
    () => logs.filter((l) => l.itemId === item.id || l.barcode === item.barcode),
    [logs, item.id, item.barcode]
  );

  const parsedQty = Math.max(0, parseLocalizedNumber(qtyInput, 0));
  const variance = parsedQty - item.systemQty;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErr(null);
    try {
      await api.editItem(sessionId, item.id, {
        countedQty: parsedQty,
        location: location.trim(),
        note: note.trim(),
        reason: reason.trim() || 'ویرایش دستی شمارش',
        operatorName,
        source,
      });
      onClose();
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'خطا در ذخیره تغییرات');
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    setSaving(true);
    setErr(null);
    try {
      await api.editItem(sessionId, item.id, {
        resetCount: true,
        reason: reason.trim() || 'بازنشانی شمارش به شمارش‌نشده',
        operatorName,
        source,
      });
      onClose();
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'خطا در بازنشانی شمارش');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-xs p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-t-2xl sm:rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden animate-sheet-in max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-base font-bold text-slate-900 leading-snug">{item.name}</h3>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-1">
              <span className="font-mono tabular-nums">{item.barcode}</span>
              <span>·</span>
              <span className="font-mono">{item.sku}</span>
              <span>·</span>
              <span>واحد: {item.unit}</span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer shrink-0"
            aria-label="بستن"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 pt-3 border-b border-slate-100 flex items-center gap-1">
          <button
            type="button"
            onClick={() => setTab('edit')}
            className={`px-3 py-2 text-xs font-medium border-b-2 transition-colors cursor-pointer ${
              tab === 'edit'
                ? 'border-teal-700 text-teal-800'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            ویرایش شمارش
          </button>
          <button
            type="button"
            onClick={() => setTab('history')}
            className={`px-3 py-2 text-xs font-medium border-b-2 transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
              tab === 'history'
                ? 'border-teal-700 text-teal-800'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>تاریخچه تغییرات ({formatNumber(itemLogs.length)})</span>
          </button>
        </div>

        <div className="p-5 overflow-y-auto flex-1">
          {tab === 'edit' ? (
            <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
              <div className="grid grid-cols-3 gap-3 text-center">
                <div className="rounded-lg bg-slate-50 border border-slate-200 p-3">
                  <div className="text-[11px] text-slate-500">موجودی سیستم</div>
                  <div className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                    {formatNumber(item.systemQty)}
                  </div>
                </div>
                <div className="rounded-lg bg-slate-50 border border-slate-200 p-3">
                  <div className="text-[11px] text-slate-500">شمارش فعلی</div>
                  <div className="text-lg font-bold font-mono tabular-nums text-teal-800 mt-0.5">
                    {item.isCounted ? formatNumber(item.countedQty) : '—'}
                  </div>
                </div>
                <div className="rounded-lg bg-slate-50 border border-slate-200 p-3">
                  <div className="text-[11px] text-slate-500">مغایرت جدید</div>
                  <div
                    className={`text-lg font-bold font-mono tabular-nums mt-0.5 ${
                      variance === 0
                        ? 'text-emerald-700'
                        : variance > 0
                        ? 'text-teal-700'
                        : 'text-rose-700'
                    }`}
                  >
                    {formatSigned(variance)}
                  </div>
                </div>
              </div>

              <div>
                <label className="text-xs font-medium text-slate-700 mb-1.5 block">
                  مقدار جدید شمارش ({item.unit})
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={sessionClosed}
                    onClick={() => setQtyInput(String(Math.max(0, parsedQty - 1)))}
                    className="w-11 h-11 rounded-lg border border-slate-300 bg-white flex items-center justify-center text-slate-700 hover:bg-slate-50 cursor-pointer shrink-0 disabled:opacity-50"
                    aria-label="کاهش"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <input
                    type="text"
                    inputMode="decimal"
                    disabled={sessionClosed}
                    value={qtyInput}
                    onChange={(e) => setQtyInput(e.target.value)}
                    className="flex-1 h-11 rounded-lg border border-slate-300 bg-white px-3 text-center text-lg font-bold font-mono tabular-nums text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/15 disabled:bg-slate-100"
                  />
                  <button
                    type="button"
                    disabled={sessionClosed}
                    onClick={() => setQtyInput(String(parsedQty + 1))}
                    className="w-11 h-11 rounded-lg border border-slate-300 bg-white flex items-center justify-center text-slate-700 hover:bg-slate-50 cursor-pointer shrink-0 disabled:opacity-50"
                    aria-label="افزایش"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-xs font-medium text-slate-700 mb-1 block">محل / قفسه</span>
                  <input
                    type="text"
                    disabled={sessionClosed}
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="مثلاً A-02"
                    className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/15 disabled:bg-slate-100"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-slate-700 mb-1 block">
                    دلیل ویرایش (ثبت در تاریخچه)
                  </span>
                  <input
                    type="text"
                    disabled={sessionClosed}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="مثلاً بازشماری کارتن پشتی"
                    className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/15 disabled:bg-slate-100"
                  />
                </label>
              </div>

              <label className="block">
                <span className="text-xs font-medium text-slate-700 mb-1 block">یادداشت کالا</span>
                <textarea
                  rows={2}
                  disabled={sessionClosed}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="توضیحات اضافی درباره کالا یا آسیب‌دیدگی..."
                  className="w-full rounded-lg border border-slate-300 bg-white p-3 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/15 disabled:bg-slate-100 resize-none"
                />
              </label>

              {err && <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-2.5">{err}</div>}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                {!sessionClosed && item.isCounted ? (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleReset()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-rose-200 bg-rose-50 text-xs font-medium text-rose-700 hover:bg-rose-100 disabled:opacity-50 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>بازنشانی به شمارش‌نشده</span>
                  </button>
                ) : (
                  <span />
                )}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-2.5 rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    بستن
                  </button>
                  {!sessionClosed && (
                    <button
                      type="submit"
                      disabled={saving}
                      className="px-5 py-2.5 rounded-lg bg-teal-700 text-white text-sm font-medium hover:bg-teal-800 disabled:opacity-50 transition-colors cursor-pointer"
                    >
                      {saving ? 'در حال ذخیره...' : 'ثبت ویرایش و ذخیره در تاریخچه'}
                    </button>
                  )}
                </div>
              </div>
            </form>
          ) : itemLogs.length === 0 ? (
            <p className="text-sm text-slate-500 text-center py-8">
              هنوز هیچ تغییری برای این کالا ثبت نشده است.
            </p>
          ) : (
            <div className="space-y-3">
              {itemLogs.map((log) => (
                <div
                  key={log.id}
                  className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-900">
                      {getActionLabel(log.action)}
                    </span>
                    <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                      {formatDateTime(log.timestamp)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-1.5 text-slate-600">
                      {log.source === 'mobile' ? (
                        <Smartphone className="w-3.5 h-3.5 text-teal-700" />
                      ) : (
                        <Monitor className="w-3.5 h-3.5 text-slate-500" />
                      )}
                      <span>{log.operatorName}</span>
                      <span>·</span>
                      <span>{getSourceLabel(log.source)}</span>
                    </div>
                    {log.previousQty !== undefined && log.newQty !== undefined && (
                      <div className="font-mono tabular-nums">
                        <span className="text-slate-400">{formatNumber(log.previousQty)}</span>
                        <span className="mx-1 text-slate-300">←</span>
                        <span className="font-semibold text-slate-900">
                          {formatNumber(log.newQty)}
                        </span>
                      </div>
                    )}
                  </div>
                  {(log.reason || log.summary) && (
                    <div className="text-xs text-slate-600">{log.reason || log.summary}</div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
