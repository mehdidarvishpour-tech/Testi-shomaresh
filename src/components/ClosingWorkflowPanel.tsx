import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  Lock,
  Unlock,
  FileSpreadsheet,
  Printer,
  ArrowLeft,
  ClipboardCheck,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import type { InventorySession } from '../types';
import { api } from '../utils/api';
import { exportFinalResultWorkbook } from '../utils/excel';
import { formatDateTime, formatNumber, formatSigned } from '../utils/format';

interface ClosingWorkflowPanelProps {
  session: InventorySession;
  operatorName: string;
  onNavigate: (tab: 'live' | 'unknown' | 'reports') => void;
  onSessionUpdated: () => Promise<void>;
}

export const ClosingWorkflowPanel: React.FC<ClosingWorkflowPanelProps> = ({
  session,
  operatorName,
  onNavigate,
  onSessionUpdated,
}) => {
  const [closingNote, setClosingNote] = useState(session.notes || '');
  const [zeroNote, setZeroNote] = useState('ثبت صفر در عملیات پایان انبارگردانی');
  const [busy, setBusy] = useState<'zero' | 'lock' | 'reopen' | null>(null);
  const [confirmZero, setConfirmZero] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const stats = useMemo(() => {
    let shortageCount = 0;
    let shortageQty = 0;
    let surplusCount = 0;
    let surplusQty = 0;
    let matchedCount = 0;

    for (const item of session.items) {
      if (!item.isCounted) continue;
      const diff = item.countedQty - item.systemQty;
      if (Math.abs(diff) < 0.0001) {
        matchedCount += 1;
      } else if (diff < 0) {
        shortageCount += 1;
        shortageQty += diff;
      } else {
        surplusCount += 1;
        surplusQty += diff;
      }
    }
    return {
      shortageCount,
      shortageQty: Math.round(shortageQty * 1000) / 1000,
      surplusCount,
      surplusQty: Math.round(surplusQty * 1000) / 1000,
      matchedCount,
    };
  }, [session.items]);

  const isClosed = session.status === 'closed';
  const step1Done = session.uncountedItems === 0;
  const step2Done = session.unknownItemsCount === 0;

  const handleFinalizeUncounted = async () => {
    setBusy('zero');
    setFeedback(null);
    try {
      const res = await api.finalizeUncounted(session.id, operatorName, zeroNote.trim());
      setConfirmZero(false);
      await onSessionUpdated();
      setFeedback({
        kind: 'ok',
        text: `${formatNumber(res.updatedCount)} قلم شمارش‌نشده با مقدار صفر نهایی و در فایل اکسل ثبت شد.`,
      });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'خطا در نهایی‌سازی اقلام شمارش‌نشده',
      });
    } finally {
      setBusy(null);
    }
  };

  const handleCloseSession = async () => {
    setBusy('lock');
    setFeedback(null);
    try {
      await api.updateSession(session.id, {
        status: 'closed',
        notes: closingNote.trim(),
        operatorName,
        source: 'desktop',
      });
      await onSessionUpdated();
      setFeedback({
        kind: 'ok',
        text: 'پرونده انبارگردانی بسته و قفل شد. اکنون می‌توانید اکسل نتیجه نهایی را دریافت یا صورت‌جلسه را چاپ کنید.',
      });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'خطا در بستن پرونده',
      });
    } finally {
      setBusy(null);
    }
  };

  const handleReopenSession = async () => {
    setBusy('reopen');
    setFeedback(null);
    try {
      await api.updateSession(session.id, {
        status: 'active',
        operatorName,
        source: 'desktop',
      });
      await onSessionUpdated();
      setFeedback({ kind: 'ok', text: 'پرونده مجدداً برای ادامه شمارش و ویرایش بازگشایی شد.' });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'خطا در بازگشایی پرونده',
      });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Status Banner */}
      <div
        id="closing-print-area"
        className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="flex items-start gap-3">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                isClosed ? 'bg-slate-900 text-white' : 'bg-teal-50 text-teal-800 border border-teal-200'
              }`}
            >
              <ClipboardCheck className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                عملیات پایان انبارگردانی
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                {session.name} · {session.warehouse} · وضعیت فعلی:{' '}
                <strong className={isClosed ? 'text-slate-900' : 'text-teal-700'}>
                  {isClosed ? 'بسته و نهایی شده' : 'در حال انجام شمارش'}
                </strong>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <button
              type="button"
              onClick={() => exportFinalResultWorkbook(session)}
              className="h-10 px-4 rounded-lg bg-teal-700 text-white text-sm font-medium hover:bg-teal-800 inline-flex items-center gap-2 cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4 shrink-0" />
              <span>اکسل نتیجه نهایی</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="h-10 px-4 rounded-lg border border-slate-300 bg-white text-slate-700 text-sm font-medium hover:bg-slate-50 inline-flex items-center gap-2 cursor-pointer"
            >
              <Printer className="w-4 h-4 shrink-0" />
              <span>چاپ صورت‌جلسه</span>
            </button>
          </div>
        </div>

        {/* Summary KPIs for formal printout & review */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
            <div className="text-xs text-slate-500">تکمیل شمارش اقلام</div>
            <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
              {formatNumber(session.countedItems)} / {formatNumber(session.totalItems)}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
              باقی‌مانده: {formatNumber(session.uncountedItems)}
            </div>
          </div>
          <div className="rounded-lg border border-rose-200 bg-rose-50/50 p-4">
            <div className="text-xs text-rose-700 inline-flex items-center gap-1">
              <TrendingDown className="w-3.5 h-3.5" />
              <span>جمع کسری‌ها</span>
            </div>
            <div className="text-xl font-bold font-mono tabular-nums text-rose-800 mt-1">
              {formatSigned(stats.shortageQty)}
            </div>
            <div className="text-[11px] text-rose-700 mt-0.5 tabular-nums">
              در {formatNumber(stats.shortageCount)} قلم کالا
            </div>
          </div>
          <div className="rounded-lg border border-teal-200 bg-teal-50/50 p-4">
            <div className="text-xs text-teal-800 inline-flex items-center gap-1">
              <TrendingUp className="w-3.5 h-3.5" />
              <span>جمع مازادها</span>
            </div>
            <div className="text-xl font-bold font-mono tabular-nums text-teal-900 mt-1">
              {formatSigned(stats.surplusQty)}
            </div>
            <div className="text-[11px] text-teal-800 mt-0.5 tabular-nums">
              در {formatNumber(stats.surplusCount)} قلم کالا
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
            <div className="text-xs text-slate-500">بارکدهای ناشناس</div>
            <div className="text-xl font-bold font-mono tabular-nums text-amber-700 mt-1">
              {formatNumber(session.unknownItemsCount)}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
              مطابق با سیستم: {formatNumber(stats.matchedCount)} قلم
            </div>
          </div>
        </div>

        <div className="hidden print:block pt-8 border-t border-slate-200 text-xs text-slate-700">
          <div className="mb-4">توضیحات پایانی: {closingNote || '—'}</div>
          <div className="mb-4">زمان آخرین به‌روزرسانی: {formatDateTime(session.updatedAt)}</div>
          <div className="grid grid-cols-3 gap-6 pt-10 text-center">
            <div className="border-t border-slate-400 pt-2">امضای سرپرست شمارش</div>
            <div className="border-t border-slate-400 pt-2">امضای مسئول انبار</div>
            <div className="border-t border-slate-400 pt-2">امضای ناظر / حسابرس</div>
          </div>
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-xl border px-4 py-3 text-sm flex items-center gap-2 ${
            feedback.kind === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          {feedback.kind === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-700" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0 text-rose-700" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Step-by-step Closing Checklist (separated from live counting) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 print:hidden">
        {/* Step 1: Uncounted items */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-bold text-slate-900">
                ۱. تعیین تکلیف اقلام شمارش‌نشده
              </span>
              <span
                className={`text-xs font-medium ${
                  step1Done ? 'text-emerald-700' : 'text-amber-700'
                }`}
              >
                {step1Done
                  ? 'تکمیل شده'
                  : `${formatNumber(session.uncountedItems)} قلم باقی‌مانده`}
              </span>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              کالاهایی که اصلاً اسکن نشده‌اند را می‌توانید پیش از بستن پرونده شمارش کنید یا یکجا با مقدار صفر نهایی نمایید تا در گزارش کسری‌ها لحاظ شوند.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => onNavigate('live')}
              className="h-9 px-3.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <span>بازگشت به شمارش</span>
              <ArrowLeft className="w-3.5 h-3.5" />
            </button>
            {!isClosed && session.uncountedItems > 0 && !confirmZero && (
              <button
                type="button"
                onClick={() => setConfirmZero(true)}
                className="h-9 px-3.5 rounded-lg bg-amber-600 text-white text-xs font-medium hover:bg-amber-700 cursor-pointer"
              >
                ثبت صفر برای شمارش‌نشده‌ها
              </button>
            )}
          </div>

          {confirmZero && !isClosed && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 space-y-2.5">
              <div className="text-xs text-amber-900 font-medium">
                آیا مطمئن هستید که می‌خواهید مقدار {formatNumber(session.uncountedItems)} قلم شمارش‌نشده روی صفر ثبت شود؟
              </div>
              <input
                type="text"
                value={zeroNote}
                onChange={(e) => setZeroNote(e.target.value)}
                placeholder="یادداشت ثبت در تاریخچه..."
                className="w-full h-9 rounded-md border border-amber-300 bg-white px-2.5 text-xs"
              />
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={busy === 'zero'}
                  onClick={() => void handleFinalizeUncounted()}
                  className="h-8 px-3 rounded-md bg-amber-700 text-white text-xs font-medium cursor-pointer disabled:opacity-50"
                >
                  {busy === 'zero' ? 'در حال ثبت...' : 'تایید و ثبت صفر'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmZero(false)}
                  className="h-8 px-3 rounded-md border border-amber-300 bg-white text-xs text-amber-900 cursor-pointer"
                >
                  انصراف
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Step 2: Unknown barcodes */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-bold text-slate-900">
                ۲. بررسی بارکدهای شناسایی‌نشده
              </span>
              <span
                className={`text-xs font-medium ${
                  step2Done ? 'text-emerald-700' : 'text-amber-700'
                }`}
              >
                {step2Done
                  ? 'بدون مورد باز'
                  : `${formatNumber(session.unknownItemsCount)} بارکد ناشناس`}
              </span>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              بارکدهایی که در فایل اکسل سیستم پیدا نشده‌اند را می‌توانید بررسی کرده، نامگذاری کنید و در صورت تایید به لیست کالاهای پرونده اضافه نمایید.
            </p>
          </div>
          <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => onNavigate('unknown')}
              className="h-9 px-3.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <span>مدیریت بارکدهای ناشناس</span>
              <ArrowLeft className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Step 3: Variance report review */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
          <div className="space-y-2">
            <span className="text-sm font-bold text-slate-900 block">
              ۳. بازبینی گزارش کسری و مازاد
            </span>
            <p className="text-xs text-slate-600 leading-relaxed">
              پیش از قفل نهایی، فهرست اقلام دارای کسری ({formatNumber(stats.shortageCount)} قلم) و مازاد ({formatNumber(stats.surplusCount)} قلم) را مرور کرده و گزارش دلخواه خود را بسازید.
            </p>
          </div>
          <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="h-9 px-3.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <span>مشاهده گزارشات کسری و مازاد</span>
              <ArrowLeft className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Step 4: Final lock & close */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
          <div className="space-y-2.5">
            <span className="text-sm font-bold text-slate-900 block">
              ۴. بستن و قفل نهایی پرونده
            </span>
            <p className="text-xs text-slate-600 leading-relaxed">
              پس از قفل پرونده، اسکن جدید از موبایل و ویرایش مقادیر متوقف می‌شود تا آمار نهایی انبارگردانی ثابت بماند.
            </p>
            <textarea
              rows={2}
              disabled={isClosed}
              value={closingNote}
              onChange={(e) => setClosingNote(e.target.value)}
              placeholder="یادداشت پایانی یا نام تاییدکنندگان صورت‌جلسه..."
              className="w-full rounded-lg border border-slate-300 bg-white p-2.5 text-xs focus:border-teal-600 focus:outline-none disabled:bg-slate-50 resize-none"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
            {!isClosed ? (
              <button
                type="button"
                disabled={busy === 'lock'}
                onClick={() => void handleCloseSession()}
                className="h-10 px-5 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <Lock className="w-4 h-4" />
                <span>{busy === 'lock' ? 'در حال بستن...' : 'پایان و قفل پرونده'}</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={busy === 'reopen'}
                onClick={() => void handleReopenSession()}
                className="h-10 px-5 rounded-lg border border-slate-300 bg-white text-slate-800 text-sm font-medium hover:bg-slate-50 inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <Unlock className="w-4 h-4" />
                <span>{busy === 'reopen' ? 'در حال بازگشایی...' : 'بازگشایی مجدد پرونده'}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
