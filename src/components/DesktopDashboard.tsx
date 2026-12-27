import React, { useMemo, useState } from 'react';
import {
  LayoutGrid,
  AlertTriangle,
  FileSpreadsheet,
  History,
  QrCode,
  Plus,
  Search,
  ScanLine,
  Smartphone,
  Monitor,
  Pencil,
  Trash2,
  Lock,
  Unlock,
  Menu,
  X,
  User,
  CheckCircle2,
  Copy,
  Check,
  Download,
  BarChart3,
  ClipboardCheck,
  BookOpen,
} from 'lucide-react';
import type {
  InventoryItem,
  InventorySession,
  PresenceClient,
  ScanResponsePayload,
  SessionSummary,
} from '../types';
import { api } from '../utils/api';
import {
  createTxId,
  formatNumber,
  formatSigned,
  formatTimeOnly,
  getSourceLabel,
  normalizeBarcode,
  normalizeDigits,
  parseLocalizedNumber,
  playScanFeedback,
} from '../utils/format';
import { exportSessionToExcel } from '../utils/excel';
import { AuditTrailPanel } from './AuditTrailPanel';
import { ClosingWorkflowPanel } from './ClosingWorkflowPanel';
import { EditItemModal } from './EditItemModal';
import { ExcelPanel } from './ExcelPanel';
import { GuidePanel } from './GuidePanel';
import { PWAInstallButton } from './PWAInstallButton';
import { QRPairingPanel } from './QRPairingPanel';
import { ReportsPanel } from './ReportsPanel';
import { UnknownItemsPanel } from './UnknownItemsPanel';

type NavTab = 'live' | 'unknown' | 'reports' | 'closing' | 'excel' | 'audit' | 'qr' | 'guide';
type ItemFilter = 'all' | 'counted' | 'uncounted' | 'variance' | 'matched';

interface DesktopDashboardProps {
  sessions: SessionSummary[];
  session: InventorySession | null;
  selectedSessionId: string | null;
  presence: PresenceClient[];
  loading: boolean;
  error: string | null;
  wsConnected: boolean;
  flashIds: Record<string, number>;
  configuredAppUrl: string;
  operatorName: string;
  onChangeOperatorName: (name: string) => void;
  onSelectSession: (id: string) => void;
  onRefreshSessions: () => Promise<SessionSummary[]>;
  onRefreshActiveSession: (id: string) => Promise<void>;
  onOpenMobileMode: (sessionId: string) => void;
  submitScan: (
    targetSessionId: string,
    payload: {
      clientTxId: string;
      barcode: string;
      mode: 'add' | 'set';
      qty: number;
      source: 'mobile' | 'desktop';
      operatorName: string;
      note?: string;
      unknownName?: string;
      reason?: string;
    }
  ) => Promise<ScanResponsePayload & { queuedOffline?: boolean }>;
}

export const DesktopDashboard: React.FC<DesktopDashboardProps> = ({
  sessions,
  session,
  selectedSessionId,
  presence,
  loading,
  error,
  wsConnected,
  flashIds,
  configuredAppUrl,
  operatorName,
  onChangeOperatorName,
  onSelectSession,
  onRefreshSessions,
  onRefreshActiveSession,
  onOpenMobileMode,
  submitScan,
}) => {
  const [nav, setNav] = useState<NavTab>('live');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [filter, setFilter] = useState<ItemFilter>('all');
  const [query, setQuery] = useState('');
  const [quickBarcode, setQuickBarcode] = useState('');
  const [quickQty, setQuickQty] = useState('1');
  const [quickFeedback, setQuickFeedback] = useState<{
    kind: 'ok' | 'unknown' | 'err';
    text: string;
    barcode?: string;
  } | null>(null);
  const [unknownPrompt, setUnknownPrompt] = useState<{
    barcode: string;
    qty: string;
    name: string;
  } | null>(null);
  const [editingItem, setEditingItem] = useState<InventoryItem | null>(null);
  const [editingInitialTab, setEditingInitialTab] = useState<'edit' | 'history'>('edit');
  const [showNewSession, setShowNewSession] = useState(false);
  const [newName, setNewName] = useState('');
  const [newWarehouse, setNewWarehouse] = useState('انبار مرکزی');
  const [newNotes, setNewNotes] = useState('');
  const [creating, setCreating] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<SessionSummary | null>(null);
  const [copiedBarcode, setCopiedBarcode] = useState<string | null>(null);
  const [editingOperator, setEditingOperator] = useState(false);
  const [operatorDraft, setOperatorDraft] = useState(operatorName);

  const mobileDevicesCount = presence.filter((p) => p.role === 'mobile').length;

  const filteredItems = useMemo(() => {
    if (!session) return [];
    const q = normalizeDigits(query.trim().toLowerCase());
    return session.items.filter((item) => {
      const diff = item.countedQty - item.systemQty;
      if (filter === 'counted' && !item.isCounted) return false;
      if (filter === 'uncounted' && item.isCounted) return false;
      if (filter === 'variance' && (!item.isCounted || Math.abs(diff) < 0.0001)) return false;
      if (filter === 'matched' && (!item.isCounted || Math.abs(diff) >= 0.0001)) return false;
      if (!q) return true;
      return (
        item.barcode.toLowerCase().includes(q) ||
        item.name.toLowerCase().includes(q) ||
        item.sku.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.location.toLowerCase().includes(q)
      );
    });
  }, [session, filter, query]);

  const progressPct =
    session && session.totalItems > 0
      ? Math.round((session.countedItems / session.totalItems) * 100)
      : 0;

  const handleQuickScanSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session) return;
    const barcode = normalizeBarcode(quickBarcode);
    if (!barcode) return;
    const qty = Math.max(1, parseLocalizedNumber(quickQty, 1));
    setQuickFeedback(null);

    const matched = session.items.find((i) => i.barcode === barcode);
    if (!matched) {
      playScanFeedback('unknown');
      setUnknownPrompt({ barcode, qty: String(qty), name: '' });
      return;
    }

    try {
      await submitScan(session.id, {
        clientTxId: createTxId(),
        barcode,
        mode: 'add',
        qty,
        source: 'desktop',
        operatorName,
      });
      playScanFeedback('success');
      setQuickFeedback({
        kind: 'ok',
        text: `ثبت شد (+${formatNumber(qty)}): ${matched.name}`,
      });
      setQuickBarcode('');
      setQuickQty('1');
    } catch (err) {
      playScanFeedback('error');
      setQuickFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'خطا در ثبت شمارش',
      });
    }
  };

  const handleConfirmUnknownQuick = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session || !unknownPrompt) return;
    const qty = Math.max(1, parseLocalizedNumber(unknownPrompt.qty, 1));
    try {
      await submitScan(session.id, {
        clientTxId: createTxId(),
        barcode: unknownPrompt.barcode,
        mode: 'add',
        qty,
        source: 'desktop',
        operatorName,
        unknownName: unknownPrompt.name.trim(),
        note: 'ثبت بارکد شناسایی‌نشده از طریق سیستم',
      });
      setQuickFeedback({
        kind: 'unknown',
        text: `بارکد شناسایی‌نشده ${unknownPrompt.barcode} با تعداد ${formatNumber(qty)} ثبت شد.`,
      });
      setUnknownPrompt(null);
      setQuickBarcode('');
      setQuickQty('1');
    } catch (err) {
      setQuickFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'خطا در ثبت بارکد ناشناس',
      });
    }
  };

  const handleQuickPlusOne = async (item: InventoryItem) => {
    if (!session || session.status === 'closed') return;
    try {
      await submitScan(session.id, {
        clientTxId: createTxId(),
        barcode: item.barcode,
        mode: 'add',
        qty: 1,
        source: 'desktop',
        operatorName,
      });
    } catch (err) {
      setQuickFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'خطا در افزایش تعداد',
      });
    }
  };

  const handleCreateSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setCreating(true);
    try {
      const res = await api.createSession({
        name: newName.trim(),
        warehouse: newWarehouse.trim() || 'انبار اصلی',
        notes: newNotes.trim(),
        createdBy: operatorName,
      });
      await onRefreshSessions();
      onSelectSession(res.session.id);
      setShowNewSession(false);
      setNewName('');
      setNewNotes('');
      setNav('excel');
    } catch (err) {
      setQuickFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'خطا در ایجاد پرونده',
      });
    } finally {
      setCreating(false);
    }
  };

  const handleOpenClosingWorkflow = () => {
    if (!session) return;
    setNav('closing');
  };

  const handleDeleteSession = async () => {
    if (!deleteTarget) return;
    await api.deleteSession(deleteTarget.id);
    const updated = await onRefreshSessions();
    if (selectedSessionId === deleteTarget.id) {
      onSelectSession(updated[0]?.id || '');
    }
    setDeleteTarget(null);
  };

  const handleCopyBarcode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedBarcode(code);
      setTimeout(() => setCopiedBarcode(null), 1400);
    } catch {
      // ignore clipboard errors
    }
  };

  const navItems: Array<{ id: NavTab; label: string; icon: React.ReactNode; badge?: number }> = [
    { id: 'live', label: 'شمارش زنده', icon: <LayoutGrid className="w-4 h-4 shrink-0" /> },
    {
      id: 'unknown',
      label: 'بارکدهای ناشناس',
      icon: <AlertTriangle className="w-4 h-4 shrink-0" />,
      badge: session?.unknownItemsCount || 0,
    },
    { id: 'reports', label: 'گزارشات و کسری/مازاد', icon: <BarChart3 className="w-4 h-4 shrink-0" /> },
    { id: 'closing', label: 'پایان انبارگردانی', icon: <ClipboardCheck className="w-4 h-4 shrink-0" /> },
    { id: 'excel', label: 'ایمپورت و خروجی اکسل', icon: <FileSpreadsheet className="w-4 h-4 shrink-0" /> },
    { id: 'audit', label: 'تاریخچه تغییرات', icon: <History className="w-4 h-4 shrink-0" /> },
    { id: 'qr', label: 'اتصال موبایل (QR)', icon: <QrCode className="w-4 h-4 shrink-0" /> },
    { id: 'guide', label: 'آموزش و راهنما', icon: <BookOpen className="w-4 h-4 shrink-0" /> },
  ];

  const filterTabs: Array<{ id: ItemFilter; label: string }> = [
    { id: 'all', label: 'همه' },
    { id: 'counted', label: 'شمارش‌شده' },
    { id: 'uncounted', label: 'شمارش‌نشده' },
    { id: 'variance', label: 'دارای مغایرت' },
    { id: 'matched', label: 'مطابق' },
  ];

  return (
    <div className="min-h-screen flex bg-[#F7F8FA] text-slate-900 print:bg-white">
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/40 lg:hidden print:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Right Sidebar (RTL primary navigation) */}
      <aside
        className={`fixed lg:sticky top-0 right-0 z-50 lg:z-20 h-screen w-[268px] shrink-0 bg-white border-l border-slate-200 flex flex-col transition-transform duration-200 print:hidden ${
          sidebarOpen ? 'translate-x-0' : 'translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="h-16 px-5 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-teal-700 text-white flex items-center justify-center shrink-0">
              <ScanLine className="w-5 h-5" />
            </div>
            <span className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
              شمارش‌گر
            </span>
          </div>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="p-3 space-y-1 border-b border-slate-200">
          {navItems.map((item) => {
            const active = nav === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setNav(item.id);
                  setSidebarOpen(false);
                }}
                className={`w-full h-10 px-3 rounded-lg text-sm font-medium flex items-center justify-between gap-2 transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-teal-50 text-teal-900'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <span className={active ? 'text-teal-700' : 'text-slate-400'}>{item.icon}</span>
                  <span className="truncate">{item.label}</span>
                </span>
                {item.badge !== undefined && item.badge > 0 && (
                  <span className="font-mono text-xs font-semibold text-amber-700 tabular-nums">
                    {formatNumber(item.badge)}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Sessions List */}
        <div className="flex-1 overflow-y-auto p-3 space-y-2">
          <div className="px-2 pt-1 flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-500">پرونده‌های انبارگردانی</span>
            <button
              type="button"
              onClick={() => setShowNewSession(true)}
              className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-900 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>جدید</span>
            </button>
          </div>

          <div className="space-y-1">
            {sessions.map((s) => {
              const selected = s.id === selectedSessionId;
              return (
                <div
                  key={s.id}
                  className={`group rounded-lg px-3 py-2.5 border transition-colors ${
                    selected
                      ? 'bg-slate-50 border-slate-300'
                      : 'bg-transparent border-transparent hover:bg-slate-50'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      onSelectSession(s.id);
                      setSidebarOpen(false);
                    }}
                    className="w-full text-right cursor-pointer"
                  >
                    <div className="text-sm font-medium text-slate-900 truncate">{s.name}</div>
                    <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500 tabular-nums">
                      <span>
                        {formatNumber(s.countedItems)}/{formatNumber(s.totalItems)} قلم
                        {s.status === 'closed' ? ' · بسته' : ''}
                      </span>
                      {s.connectedDevices > 0 && (
                        <span className="text-teal-700 font-medium">
                          {formatNumber(s.connectedDevices)} آنلاین
                        </span>
                      )}
                    </div>
                  </button>
                  {sessions.length > 1 && (
                    <div className="hidden group-hover:flex items-center justify-end mt-1 pt-1 border-t border-slate-200/70">
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(s)}
                        className="text-[11px] text-rose-600 hover:text-rose-800 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>حذف</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Operator identity footer */}
        <div className="p-3 border-t border-slate-200 shrink-0">
          {editingOperator ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                onChangeOperatorName(operatorDraft.trim() || 'مدیر انبار');
                setEditingOperator(false);
              }}
              className="flex items-center gap-1.5"
            >
              <input
                type="text"
                autoFocus
                value={operatorDraft}
                onChange={(e) => setOperatorDraft(e.target.value)}
                className="flex-1 h-8 rounded-md border border-slate-300 px-2 text-xs"
              />
              <button
                type="submit"
                className="px-2.5 h-8 rounded-md bg-teal-700 text-white text-xs cursor-pointer"
              >
                ثبت
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => {
                setOperatorDraft(operatorName);
                setEditingOperator(true);
              }}
              className="w-full px-2 py-2 rounded-lg hover:bg-slate-50 flex items-center justify-between gap-2 text-xs text-slate-700 cursor-pointer"
            >
              <span className="flex items-center gap-2 min-w-0">
                <User className="w-4 h-4 text-slate-400 shrink-0" />
                <span className="truncate font-medium">{operatorName}</span>
              </span>
              <span className="text-[11px] text-slate-400 whitespace-nowrap">تغییر نام</span>
            </button>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract: single row, concise breadcrumb + primary action */}
        <header className="sticky top-0 z-10 h-16 bg-white/95 backdrop-blur-xs border-b border-slate-200 px-4 lg:px-7 flex items-center justify-between gap-4 print:hidden">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer shrink-0"
              aria-label="منو"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <div className="text-sm lg:text-base font-bold text-slate-900 truncate">
                {session ? session.name : 'پرونده‌ای انتخاب نشده'}
              </div>
              <div className="text-xs text-slate-500 flex items-center gap-2 truncate">
                <span>{session?.warehouse || 'انبارگردانی'}</span>
                <span>·</span>
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      wsConnected ? 'bg-emerald-600' : 'bg-amber-500'
                    }`}
                  />
                  <span>
                    {wsConnected ? 'همگام‌سازی زنده' : 'در حال اتصال...'}
                    {mobileDevicesCount > 0 ? ` (${formatNumber(mobileDevicesCount)} موبایل)` : ''}
                  </span>
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton compact />
            {session && (
              <button
                type="button"
                onClick={handleOpenClosingWorkflow}
                className="hidden sm:inline-flex items-center gap-1.5 h-10 px-3 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {session.status === 'active' ? (
                  <>
                    <Lock className="w-3.5 h-3.5" />
                    <span>پایان انبارگردانی</span>
                  </>
                ) : (
                  <>
                    <Unlock className="w-3.5 h-3.5" />
                    <span>مدیریت پرونده بسته</span>
                  </>
                )}
              </button>
            )}
            <button
              type="button"
              onClick={() => setNav('qr')}
              className="h-10 px-4 rounded-lg bg-teal-700 text-white text-xs sm:text-sm font-medium hover:bg-teal-800 transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <QrCode className="w-4 h-4 shrink-0" />
              <span>اتصال موبایل</span>
            </button>
          </div>
        </header>

        {/* Body Viewport */}
        <main className="flex-1 p-4 lg:p-7 max-w-[1440px] w-full mx-auto space-y-6 print:p-0 print:max-w-none">
          {loading ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="h-24 rounded-xl bg-white border border-slate-200 animate-pulse" />
                ))}
              </div>
              <div className="h-80 rounded-xl bg-white border border-slate-200 animate-pulse" />
            </div>
          ) : error ? (
            <div className="bg-rose-50 border border-rose-200 rounded-xl p-6 text-sm text-rose-800">
              {error}
            </div>
          ) : nav === 'guide' ? (
            <GuidePanel
              onNavigate={(t) => setNav(t)}
              onOpenNewSession={() => setShowNewSession(true)}
              onOpenMobileMode={session ? () => onOpenMobileMode(session.id) : undefined}
            />
          ) : !session ? (
            <div className="bg-white border border-slate-200 rounded-xl py-16 px-6 text-center">
              <h2 className="text-lg font-bold text-slate-900">اولین پرونده انبارگردانی را بسازید</h2>
              <p className="text-sm text-slate-500 mt-1.5 max-w-md mx-auto">
                پس از ایجاد پرونده، لیست کالاها را از فایل اکسل ایمپورت کنید و با اسکن کد QR شروع به شمارش زنده با موبایل نمایید.
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowNewSession(true)}
                  className="h-10 px-5 rounded-lg bg-teal-700 text-white text-sm font-medium hover:bg-teal-800 inline-flex items-center gap-2 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>ایجاد پرونده جدید</span>
                </button>
                <button
                  type="button"
                  onClick={() => setNav('guide')}
                  className="h-10 px-4 rounded-lg border border-slate-300 bg-white text-slate-700 text-sm font-medium hover:bg-slate-50 inline-flex items-center gap-2 cursor-pointer"
                >
                  <BookOpen className="w-4 h-4" />
                  <span>مشاهده آموزش</span>
                </button>
              </div>
            </div>
          ) : nav === 'live' ? (
            <>
              {/* Flat 4-cell KPI strip */}
              <div className="bg-white border border-slate-200 rounded-xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x lg:divide-x-reverse divide-slate-200">
                <div className="p-5">
                  <div className="text-xs text-slate-500">پیشرفت شمارش اقلام</div>
                  <div className="mt-1.5 flex items-baseline justify-between gap-2">
                    <span className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                      {formatNumber(session.countedItems)}
                      <span className="text-sm font-normal text-slate-400">
                        {' '}
                        / {formatNumber(session.totalItems)}
                      </span>
                    </span>
                    <span className="text-xs font-mono font-semibold text-teal-700 tabular-nums">
                      {progressPct}%
                    </span>
                  </div>
                  <div className="mt-2.5 h-1.5 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full bg-teal-700 rounded-full transition-all duration-300"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                </div>

                <div className="p-5">
                  <div className="text-xs text-slate-500">شمارش‌شده در برابر موجودی سیستم</div>
                  <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900">
                    {formatNumber(session.totalCountedQty)}
                  </div>
                  <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
                    موجودی سیستم: {formatNumber(session.totalSystemQty)}
                  </div>
                </div>

                <div className="p-5">
                  <div className="text-xs text-slate-500">اقلام دارای مغایرت</div>
                  <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-rose-700">
                    {formatNumber(session.varianceItems)}
                  </div>
                  <div className="mt-1 text-xs text-slate-500 tabular-nums">
                    مطابق: {formatNumber(session.matchedItems)} · شمارش‌نشده:{' '}
                    {formatNumber(session.uncountedItems)}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setNav('unknown')}
                  className="p-5 text-right hover:bg-slate-50/80 transition-colors cursor-pointer"
                >
                  <div className="text-xs text-slate-500">بارکدهای شناسایی‌نشده</div>
                  <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-amber-700">
                    {formatNumber(session.unknownItemsCount)}
                  </div>
                  <div className="mt-1 text-xs text-slate-500 tabular-nums">
                    جمع تعداد ثبت‌شده: {formatNumber(session.totalUnknownQty)}
                  </div>
                </button>
              </div>

              {/* Quick Desktop Scan Bar (USB Barcode Gun or manual entry) */}
              {session.status === 'active' && (
                <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                  <form
                    onSubmit={(e) => void handleQuickScanSubmit(e)}
                    className="flex flex-col sm:flex-row sm:items-end gap-3"
                  >
                    <label className="flex-1 block">
                      <span className="text-xs font-medium text-slate-700 mb-1 block">
                        ثبت سریع با بارکدخوان سیستم یا ورود دستی
                      </span>
                      <div className="relative">
                        <ScanLine className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          dir="ltr"
                          value={quickBarcode}
                          onChange={(e) => setQuickBarcode(e.target.value)}
                          placeholder="بارکد را اسکن کنید یا بنویسید و Enter بزنید..."
                          className="w-full h-10 rounded-lg border border-slate-300 bg-white pr-9 pl-3 text-left font-mono text-sm focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/15"
                        />
                      </div>
                    </label>
                    <label className="w-full sm:w-28 block">
                      <span className="text-xs font-medium text-slate-700 mb-1 block">تعداد</span>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={quickQty}
                        onChange={(e) => setQuickQty(e.target.value)}
                        className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-center font-mono tabular-nums text-sm focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/15"
                      />
                    </label>
                    <button
                      type="submit"
                      className="h-10 px-5 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      ثبت شمارش
                    </button>
                  </form>

                  {quickFeedback && (
                    <div
                      className={`text-xs px-3 py-2 rounded-lg flex items-center gap-2 ${
                        quickFeedback.kind === 'ok'
                          ? 'bg-emerald-50 text-emerald-900 border border-emerald-200'
                          : quickFeedback.kind === 'unknown'
                          ? 'bg-amber-50 text-amber-900 border border-amber-200'
                          : 'bg-rose-50 text-rose-900 border border-rose-200'
                      }`}
                    >
                      {quickFeedback.kind === 'ok' ? (
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 shrink-0" />
                      )}
                      <span>{quickFeedback.text}</span>
                    </div>
                  )}

                  {unknownPrompt && (
                    <form
                      onSubmit={(e) => void handleConfirmUnknownQuick(e)}
                      className="rounded-lg border border-amber-300 bg-amber-50 p-3.5 flex flex-col md:flex-row md:items-end gap-3"
                    >
                      <div className="md:w-48">
                        <div className="text-xs font-semibold text-amber-900">بارکد شناسایی نشد</div>
                        <div className="font-mono text-sm font-bold text-amber-950 mt-0.5 tabular-nums">
                          {unknownPrompt.barcode}
                        </div>
                      </div>
                      <label className="flex-1 block">
                        <span className="text-[11px] font-medium text-amber-900 mb-1 block">
                          نام پیشنهادی (اختیاری)
                        </span>
                        <input
                          type="text"
                          value={unknownPrompt.name}
                          onChange={(e) =>
                            setUnknownPrompt({ ...unknownPrompt, name: e.target.value })
                          }
                          placeholder="مثلاً بسته شکلات تلخ"
                          className="w-full h-9 rounded-md border border-amber-300 bg-white px-2.5 text-sm"
                        />
                      </label>
                      <label className="w-24 block">
                        <span className="text-[11px] font-medium text-amber-900 mb-1 block">تعداد</span>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={unknownPrompt.qty}
                          onChange={(e) =>
                            setUnknownPrompt({ ...unknownPrompt, qty: e.target.value })
                          }
                          className="w-full h-9 rounded-md border border-amber-300 bg-white px-2 text-center font-mono text-sm font-bold"
                        />
                      </label>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="submit"
                          className="h-9 px-3.5 rounded-md bg-amber-700 text-white text-xs font-medium hover:bg-amber-800 cursor-pointer whitespace-nowrap"
                        >
                          ثبت ناشناس
                        </button>
                        <button
                          type="button"
                          onClick={() => setUnknownPrompt(null)}
                          className="h-9 px-3 rounded-md border border-amber-300 bg-white text-xs text-amber-900 cursor-pointer"
                        >
                          لغو
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              )}

              {/* Live Count Table */}
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="p-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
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

                  <div className="flex items-center gap-2 w-full lg:w-auto">
                    <div className="relative flex-1 lg:w-72">
                      <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="جستجو در نام، بارکد، SKU یا قفسه..."
                        className="w-full h-9 rounded-lg border border-slate-300 bg-white pr-9 pl-3 text-sm focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/15"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => exportSessionToExcel(session)}
                      className="h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                      title="دانلود گزارش اکسل پرونده"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">خروجی اکسل</span>
                    </button>
                  </div>
                </div>

                {session.items.length === 0 ? (
                  <div className="py-16 px-6 text-center">
                    <FileSpreadsheet className="w-9 h-9 text-slate-300 mx-auto mb-3" />
                    <p className="text-sm font-semibold text-slate-800">
                      هنوز لیستی در این پرونده ایمپورت نشده است.
                    </p>
                    <p className="text-xs text-slate-500 mt-1">
                      فایل اکسل اطلاعات کالاهای سیستم را آپلود کنید تا شمارش زنده آغاز شود.
                    </p>
                    <button
                      type="button"
                      onClick={() => setNav('excel')}
                      className="mt-4 h-10 px-5 rounded-lg bg-teal-700 text-white text-sm font-medium hover:bg-teal-800 cursor-pointer"
                    >
                      ایمپورت فایل اکسل
                    </button>
                  </div>
                ) : filteredItems.length === 0 ? (
                  <div className="py-12 text-center text-sm text-slate-500">
                    هیچ کالایی با فیلتر فعلی یافت نشد.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm text-right">
                      <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                        <tr>
                          <th className="py-2.5 px-4 font-medium whitespace-nowrap">بارکد</th>
                          <th className="py-2.5 px-4 font-medium">نام کالا</th>
                          <th className="py-2.5 px-4 font-medium text-left whitespace-nowrap">
                            موجودی سیستم
                          </th>
                          <th className="py-2.5 px-4 font-medium text-left whitespace-nowrap">
                            شمارش زنده
                          </th>
                          <th className="py-2.5 px-4 font-medium text-left whitespace-nowrap">
                            مغایرت
                          </th>
                          <th className="py-2.5 px-4 font-medium whitespace-nowrap">آخرین ثبت</th>
                          <th className="py-2.5 px-4 font-medium text-left whitespace-nowrap">
                            عملیات
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredItems.map((item) => {
                          const diff = item.isCounted ? item.countedQty - item.systemQty : 0;
                          const isFlashing = !!flashIds[item.id];
                          return (
                            <tr
                              key={item.id}
                              className={`hover:bg-slate-50/70 transition-colors ${
                                isFlashing ? 'animate-live-flash' : ''
                              }`}
                            >
                              <td className="py-3 px-4 whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => void handleCopyBarcode(item.barcode)}
                                  className="inline-flex items-center gap-1.5 font-mono text-xs text-slate-700 hover:text-teal-800 cursor-pointer tabular-nums"
                                  title="کپی بارکد"
                                >
                                  <span>{item.barcode}</span>
                                  {copiedBarcode === item.barcode ? (
                                    <Check className="w-3 h-3 text-emerald-600" />
                                  ) : (
                                    <Copy className="w-3 h-3 text-slate-300" />
                                  )}
                                </button>
                                <div className="text-[11px] font-mono text-slate-400">
                                  {item.sku}
                                  {item.location ? ` · ${item.location}` : ''}
                                </div>
                              </td>
                              <td className="py-3 px-4 min-w-[210px]">
                                <div className="font-medium text-slate-900 leading-snug">
                                  {item.name}
                                </div>
                                <div className="text-[11px] text-slate-500 mt-0.5">
                                  {item.category || 'عمومی'} · {item.unit}
                                  {item.note ? ` · ${item.note}` : ''}
                                </div>
                              </td>
                              <td className="py-3 px-4 text-left font-mono tabular-nums text-slate-600 whitespace-nowrap">
                                {formatNumber(item.systemQty)}
                              </td>
                              <td className="py-3 px-4 text-left font-mono tabular-nums whitespace-nowrap">
                                {item.isCounted ? (
                                  <span className="text-base font-bold text-slate-900">
                                    {formatNumber(item.countedQty)}
                                  </span>
                                ) : (
                                  <span className="text-xs text-slate-400">—</span>
                                )}
                              </td>
                              <td className="py-3 px-4 text-left font-mono tabular-nums text-xs whitespace-nowrap">
                                {!item.isCounted ? (
                                  <span className="text-slate-400">شمارش‌نشده</span>
                                ) : diff === 0 ? (
                                  <span className="text-emerald-700 font-semibold">مطابق</span>
                                ) : diff > 0 ? (
                                  <span className="text-teal-700 font-semibold">
                                    مازاد ({formatSigned(diff)})
                                  </span>
                                ) : (
                                  <span className="text-rose-700 font-semibold">
                                    کسری ({formatSigned(diff)})
                                  </span>
                                )}
                              </td>
                              <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                                {item.lastCountedAt ? (
                                  <div>
                                    <div className="flex items-center gap-1.5">
                                      {item.lastSource === 'mobile' ? (
                                        <Smartphone className="w-3.5 h-3.5 text-teal-700 shrink-0" />
                                      ) : (
                                        <Monitor className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                                      )}
                                      <span>{item.lastOperator || '—'}</span>
                                      <span className="text-slate-300">·</span>
                                      <span className="text-slate-500">
                                        {getSourceLabel(item.lastSource)}
                                      </span>
                                    </div>
                                    <div className="text-[11px] font-mono text-slate-400 tabular-nums mt-0.5">
                                      {formatTimeOnly(item.lastCountedAt)}
                                    </div>
                                  </div>
                                ) : (
                                  <span className="text-slate-400">—</span>
                                )}
                              </td>
                              <td className="py-3 px-4 text-left whitespace-nowrap">
                                <div className="inline-flex items-center gap-1.5">
                                  {session.status === 'active' && (
                                    <button
                                      type="button"
                                      onClick={() => void handleQuickPlusOne(item)}
                                      className="h-8 px-2.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-mono font-semibold text-slate-800 hover:bg-slate-100 cursor-pointer"
                                      title="افزودن ۱ عدد"
                                    >
                                      +1
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingInitialTab('edit');
                                      setEditingItem(item);
                                    }}
                                    className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                    <span>ویرایش</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingInitialTab('history');
                                      setEditingItem(item);
                                    }}
                                    className="h-8 w-8 rounded-lg border border-slate-200 bg-white text-slate-500 hover:text-slate-900 hover:bg-slate-50 inline-flex items-center justify-center cursor-pointer"
                                    title="مشاهده تاریخچه تغییرات این کالا"
                                    aria-label="تاریخچه کالا"
                                  >
                                    <History className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          ) : nav === 'unknown' ? (
            <UnknownItemsPanel
              sessionId={session.id}
              items={session.unknownItems}
              operatorName={operatorName}
              source="desktop"
              sessionClosed={session.status === 'closed'}
              flashIds={flashIds}
            />
          ) : nav === 'reports' ? (
            <ReportsPanel session={session} />
          ) : nav === 'closing' ? (
            <ClosingWorkflowPanel
              session={session}
              operatorName={operatorName}
              onNavigate={(t) => setNav(t)}
              onSessionUpdated={() => onRefreshActiveSession(session.id)}
            />
          ) : nav === 'excel' ? (
            <ExcelPanel
              session={session}
              operatorName={operatorName}
              onImported={() => setNav('live')}
              onWorkbookRestored={() => {
                void onRefreshSessions().then((list) => {
                  if (list.length === 0) return;
                  const target = list.find((s) => s.id === selectedSessionId)?.id || list[0].id;
                  onSelectSession(target);
                  void onRefreshActiveSession(target);
                });
              }}
            />
          ) : nav === 'audit' ? (
            <AuditTrailPanel logs={session.auditLogs} />
          ) : (
            <QRPairingPanel
              session={session}
              presence={presence}
              configuredAppUrl={configuredAppUrl}
              onOpenMobileMode={onOpenMobileMode}
            />
          )}
        </main>
      </div>

      {/* Create New Session Modal */}
      {showNewSession && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowNewSession(false)}
        >
          <div
            className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-2xl p-6 space-y-4 animate-sheet-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-bold text-slate-900">ایجاد پرونده انبارگردانی جدید</h3>
              <button
                type="button"
                onClick={() => setShowNewSession(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleCreateSession(e)} className="space-y-3.5">
              <label className="block">
                <span className="text-xs font-medium text-slate-700 mb-1 block">
                  نام پرونده <span className="text-rose-600">*</span>
                </span>
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="مثلاً انبارگردانی بهمن ۱۴۰۵"
                  className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/15"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700 mb-1 block">نام انبار / شعبه</span>
                <input
                  type="text"
                  value={newWarehouse}
                  onChange={(e) => setNewWarehouse(e.target.value)}
                  className="w-full h-10 rounded-lg border border-slate-300 px-3 text-sm focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/15"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700 mb-1 block">توضیحات (اختیاری)</span>
                <textarea
                  rows={2}
                  value={newNotes}
                  onChange={(e) => setNewNotes(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 p-2.5 text-sm resize-none focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/15"
                />
              </label>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowNewSession(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-sm text-slate-700 cursor-pointer"
                >
                  انصراف
                </button>
                <button
                  type="submit"
                  disabled={creating || !newName.trim()}
                  className="px-5 py-2 rounded-lg bg-teal-700 text-white text-sm font-medium hover:bg-teal-800 disabled:opacity-50 cursor-pointer"
                >
                  {creating ? 'در حال ایجاد...' : 'ایجاد پرونده'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Session Confirmation Modal */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          onClick={() => setDeleteTarget(null)}
        >
          <div
            className="w-full max-w-sm bg-white rounded-2xl border border-slate-200 shadow-2xl p-6 space-y-4 animate-sheet-in"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-bold text-slate-900">حذف پرونده انبارگردانی</h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              آیا از حذف دائمی پرونده «{deleteTarget.name}» همراه با تمام شمارش‌ها و تاریخچه آن مطمئن هستید؟
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 text-sm text-slate-700 cursor-pointer"
              >
                انصراف
              </button>
              <button
                type="button"
                onClick={() => void handleDeleteSession()}
                className="px-4 py-2 rounded-lg bg-rose-700 text-white text-sm font-medium hover:bg-rose-800 cursor-pointer"
              >
                حذف پرونده
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Item & Item History Modal */}
      {editingItem && session && (
        <EditItemModal
          sessionId={session.id}
          item={session.items.find((i) => i.id === editingItem.id) || editingItem}
          logs={session.auditLogs}
          operatorName={operatorName}
          source="desktop"
          sessionClosed={session.status === 'closed'}
          initialTab={editingInitialTab}
          onClose={() => setEditingItem(null)}
        />
      )}
    </div>
  );
};
