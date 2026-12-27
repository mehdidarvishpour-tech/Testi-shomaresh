import React, { useState } from 'react';
import {
  AlertTriangle,
  Pencil,
  Trash2,
  ArrowUpRight,
  Plus,
  Smartphone,
  Monitor,
  Check,
  X,
} from 'lucide-react';
import type { InputSource, UnknownItem } from '../types';
import { api } from '../utils/api';
import {
  createTxId,
  formatDateTime,
  formatNumber,
  getSourceLabel,
  normalizeBarcode,
  parseLocalizedNumber,
} from '../utils/format';

interface UnknownItemsPanelProps {
  sessionId: string;
  items: UnknownItem[];
  operatorName: string;
  source: InputSource;
  sessionClosed: boolean;
  flashIds: Record<string, number>;
}

export const UnknownItemsPanel: React.FC<UnknownItemsPanelProps> = ({
  sessionId,
  items,
  operatorName,
  source,
  sessionClosed,
  flashIds,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editQty, setEditQty] = useState('');
  const [editName, setEditName] = useState('');
  const [editNote, setEditNote] = useState('');
  const [manualBarcode, setManualBarcode] = useState('');
  const [manualName, setManualName] = useState('');
  const [manualQty, setManualQty] = useState('1');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const startEdit = (item: UnknownItem) => {
    setEditingId(item.id);
    setEditQty(String(item.qty));
    setEditName(item.name);
    setEditNote(item.note);
    setErr(null);
  };

  const handleSaveEdit = async (id: string) => {
    setBusyId(id);
    setErr(null);
    try {
      await api.editUnknown(sessionId, id, {
        qty: Math.max(0, parseLocalizedNumber(editQty, 0)),
        name: editName.trim(),
        note: editNote.trim(),
        reason: 'ویرایش بارکد شناسایی‌نشده',
        operatorName,
        source,
      });
      setEditingId(null);
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'خطا در ویرایش');
    } finally {
      setBusyId(null);
    }
  };

  const handlePromote = async (item: UnknownItem) => {
    setBusyId(item.id);
    setErr(null);
    try {
      await api.promoteUnknown(sessionId, item.id, {
        name: item.name.trim() || `کالای جدید (${item.barcode})`,
        unit: 'عدد',
        systemQty: 0,
        operatorName,
      });
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'خطا در افزودن به لیست کالاها');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (item: UnknownItem) => {
    setBusyId(item.id);
    setErr(null);
    try {
      await api.deleteUnknown(sessionId, item.id, operatorName, source);
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'خطا در حذف');
    } finally {
      setBusyId(null);
    }
  };

  const handleAddManual = async (e: React.FormEvent) => {
    e.preventDefault();
    const barcode = normalizeBarcode(manualBarcode);
    if (!barcode) {
      setErr('بارکد را وارد کنید.');
      return;
    }
    setBusyId('manual');
    setErr(null);
    try {
      await api.scanBarcode(sessionId, {
        clientTxId: createTxId(),
        barcode,
        mode: 'add',
        qty: Math.max(1, parseLocalizedNumber(manualQty, 1)),
        unknownName: manualName.trim(),
        source,
        operatorName,
        note: 'ثبت مستقیم در بخش بارکدهای ناشناس',
      });
      setManualBarcode('');
      setManualName('');
      setManualQty('1');
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'خطا در ثبت بارکد');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      {!sessionClosed && (
        <form
          onSubmit={(e) => void handleAddManual(e)}
          className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col md:flex-row md:items-end gap-3"
        >
          <label className="flex-1 block">
            <span className="text-xs font-medium text-slate-700 mb-1 block">ثبت دستی بارکد ناشناس</span>
            <input
              type="text"
              dir="ltr"
              value={manualBarcode}
              onChange={(e) => setManualBarcode(e.target.value)}
              placeholder="مثال: 6269988001122"
              className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-left font-mono text-sm focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/15"
            />
          </label>
          <label className="flex-1 block">
            <span className="text-xs font-medium text-slate-700 mb-1 block">نام پیشنهادی (اختیاری)</span>
            <input
              type="text"
              value={manualName}
              onChange={(e) => setManualName(e.target.value)}
              placeholder="مثلاً بسته قهوه جدید"
              className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/15"
            />
          </label>
          <label className="w-full md:w-28 block">
            <span className="text-xs font-medium text-slate-700 mb-1 block">تعداد</span>
            <input
              type="text"
              inputMode="decimal"
              value={manualQty}
              onChange={(e) => setManualQty(e.target.value)}
              className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-center font-mono tabular-nums text-sm focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/15"
            />
          </label>
          <button
            type="submit"
            disabled={busyId === 'manual'}
            className="h-10 px-4 rounded-lg bg-amber-600 text-white text-sm font-medium hover:bg-amber-700 transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
          >
            <Plus className="w-4 h-4" />
            <span>ثبت بارکد</span>
          </button>
        </form>
      )}

      {err && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-800">
          {err}
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {items.length === 0 ? (
          <div className="py-14 px-6 text-center">
            <AlertTriangle className="w-8 h-8 text-slate-300 mx-auto mb-2.5" />
            <p className="text-sm font-medium text-slate-700">هیچ بارکد شناسایی‌نشده‌ای وجود ندارد.</p>
            <p className="text-xs text-slate-500 mt-1">
              اگر در حین اسکن با موبایل بارکدی در فایل اکسل سیستم پیدا نشود، با تعداد واردشده در این بخش نمایش داده می‌شود.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-right">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                <tr>
                  <th className="py-2.5 px-4 font-medium">بارکد</th>
                  <th className="py-2.5 px-4 font-medium">نام / توضیح</th>
                  <th className="py-2.5 px-4 font-medium text-left">تعداد ثبت‌شده</th>
                  <th className="py-2.5 px-4 font-medium">اپراتور و زمان</th>
                  <th className="py-2.5 px-4 font-medium text-left">عملیات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((item) => {
                  const isEditing = editingId === item.id;
                  const flashed = !!flashIds[item.id];
                  return (
                    <tr
                      key={item.id}
                      className={`hover:bg-slate-50/60 transition-colors ${
                        flashed ? 'animate-live-flash' : ''
                      }`}
                    >
                      <td className="py-3 px-4 font-mono text-xs font-semibold text-amber-800 tabular-nums whitespace-nowrap">
                        {item.barcode}
                      </td>
                      <td className="py-3 px-4 min-w-[200px]">
                        {isEditing ? (
                          <div className="space-y-1.5">
                            <input
                              type="text"
                              value={editName}
                              onChange={(e) => setEditName(e.target.value)}
                              placeholder="نام کالا"
                              className="w-full h-8 rounded-md border border-slate-300 px-2 text-xs"
                            />
                            <input
                              type="text"
                              value={editNote}
                              onChange={(e) => setEditNote(e.target.value)}
                              placeholder="یادداشت"
                              className="w-full h-8 rounded-md border border-slate-300 px-2 text-xs"
                            />
                          </div>
                        ) : (
                          <div>
                            <div className="font-medium text-slate-900">
                              {item.name || 'بدون نام'}
                            </div>
                            {item.note && (
                              <div className="text-xs text-slate-500 mt-0.5">{item.note}</div>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-left font-mono tabular-nums">
                        {isEditing ? (
                          <input
                            type="text"
                            inputMode="decimal"
                            value={editQty}
                            onChange={(e) => setEditQty(e.target.value)}
                            className="w-20 h-8 rounded-md border border-slate-300 px-2 text-center text-sm font-bold"
                          />
                        ) : (
                          <span className="text-base font-bold text-slate-900">
                            {formatNumber(item.qty)}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          {item.lastSource === 'mobile' ? (
                            <Smartphone className="w-3.5 h-3.5 text-teal-700 shrink-0" />
                          ) : (
                            <Monitor className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                          )}
                          <span>{item.lastOperator}</span>
                          <span>·</span>
                          <span>{getSourceLabel(item.lastSource)}</span>
                        </div>
                        <div className="text-[11px] font-mono text-slate-400 mt-0.5 tabular-nums">
                          {formatDateTime(item.updatedAt)}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-left whitespace-nowrap">
                        {sessionClosed ? (
                          <span className="text-xs text-slate-400">پرونده بسته</span>
                        ) : isEditing ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={busyId === item.id}
                              onClick={() => void handleSaveEdit(item.id)}
                              className="p-2 rounded-lg bg-teal-700 text-white hover:bg-teal-800 cursor-pointer"
                              aria-label="ذخیره"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="p-2 rounded-lg border border-slate-300 text-slate-600 hover:bg-slate-50 cursor-pointer"
                              aria-label="انصراف"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={busyId === item.id}
                              onClick={() => void handlePromote(item)}
                              title="افزودن به لیست کالاهای پرونده"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-teal-200 bg-teal-50 text-teal-800 text-xs font-medium hover:bg-teal-100 cursor-pointer"
                            >
                              <ArrowUpRight className="w-3.5 h-3.5" />
                              <span>افزودن به لیست</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => startEdit(item)}
                              className="p-2 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
                              aria-label="ویرایش"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={busyId === item.id}
                              onClick={() => void handleDelete(item)}
                              className="p-2 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                              aria-label="حذف"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
