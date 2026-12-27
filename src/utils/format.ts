import type { AuditAction, InputSource } from '../types';

const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';

/** Converts Persian/Arabic numerals to standard ASCII digits for barcode & numeric parsing. */
export function normalizeDigits(value: string): string {
  return value
    .replace(/[۰-۹]/g, (d) => String(PERSIAN_DIGITS.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String(ARABIC_DIGITS.indexOf(d)));
}

export function normalizeBarcode(value: string): string {
  return normalizeDigits(String(value ?? '')).trim().replace(/\s+/g, '');
}

export function parseLocalizedNumber(value: string | number, fallback = 0): number {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : fallback;
  }
  const normalized = normalizeDigits(String(value ?? ''))
    .replace(/[,٬،\s]/g, '')
    .trim();
  if (!normalized) return fallback;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return '0';
  return new Intl.NumberFormat('en-US', {
    maximumFractionDigits: 3,
  }).format(value);
}

export function formatSigned(value: number): string {
  if (!Number.isFinite(value) || value === 0) return '0';
  const sign = value > 0 ? '+' : '';
  return `${sign}${formatNumber(value)}`;
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('fa-IR', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function formatTimeOnly(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('fa-IR', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(date);
}

export function getSourceLabel(source: InputSource | null | undefined): string {
  if (source === 'mobile') return 'موبایل';
  if (source === 'desktop') return 'سیستم';
  return '—';
}

export function getActionLabel(action: AuditAction): string {
  switch (action) {
    case 'session_created':
      return 'ایجاد پرونده';
    case 'session_updated':
      return 'ویرایش پرونده';
    case 'catalog_imported':
      return 'ایمپورت اکسل';
    case 'scan_add':
      return 'اسکن افزایشی';
    case 'scan_set':
      return 'ثبت مقدار';
    case 'count_edited':
      return 'ویرایش شمارش';
    case 'unknown_created':
      return 'ثبت بارکد ناشناس';
    case 'unknown_updated':
      return 'ویرایش ناشناس';
    case 'unknown_deleted':
      return 'حذف ناشناس';
    case 'unknown_promoted':
      return 'اتصال ناشناس به کالا';
    default:
      return action;
  }
}

export function createTxId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `tx-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Play a subtle crisp beep via Web Audio API without external audio files. */
export function playScanFeedback(kind: 'success' | 'unknown' | 'error'): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      if (kind === 'success') navigator.vibrate(45);
      else if (kind === 'unknown') navigator.vibrate([70, 50, 70]);
      else navigator.vibrate([120, 60, 120]);
    }
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    if (kind === 'success') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1040, ctx.currentTime);
      gain.gain.setValueAtTime(0.12, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.11);
      osc.start();
      osc.stop(ctx.currentTime + 0.12);
    } else if (kind === 'unknown') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(520, ctx.currentTime);
      osc.frequency.setValueAtTime(380, ctx.currentTime + 0.08);
      gain.gain.setValueAtTime(0.15, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.2);
      osc.start();
      osc.stop(ctx.currentTime + 0.21);
    } else {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(240, ctx.currentTime);
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.18);
      osc.start();
      osc.stop(ctx.currentTime + 0.19);
    }
    osc.onended = () => {
      void ctx.close().catch(() => {});
    };
  } catch {
    // Audio feedback is optional on restricted devices.
  }
}

export function getOrCreateDeviceId(role: InputSource): string {
  const key = `shomargar_device_id_${role}`;
  try {
    const existing = localStorage.getItem(key);
    if (existing) return existing;
    const next = `${role}-${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(key, next);
    return next;
  } catch {
    return `${role}-${Math.random().toString(36).slice(2, 10)}`;
  }
}

export function getStoredOperatorName(defaultName: string): string {
  try {
    return localStorage.getItem('shomargar_operator_name') || defaultName;
  } catch {
    return defaultName;
  }
}

export function setStoredOperatorName(name: string): void {
  try {
    localStorage.setItem('shomargar_operator_name', name.trim());
  } catch {
    // ignore storage errors
  }
}
