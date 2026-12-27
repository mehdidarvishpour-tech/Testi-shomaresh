import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import {
  Camera,
  CameraOff,
  AlertTriangle,
  CheckCircle2,
  ListChecks,
  ScanLine,
  Monitor,
  User,
  Pencil,
  Plus,
  Minus,
  X,
  Search,
  Flashlight,
  Zap,
} from 'lucide-react';
import type {
  InventoryItem,
  InventorySession,
  ScanResponsePayload,
  SessionSummary,
  UnknownItem,
} from '../types';
import { api } from '../utils/api';
import {
  createTxId,
  formatNumber,
  formatSigned,
  formatTimeOnly,
  normalizeBarcode,
  parseLocalizedNumber,
  playScanFeedback,
} from '../utils/format';
import { EditItemModal } from './EditItemModal';
import { PWAInstallButton } from './PWAInstallButton';

interface MobileScannerViewProps {
  sessions: SessionSummary[];
  session: InventorySession | null;
  selectedSessionId: string | null;
  onSelectSession: (id: string) => void;
  wsConnected: boolean;
  operatorName: string;
  onChangeOperatorName: (name: string) => void;
  onSwitchToDesktop: () => void;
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

type MobileTab = 'scanner' | 'recent' | 'unknown';
type ScannerEngine = 'native' | 'fallback' | null;

interface NativeBarcodeDetector {
  detect: (source: HTMLVideoElement) => Promise<Array<{ rawValue: string }>>;
}

interface PendingSheetState {
  barcode: string;
  matchedItem: InventoryItem | null;
  existingUnknown: UnknownItem | null;
  qty: string;
  mode: 'add' | 'set';
  unknownName: string;
  note: string;
}

const FAST_FORMATS = [
  Html5QrcodeSupportedFormats.EAN_13,
  Html5QrcodeSupportedFormats.EAN_8,
  Html5QrcodeSupportedFormats.UPC_A,
  Html5QrcodeSupportedFormats.UPC_E,
  Html5QrcodeSupportedFormats.CODE_128,
  Html5QrcodeSupportedFormats.CODE_39,
  Html5QrcodeSupportedFormats.QR_CODE,
];

const NATIVE_FORMATS = [
  'ean_13',
  'ean_8',
  'upc_a',
  'upc_e',
  'code_128',
  'code_39',
  'itf',
  'qr_code',
];

export const MobileScannerView: React.FC<MobileScannerViewProps> = ({
  sessions,
  session,
  selectedSessionId,
  onSelectSession,
  wsConnected,
  operatorName,
  onChangeOperatorName,
  onSwitchToDesktop,
  submitScan,
}) => {
  const [tab, setTab] = useState<MobileTab>('scanner');
  const [cameraActive, setCameraActive] = useState(false);
  const [engineUsed, setEngineUsed] = useState<ScannerEngine>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [manualBarcode, setManualBarcode] = useState('');
  const [turboMode, setTurboMode] = useState(true);
  const [turboQty, setTurboQty] = useState(1);
  const [scanFlash, setScanFlash] = useState(false);
  const [lastTurboHit, setLastTurboHit] = useState<{
    name: string;
    barcode: string;
    added: number;
    time: string;
  } | null>(null);
  const [pendingSheet, setPendingSheet] = useState<PendingSheetState | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [toast, setToast] = useState<{ kind: 'ok' | 'warn' | 'err'; text: string } | null>(null);
  const [editingItem, setEditingItem] = useState<InventoryItem | null>(null);
  const [showOperatorEdit, setShowOperatorEdit] = useState(false);
  const [operatorDraft, setOperatorDraft] = useState(operatorName);
  const [listQuery, setListQuery] = useState('');
  const [editingUnknown, setEditingUnknown] = useState<UnknownItem | null>(null);
  const [unkQtyDraft, setUnkQtyDraft] = useState('');
  const [unkNameDraft, setUnkNameDraft] = useState('');

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const detectorRef = useRef<NativeBarcodeDetector | null>(null);
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const detectingBusyRef = useRef(false);
  const lastScanRef = useRef<{ code: string; at: number }>({ code: '', at: 0 });
  const scannerRegionId = 'shomargar-qr-reader';

  const sessionRef = useRef(session);
  sessionRef.current = session;
  const turboRef = useRef(turboMode);
  turboRef.current = turboMode;
  const turboQtyRef = useRef(turboQty);
  turboQtyRef.current = turboQty;
  const pendingOpenRef = useRef(false);
  pendingOpenRef.current = !!pendingSheet;
  const operatorRef = useRef(operatorName);
  operatorRef.current = operatorName;

  const showToast = useCallback((kind: 'ok' | 'warn' | 'err', text: string) => {
    setToast({ kind, text });
    setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 2200);
  }, []);

  const stopCamera = useCallback(async () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    detectorRef.current = null;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    const instance = scannerRef.current;
    scannerRef.current = null;
    if (instance) {
      try {
        if (instance.isScanning) {
          await instance.stop();
        }
        instance.clear();
      } catch {
        // ignore stop errors on unmount
      }
    }
    setCameraActive(false);
    setEngineUsed(null);
    setTorchSupported(false);
    setTorchOn(false);
  }, []);

  const handleBarcodeDetected = useCallback(
    async (rawCode: string) => {
      const barcode = normalizeBarcode(rawCode);
      const currentSession = sessionRef.current;
      if (!barcode || !currentSession) return;

      const matchedItem = currentSession.items.find((i) => i.barcode === barcode) || null;
      const existingUnknown = currentSession.unknownItems.find((u) => u.barcode === barcode) || null;

      if (matchedItem) {
        if (turboRef.current && currentSession.status === 'active') {
          const addAmount = turboQtyRef.current;
          playScanFeedback('success');
          setScanFlash(true);
          setTimeout(() => setScanFlash(false), 260);
          setLastTurboHit({
            name: matchedItem.name,
            barcode: matchedItem.barcode,
            added: addAmount,
            time: new Date().toISOString(),
          });
          try {
            const res = await submitScan(currentSession.id, {
              clientTxId: createTxId(),
              barcode,
              mode: 'add',
              qty: addAmount,
              source: 'mobile',
              operatorName: operatorRef.current,
            });
            if (res.queuedOffline) {
              showToast('warn', `آفلاین ذخیره شد (+${addAmount}): ${matchedItem.name}`);
            }
          } catch (err) {
            playScanFeedback('error');
            showToast('err', err instanceof Error ? err.message : 'خطا در ثبت اسکن');
          }
          return;
        }
        playScanFeedback('success');
        setPendingSheet({
          barcode,
          matchedItem,
          existingUnknown: null,
          qty: '1',
          mode: 'add',
          unknownName: '',
          note: '',
        });
      } else {
        playScanFeedback('unknown');
        setPendingSheet({
          barcode,
          matchedItem: null,
          existingUnknown,
          qty: '1',
          mode: 'add',
          unknownName: existingUnknown?.name || '',
          note: existingUnknown?.note || '',
        });
      }
    },
    [showToast, submitScan]
  );

  // Smart cooldown: different barcodes scan immediately (0ms), identical barcode waits 900ms
  const processCameraFrameCode = useCallback(
    (decodedText: string) => {
      if (pendingOpenRef.current) return;
      const clean = normalizeBarcode(decodedText);
      if (!clean) return;
      const now = Date.now();
      const cooldown = turboRef.current ? 900 : 1400;
      if (clean === lastScanRef.current.code && now - lastScanRef.current.at < cooldown) {
        return;
      }
      lastScanRef.current = { code: clean, at: now };
      void handleBarcodeDetected(clean);
    },
    [handleBarcodeDetected]
  );

  const startCamera = useCallback(async () => {
    setCameraError(null);
    if (!window.isSecureContext && window.location.hostname !== 'localhost') {
      setCameraError('برای فعال‌سازی دوربین موبایل، لینک باید با HTTPS باز شود.');
      return;
    }
    await stopCamera();

    // Strategy 1: Hardware-accelerated native BarcodeDetector (very fast on Android Chrome!)
    const BarcodeDetectorCtor = (
      window as unknown as {
        BarcodeDetector?: new (opts?: { formats?: string[] }) => NativeBarcodeDetector;
      }
    ).BarcodeDetector;

    if (BarcodeDetectorCtor && navigator.mediaDevices?.getUserMedia) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
        const video = videoRef.current;
        if (!video) {
          stream.getTracks().forEach((t) => t.stop());
          throw new Error('video element unavailable');
        }
        streamRef.current = stream;
        video.srcObject = stream;
        await video.play();

        const track = stream.getVideoTracks()[0];
        const caps = track?.getCapabilities?.() as { torch?: boolean; focusMode?: string[] } | undefined;
        setTorchSupported(!!caps?.torch);
        if (caps?.focusMode?.includes('continuous')) {
          void track.applyConstraints({
            advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet],
          }).catch(() => {});
        }

        const detector = new BarcodeDetectorCtor({ formats: NATIVE_FORMATS });
        detectorRef.current = detector;
        setEngineUsed('native');
        setCameraActive(true);

        const tick = () => {
          if (!detectorRef.current || !videoRef.current) return;
          if (videoRef.current.readyState >= 2 && !detectingBusyRef.current) {
            detectingBusyRef.current = true;
            detectorRef.current
              .detect(videoRef.current)
              .then((codes) => {
                if (codes && codes.length > 0 && codes[0].rawValue) {
                  processCameraFrameCode(codes[0].rawValue);
                }
              })
              .catch(() => {})
              .finally(() => {
                detectingBusyRef.current = false;
              });
          }
          rafRef.current = requestAnimationFrame(tick);
        };
        rafRef.current = requestAnimationFrame(tick);
        return;
      } catch {
        // Gracefully fall back to tuned Html5Qrcode if native API fails or rejects formats
        await stopCamera();
      }
    }

    // Strategy 2: Tuned Html5Qrcode with restricted retail formats, 20fps, disableFlip
    try {
      const qr = new Html5Qrcode(scannerRegionId, {
        verbose: false,
        formatsToSupport: FAST_FORMATS,
        experimentalFeatures: { useBarCodeDetectorIfSupported: true },
      });
      scannerRef.current = qr;
      await qr.start(
        { facingMode: 'environment' },
        {
          fps: 20,
          disableFlip: true,
          qrbox: (vw, vh) => ({
            width: Math.min(300, Math.floor(vw * 0.85)),
            height: Math.min(170, Math.floor(vh * 0.5)),
          }),
          aspectRatio: 1.5,
        },
        (decodedText) => processCameraFrameCode(decodedText),
        () => {}
      );
      setEngineUsed('fallback');
      setCameraActive(true);
      try {
        const caps = qr.getRunningTrackCapabilities() as { torch?: boolean };
        setTorchSupported(!!caps?.torch);
      } catch {
        setTorchSupported(false);
      }
    } catch {
      setCameraActive(false);
      setEngineUsed(null);
      setCameraError(
        'دسترسی به دوربین برقرار نشد. لطفاً مجوز دوربین مرورگر را تایید کنید یا بارکد را به‌صورت دستی وارد نمایید.'
      );
    }
  }, [processCameraFrameCode, stopCamera]);

  const toggleTorch = async () => {
    if (!torchSupported) return;
    const next = !torchOn;
    try {
      if (engineUsed === 'native' && streamRef.current) {
        const track = streamRef.current.getVideoTracks()[0];
        await track.applyConstraints({
          advanced: [{ torch: next } as MediaTrackConstraintSet],
        });
        setTorchOn(next);
      } else if (scannerRef.current) {
        await scannerRef.current.applyVideoConstraints({
          advanced: [{ torch: next } as MediaTrackConstraintSet],
        });
        setTorchOn(next);
      }
    } catch {
      setTorchSupported(false);
    }
  };

  useEffect(() => {
    return () => {
      void stopCamera();
    };
  }, [stopCamera]);

  useEffect(() => {
    if (tab !== 'scanner' && cameraActive) {
      void stopCamera();
    }
  }, [tab, cameraActive, stopCamera]);

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const code = normalizeBarcode(manualBarcode);
    if (!code) return;
    setManualBarcode('');
    void handleBarcodeDetected(code);
  };

  const handleConfirmPending = async () => {
    if (!pendingSheet || !session) return;
    const qty = Math.max(0, parseLocalizedNumber(pendingSheet.qty, 0));
    if (qty === 0 && pendingSheet.mode === 'add') {
      showToast('err', 'لطفاً تعدادی بیشتر از صفر وارد کنید.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await submitScan(session.id, {
        clientTxId: createTxId(),
        barcode: pendingSheet.barcode,
        mode: pendingSheet.mode,
        qty,
        source: 'mobile',
        operatorName,
        unknownName: pendingSheet.matchedItem ? undefined : pendingSheet.unknownName.trim(),
        note: pendingSheet.note.trim() || undefined,
      });
      if (res.queuedOffline) {
        showToast('warn', `در صف آفلاین ذخیره شد: ${pendingSheet.barcode}`);
      } else if (pendingSheet.matchedItem) {
        showToast('ok', `به‌روزرسانی شد: ${pendingSheet.matchedItem.name}`);
      } else {
        showToast('warn', `بارکد ناشناس ${pendingSheet.barcode} با تعداد ${formatNumber(qty)} ثبت شد`);
      }
      setPendingSheet(null);
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'خطا در ثبت');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveUnknownEdit = async () => {
    if (!editingUnknown || !session) return;
    setSubmitting(true);
    try {
      await api.editUnknown(session.id, editingUnknown.id, {
        qty: Math.max(0, parseLocalizedNumber(unkQtyDraft, 0)),
        name: unkNameDraft.trim(),
        source: 'mobile',
        operatorName,
        reason: 'ویرایش از اپلیکیشن موبایل',
      });
      showToast('ok', 'بارکد ناشناس ویرایش شد.');
      setEditingUnknown(null);
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'خطا در ویرایش');
    } finally {
      setSubmitting(false);
    }
  };

  const recentCounted = (session?.items ?? [])
    .filter((i) => i.isCounted)
    .filter((i) => {
      const q = normalizeBarcode(listQuery).toLowerCase();
      if (!q) return true;
      return (
        i.barcode.toLowerCase().includes(q) ||
        i.name.toLowerCase().includes(q) ||
        i.sku.toLowerCase().includes(q)
      );
    })
    .sort((a, b) => (b.lastCountedAt || '').localeCompare(a.lastCountedAt || ''));

  const liveTurboItem = lastTurboHit
    ? session?.items.find((i) => i.barcode === lastTurboHit.barcode)
    : null;

  return (
    <div className="min-h-screen bg-[#F7F8FA] flex flex-col pb-20 lg:pb-6">
      {/* Compact Sticky Top Bar */}
      <header className="sticky top-0 z-30 h-14 bg-white/95 backdrop-blur-md border-b border-slate-200 px-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-teal-700 text-white flex items-center justify-center shrink-0">
            <ScanLine className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-bold text-slate-900 truncate leading-tight">
              {session ? session.name : 'اسکنر شمارش‌گر'}
            </div>
            <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
              <span
                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                  wsConnected ? 'bg-emerald-600' : 'bg-amber-500'
                }`}
              />
              <span>{wsConnected ? 'متصل زنده' : 'در حال اتصال...'}</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <PWAInstallButton compact />
          <button
            type="button"
            onClick={() => {
              setOperatorDraft(operatorName);
              setShowOperatorEdit(true);
            }}
            className="min-h-[38px] px-2.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-1 cursor-pointer"
            title="نام اپراتور"
          >
            <User className="w-3.5 h-3.5 shrink-0" />
            <span className="max-w-[70px] truncate">{operatorName}</span>
          </button>
          <button
            type="button"
            onClick={onSwitchToDesktop}
            className="min-h-[38px] min-w-[38px] rounded-lg border border-slate-200 bg-white text-slate-700 flex items-center justify-center cursor-pointer hover:bg-slate-50"
            title="بازگشت به نمای دسکتاپ"
            aria-label="نمای دسکتاپ"
          >
            <Monitor className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="w-full max-w-2xl mx-auto px-3 pt-3 flex-1 space-y-3">
        {toast && (
          <div
            className={`fixed top-16 left-3 right-3 max-w-xl mx-auto z-50 rounded-xl px-4 py-3 text-sm font-medium shadow-lg flex items-center gap-2 animate-sheet-in ${
              toast.kind === 'ok'
                ? 'bg-emerald-700 text-white'
                : toast.kind === 'warn'
                ? 'bg-amber-600 text-white'
                : 'bg-rose-700 text-white'
            }`}
          >
            {toast.kind === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span className="truncate">{toast.text}</span>
          </div>
        )}

        {sessions.length > 1 && (
          <select
            value={selectedSessionId || ''}
            onChange={(e) => onSelectSession(e.target.value)}
            className="w-full h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium text-slate-800 focus:border-teal-600 focus:outline-none"
          >
            {sessions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.countedItems}/{s.totalItems})
              </option>
            ))}
          </select>
        )}

        {!session ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center">
            <p className="text-sm font-semibold text-slate-800">هیچ پرونده انبارگردانی فعالی انتخاب نشده است.</p>
            <button
              type="button"
              onClick={onSwitchToDesktop}
              className="mt-4 px-4 py-2.5 rounded-xl bg-teal-700 text-white text-sm font-medium cursor-pointer"
            >
              مدیریت پرونده‌ها در سیستم
            </button>
          </div>
        ) : (
          <>
            {session.status === 'closed' && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900 font-medium">
                این پرونده بسته شده است و امکان ثبت شمارش جدید وجود ندارد.
              </div>
            )}

            {/* Quick Progress Summary */}
            <div className="grid grid-cols-3 gap-2">
              <div className="bg-white border border-slate-200 rounded-xl p-3 text-center">
                <div className="text-[11px] text-slate-500">شمارش‌شده</div>
                <div className="text-lg font-bold font-mono tabular-nums text-slate-900">
                  {formatNumber(session.countedItems)}/{formatNumber(session.totalItems)}
                </div>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-3 text-center">
                <div className="text-[11px] text-slate-500">مجموع تعداد</div>
                <div className="text-lg font-bold font-mono tabular-nums text-teal-800">
                  {formatNumber(session.totalCountedQty)}
                </div>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-3 text-center">
                <div className="text-[11px] text-slate-500">ناشناس</div>
                <div className="text-lg font-bold font-mono tabular-nums text-amber-700">
                  {formatNumber(session.unknownItemsCount)}
                </div>
              </div>
            </div>

            {tab === 'scanner' && (
              <div className="space-y-3">
                {/* High-Speed Camera Scanner Box */}
                <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
                  <div className="relative bg-slate-900 min-h-[240px] flex flex-col items-center justify-center overflow-hidden">
                    <video
                      ref={videoRef}
                      playsInline
                      muted
                      autoPlay
                      className={`w-full max-h-[300px] object-cover ${
                        engineUsed === 'native' ? 'block' : 'hidden'
                      }`}
                    />
                    <div
                      id={scannerRegionId}
                      className={`w-full ${engineUsed === 'native' ? 'hidden' : 'block'}`}
                    />

                    {/* Subtle Aim Guide overlay for native high-speed mode */}
                    {cameraActive && engineUsed === 'native' && (
                      <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                        <div
                          className={`w-[78%] h-[42%] rounded-xl border-2 transition-colors duration-150 ${
                            scanFlash
                              ? 'border-emerald-400 bg-emerald-400/20'
                              : 'border-white/75'
                          }`}
                        >
                          <div className="w-full h-0.5 bg-teal-300/90 mt-[22%] shadow-xs" />
                        </div>
                      </div>
                    )}

                    {/* Instant visual flash when fallback scanner fires */}
                    {cameraActive && engineUsed === 'fallback' && scanFlash && (
                      <div className="pointer-events-none absolute inset-0 bg-emerald-500/25" />
                    )}

                    {!cameraActive && (
                      <div className="absolute inset-0 flex flex-col items-center justify-center p-5 text-center text-white bg-slate-900">
                        <div className="w-14 h-14 rounded-2xl bg-white/10 flex items-center justify-center mb-3">
                          <Zap className="w-7 h-7 text-teal-300" />
                        </div>
                        <p className="text-sm font-semibold">اسکنر پرسرعت موبایل</p>
                        <p className="text-xs text-slate-300 mt-1 max-w-[270px] leading-relaxed">
                          شناسایی سریع EAN-13، EAN-8، UPC، Code128 و QR با اولویت شتاب‌دهنده سخت‌افزاری دوربین.
                        </p>
                        <button
                          type="button"
                          onClick={() => void startCamera()}
                          className="mt-4 min-h-[46px] px-6 rounded-xl bg-teal-600 text-white text-sm font-semibold hover:bg-teal-500 active:scale-[0.98] transition cursor-pointer inline-flex items-center gap-2"
                        >
                          <Camera className="w-4 h-4" />
                          <span>شروع اسکن پرسرعت</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {cameraActive && (
                    <div className="px-3 py-2.5 border-t border-slate-200 flex items-center justify-between gap-2 bg-white">
                      <button
                        type="button"
                        onClick={() => void stopCamera()}
                        className="min-h-[40px] px-3.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <CameraOff className="w-4 h-4" />
                        <span>توقف</span>
                      </button>

                      <span className="text-[11px] text-slate-500 truncate">
                        {engineUsed === 'native' ? 'موتور پرسرعت سخت‌افزاری' : 'موتور سریع سازگار'}
                      </span>

                      {torchSupported && (
                        <button
                          type="button"
                          onClick={() => void toggleTorch()}
                          className={`min-h-[40px] px-3 rounded-lg border text-xs font-medium inline-flex items-center gap-1 cursor-pointer ${
                            torchOn
                              ? 'border-amber-500 bg-amber-50 text-amber-800'
                              : 'border-slate-300 bg-white text-slate-700'
                          }`}
                        >
                          <Flashlight className="w-4 h-4" />
                          <span>{torchOn ? 'خاموش' : 'چراغ'}</span>
                        </button>
                      )}
                    </div>
                  )}

                  {cameraError && (
                    <div className="p-3 bg-amber-50 border-t border-amber-200 text-xs text-amber-900 leading-relaxed">
                      {cameraError}
                    </div>
                  )}
                </div>

                {/* Instant Last Turbo Scan Banner */}
                {lastTurboHit && (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-emerald-900 truncate">
                        ثبت شد (+{formatNumber(lastTurboHit.added)}): {lastTurboHit.name}
                      </div>
                      <div className="text-[11px] font-mono text-emerald-700 tabular-nums mt-0.5">
                        {lastTurboHit.barcode} · جمع شمارش:{' '}
                        {liveTurboItem ? formatNumber(liveTurboItem.countedQty) : '—'}
                      </div>
                    </div>
                    {liveTurboItem && (
                      <button
                        type="button"
                        onClick={() => setEditingItem(liveTurboItem)}
                        className="px-2.5 py-1.5 rounded-lg bg-white border border-emerald-200 text-xs font-medium text-emerald-900 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        ویرایش
                      </button>
                    )}
                  </div>
                )}

                {/* Turbo Continuous Mode Controls */}
                <div className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-2.5">
                  <label className="flex items-center justify-between gap-3 cursor-pointer">
                    <div>
                      <div className="text-sm font-semibold text-slate-900 inline-flex items-center gap-1.5">
                        <Zap className="w-4 h-4 text-teal-700" />
                        <span>حالت اسکن پیوسته (فوق‌سریع)</span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        کالاهای شناسایی‌شده بدون توقف و باز شدن پنجره فوراً شمارش می‌شوند.
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={turboMode}
                      onChange={(e) => setTurboMode(e.target.checked)}
                      className="w-5 h-5 accent-teal-700 shrink-0 cursor-pointer"
                    />
                  </label>

                  {turboMode && (
                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                      <span className="text-xs text-slate-600">مقدار افزایش هر اسکن:</span>
                      <div className="flex items-center gap-1.5">
                        {[1, 6, 12, 24].map((n) => (
                          <button
                            key={n}
                            type="button"
                            onClick={() => setTurboQty(n)}
                            className={`min-w-[44px] h-9 rounded-lg border text-xs font-mono font-semibold cursor-pointer ${
                              turboQty === n
                                ? 'border-teal-700 bg-teal-700 text-white'
                                : 'border-slate-200 bg-slate-50 text-slate-800'
                            }`}
                          >
                            +{n}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Manual Barcode Entry */}
                <form
                  onSubmit={handleManualSubmit}
                  className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5"
                >
                  <label className="text-xs font-semibold text-slate-700 block">
                    ورود دستی بارکد (یا اسکنر بلوتوث)
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      dir="ltr"
                      inputMode="numeric"
                      value={manualBarcode}
                      onChange={(e) => setManualBarcode(e.target.value)}
                      placeholder="مثال: 6260123450050"
                      className="flex-1 h-12 rounded-xl border border-slate-300 bg-white px-3 text-left font-mono text-base text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/15"
                    />
                    <button
                      type="submit"
                      className="h-12 px-5 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 active:scale-[0.98] transition cursor-pointer whitespace-nowrap shrink-0"
                    >
                      بررسی
                    </button>
                  </div>
                  {session.items.length > 0 && (
                    <div className="pt-1 flex flex-wrap gap-1.5 items-center text-[11px] text-slate-500">
                      <span>تست سریع:</span>
                      {session.items.slice(0, 2).map((i) => (
                        <button
                          key={i.id}
                          type="button"
                          onClick={() => void handleBarcodeDetected(i.barcode)}
                          className="font-mono px-2 py-1 rounded-md bg-slate-100 text-slate-700 hover:bg-slate-200 cursor-pointer"
                        >
                          {i.barcode}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => void handleBarcodeDetected('6268887771122')}
                        className="font-mono px-2 py-1 rounded-md bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100 cursor-pointer"
                      >
                        ناشناس
                      </button>
                    </div>
                  )}
                </form>

                {/* Recent 4 Scans Preview */}
                {recentCounted.length > 0 && (
                  <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
                    <div className="px-4 py-2.5 border-b border-slate-100 flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-700">آخرین شمارش‌های زنده</span>
                      <button
                        type="button"
                        onClick={() => setTab('recent')}
                        className="text-xs font-medium text-teal-700 cursor-pointer"
                      >
                        مشاهده همه
                      </button>
                    </div>
                    <div className="divide-y divide-slate-100">
                      {recentCounted.slice(0, 4).map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setEditingItem(item)}
                          className="w-full px-4 py-3 flex items-center justify-between gap-3 text-right hover:bg-slate-50 active:bg-slate-100 transition-colors cursor-pointer"
                        >
                          <div className="min-w-0">
                            <div className="text-sm font-medium text-slate-900 truncate">
                              {item.name}
                            </div>
                            <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-1.5">
                              <span className="font-mono tabular-nums">{item.barcode}</span>
                              <span>·</span>
                              <span>{formatTimeOnly(item.lastCountedAt)}</span>
                            </div>
                          </div>
                          <div className="text-left shrink-0">
                            <div className="text-base font-bold font-mono tabular-nums text-teal-800">
                              {formatNumber(item.countedQty)}
                            </div>
                            <div className="text-[10px] text-slate-500">سیستم {formatNumber(item.systemQty)}</div>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {tab === 'recent' && (
              <div className="space-y-3">
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={listQuery}
                    onChange={(e) => setListQuery(e.target.value)}
                    placeholder="جستجوی نام یا بارکد شمارش‌شده..."
                    className="w-full h-11 rounded-xl border border-slate-300 bg-white pr-9 pl-3 text-sm focus:border-teal-600 focus:outline-none"
                  />
                </div>

                <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden divide-y divide-slate-100">
                  {recentCounted.length === 0 ? (
                    <div className="py-12 px-4 text-center text-sm text-slate-500">
                      هنوز کالایی شمارش نشده است.
                    </div>
                  ) : (
                    recentCounted.map((item) => {
                      const diff = item.countedQty - item.systemQty;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setEditingItem(item)}
                          className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-right hover:bg-slate-50 active:bg-slate-100 cursor-pointer"
                        >
                          <div className="min-w-0">
                            <div className="text-sm font-medium text-slate-900 truncate">
                              {item.name}
                            </div>
                            <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-1.5">
                              <span className="font-mono tabular-nums">{item.barcode}</span>
                              <span>·</span>
                              <span>{item.lastOperator || '—'}</span>
                            </div>
                          </div>
                          <div className="flex items-center gap-3 shrink-0">
                            <div className="text-left">
                              <div className="text-base font-bold font-mono tabular-nums text-slate-900">
                                {formatNumber(item.countedQty)}
                              </div>
                              <div
                                className={`text-[11px] font-mono tabular-nums ${
                                  diff === 0
                                    ? 'text-emerald-700'
                                    : diff > 0
                                    ? 'text-teal-700'
                                    : 'text-rose-700'
                                }`}
                              >
                                {diff === 0 ? 'مطابق' : formatSigned(diff)}
                              </div>
                            </div>
                            <Pencil className="w-4 h-4 text-slate-400" />
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            {tab === 'unknown' && (
              <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden divide-y divide-slate-100">
                {session.unknownItems.length === 0 ? (
                  <div className="py-12 px-4 text-center text-sm text-slate-500">
                    هیچ بارکد شناسایی‌نشده‌ای ثبت نشده است.
                  </div>
                ) : (
                  session.unknownItems.map((u) => (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => {
                        setEditingUnknown(u);
                        setUnkQtyDraft(String(u.qty));
                        setUnkNameDraft(u.name);
                      }}
                      className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-right hover:bg-slate-50 active:bg-slate-100 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-semibold font-mono text-amber-800 tabular-nums">
                          {u.barcode}
                        </div>
                        <div className="text-xs text-slate-600 mt-0.5 truncate">
                          {u.name || 'بدون نام ثبت‌شده'} · {u.lastOperator}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-base font-bold font-mono tabular-nums text-slate-900">
                          {formatNumber(u.qty)}
                        </span>
                        <Pencil className="w-4 h-4 text-slate-400" />
                      </div>
                    </button>
                  ))
                )}
              </div>
            )}
          </>
        )}
      </main>

      {/* Fixed Bottom Tab Bar */}
      <nav className="fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 pb-safe">
        <div className="max-w-2xl mx-auto grid grid-cols-3 h-14">
          <button
            type="button"
            onClick={() => setTab('scanner')}
            className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium cursor-pointer ${
              tab === 'scanner' ? 'text-teal-800 font-semibold' : 'text-slate-500'
            }`}
          >
            <ScanLine className="w-5 h-5" />
            <span>اسکنر</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('recent')}
            className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium cursor-pointer ${
              tab === 'recent' ? 'text-teal-800 font-semibold' : 'text-slate-500'
            }`}
          >
            <ListChecks className="w-5 h-5" />
            <span>شمارش‌ها</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('unknown')}
            className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium cursor-pointer ${
              tab === 'unknown' ? 'text-amber-700 font-semibold' : 'text-slate-500'
            }`}
          >
            <AlertTriangle className="w-5 h-5" />
            <span>ناشناس ({formatNumber(session?.unknownItemsCount || 0)})</span>
          </button>
        </div>
      </nav>

      {/* Bottom Sheet for Scanned Item / Unknown Barcode */}
      {pendingSheet && session && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-xs flex items-end justify-center sm:items-center sm:p-4"
          onClick={() => setPendingSheet(null)}
        >
          <div
            className="w-full max-w-md bg-white rounded-t-3xl sm:rounded-2xl border border-slate-200 shadow-2xl p-5 space-y-4 animate-sheet-in pb-safe"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1 rounded-full bg-slate-300 mx-auto -mt-1 sm:hidden" />

            {pendingSheet.matchedItem ? (
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-medium text-teal-700">کالا شناسایی شد</div>
                  <h3 className="text-base font-bold text-slate-900 mt-0.5 leading-snug">
                    {pendingSheet.matchedItem.name}
                  </h3>
                  <div className="text-xs text-slate-500 mt-1 flex items-center gap-2 font-mono tabular-nums">
                    <span>{pendingSheet.matchedItem.barcode}</span>
                    <span>·</span>
                    <span>سیستم: {formatNumber(pendingSheet.matchedItem.systemQty)}</span>
                    <span>·</span>
                    <span>فعلی: {formatNumber(pendingSheet.matchedItem.countedQty)}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setPendingSheet(null)}
                  className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <div className="rounded-xl bg-amber-50 border border-amber-200 p-3.5 flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-1.5 text-amber-900 font-bold text-sm">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>بارکد در سیستم شناسایی نشد</span>
                  </div>
                  <div className="font-mono text-base font-bold text-amber-950 mt-1 tabular-nums">
                    {pendingSheet.barcode}
                  </div>
                  <p className="text-xs text-amber-800 mt-1">
                    {pendingSheet.existingUnknown
                      ? `قبلاً ${formatNumber(pendingSheet.existingUnknown.qty)} عدد ثبت شده است؛ مقدار جدید را اضافه یا جایگزین کنید.`
                      : 'می‌توانید این بارکد را همراه با تعداد و نام پیشنهادی ثبت کنید.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPendingSheet(null)}
                  className="p-1.5 rounded-lg text-amber-800 hover:bg-amber-100 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl">
              <button
                type="button"
                onClick={() => setPendingSheet({ ...pendingSheet, mode: 'add', qty: '1' })}
                className={`min-h-[40px] rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  pendingSheet.mode === 'add'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600'
                }`}
              >
                افزودن به شمارش قبلی
              </button>
              <button
                type="button"
                onClick={() =>
                  setPendingSheet({
                    ...pendingSheet,
                    mode: 'set',
                    qty: String(
                      pendingSheet.matchedItem
                        ? pendingSheet.matchedItem.isCounted
                          ? pendingSheet.matchedItem.countedQty
                          : 0
                        : pendingSheet.existingUnknown?.qty ?? 1
                    ),
                  })
                }
                className={`min-h-[40px] rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  pendingSheet.mode === 'set'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600'
                }`}
              >
                ثبت مقدار دقیق (ویرایش)
              </button>
            </div>

            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setPendingSheet({
                      ...pendingSheet,
                      qty: String(Math.max(0, parseLocalizedNumber(pendingSheet.qty, 0) - 1)),
                    })
                  }
                  className="w-12 h-12 rounded-xl border border-slate-300 bg-white flex items-center justify-center text-slate-800 active:bg-slate-100 cursor-pointer shrink-0"
                >
                  <Minus className="w-5 h-5" />
                </button>
                <input
                  type="text"
                  inputMode="decimal"
                  value={pendingSheet.qty}
                  onChange={(e) => setPendingSheet({ ...pendingSheet, qty: e.target.value })}
                  className="flex-1 h-12 rounded-xl border border-slate-300 text-center text-xl font-bold font-mono tabular-nums text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/15"
                />
                <button
                  type="button"
                  onClick={() =>
                    setPendingSheet({
                      ...pendingSheet,
                      qty: String(parseLocalizedNumber(pendingSheet.qty, 0) + 1),
                    })
                  }
                  className="w-12 h-12 rounded-xl border border-slate-300 bg-white flex items-center justify-center text-slate-800 active:bg-slate-100 cursor-pointer shrink-0"
                >
                  <Plus className="w-5 h-5" />
                </button>
              </div>

              {pendingSheet.mode === 'add' && (
                <div className="grid grid-cols-4 gap-2">
                  {[1, 6, 12, 24].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setPendingSheet({ ...pendingSheet, qty: String(n) })}
                      className="min-h-[40px] rounded-lg border border-slate-200 bg-slate-50 text-xs font-mono font-semibold text-slate-800 hover:bg-slate-100 cursor-pointer"
                    >
                      +{n}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {!pendingSheet.matchedItem && (
              <input
                type="text"
                value={pendingSheet.unknownName}
                onChange={(e) => setPendingSheet({ ...pendingSheet, unknownName: e.target.value })}
                placeholder="نام پیشنهادی کالا (اختیاری)"
                className="w-full h-11 rounded-xl border border-slate-300 px-3 text-sm focus:border-amber-500 focus:outline-none"
              />
            )}

            <input
              type="text"
              value={pendingSheet.note}
              onChange={(e) => setPendingSheet({ ...pendingSheet, note: e.target.value })}
              placeholder="یادداشت یا دلیل تغییر (اختیاری)"
              className="w-full h-11 rounded-xl border border-slate-300 px-3 text-sm focus:border-teal-600 focus:outline-none"
            />

            <button
              type="button"
              disabled={submitting || session.status === 'closed'}
              onClick={() => void handleConfirmPending()}
              className={`w-full min-h-[50px] rounded-xl text-white text-sm font-bold active:scale-[0.98] transition cursor-pointer disabled:opacity-50 ${
                pendingSheet.matchedItem
                  ? 'bg-teal-700 hover:bg-teal-800'
                  : 'bg-amber-600 hover:bg-amber-700'
              }`}
            >
              {submitting
                ? 'در حال ثبت...'
                : pendingSheet.matchedItem
                ? 'ثبت و همگام‌سازی زنده'
                : 'ثبت بارکد ناشناس با تعداد'}
            </button>
          </div>
        </div>
      )}

      {showOperatorEdit && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          onClick={() => setShowOperatorEdit(false)}
        >
          <div
            className="w-full max-w-xs bg-white rounded-2xl border border-slate-200 p-5 space-y-4 animate-sheet-in"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-bold text-slate-900">نام اپراتور موبایل</h3>
            <p className="text-xs text-slate-500">
              این نام در تاریخچه تغییرات کنار تمام اسکن‌ها و ویرایش‌های شما ثبت می‌شود.
            </p>
            <input
              type="text"
              value={operatorDraft}
              onChange={(e) => setOperatorDraft(e.target.value)}
              placeholder="مثلاً علی رضایی"
              className="w-full h-11 rounded-xl border border-slate-300 px-3 text-sm focus:border-teal-600 focus:outline-none"
            />
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowOperatorEdit(false)}
                className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 cursor-pointer"
              >
                انصراف
              </button>
              <button
                type="button"
                onClick={() => {
                  const next = operatorDraft.trim() || 'اپراتور موبایل';
                  onChangeOperatorName(next);
                  setShowOperatorEdit(false);
                }}
                className="px-4 py-2 rounded-lg bg-teal-700 text-white text-xs font-medium cursor-pointer"
              >
                ذخیره
              </button>
            </div>
          </div>
        </div>
      )}

      {editingUnknown && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-end sm:items-center justify-center sm:p-4"
          onClick={() => setEditingUnknown(null)}
        >
          <div
            className="w-full max-w-sm bg-white rounded-t-2xl sm:rounded-2xl border border-slate-200 p-5 space-y-3 animate-sheet-in pb-safe"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-sm font-bold text-slate-900">ویرایش بارکد ناشناس</h3>
            <div className="font-mono text-sm font-semibold text-amber-800">{editingUnknown.barcode}</div>
            <label className="block">
              <span className="text-xs text-slate-600 block mb-1">نام پیشنهادی</span>
              <input
                type="text"
                value={unkNameDraft}
                onChange={(e) => setUnkNameDraft(e.target.value)}
                className="w-full h-11 rounded-xl border border-slate-300 px-3 text-sm"
              />
            </label>
            <label className="block">
              <span className="text-xs text-slate-600 block mb-1">تعداد شمارش‌شده</span>
              <input
                type="text"
                inputMode="decimal"
                value={unkQtyDraft}
                onChange={(e) => setUnkQtyDraft(e.target.value)}
                className="w-full h-11 rounded-xl border border-slate-300 px-3 text-center font-mono text-lg font-bold"
              />
            </label>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setEditingUnknown(null)}
                className="px-4 py-2.5 rounded-xl border border-slate-300 text-xs font-medium cursor-pointer"
              >
                انصراف
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleSaveUnknownEdit()}
                className="px-5 py-2.5 rounded-xl bg-amber-600 text-white text-xs font-semibold cursor-pointer"
              >
                ذخیره ویرایش
              </button>
            </div>
          </div>
        </div>
      )}

      {editingItem && session && (
        <EditItemModal
          sessionId={session.id}
          item={session.items.find((i) => i.id === editingItem.id) || editingItem}
          logs={session.auditLogs}
          operatorName={operatorName}
          source="mobile"
          sessionClosed={session.status === 'closed'}
          onClose={() => setEditingItem(null)}
        />
      )}
    </div>
  );
};
