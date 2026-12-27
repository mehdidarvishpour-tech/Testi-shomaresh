import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  Copy,
  ExternalLink,
  Printer,
  Smartphone,
  Monitor,
  Wifi,
  Share,
  MoreVertical,
  Download,
} from 'lucide-react';
import type { InventorySession, PresenceClient } from '../types';
import { formatTimeOnly, getSourceLabel } from '../utils/format';
import { PWAInstallButton } from './PWAInstallButton';

interface QRPairingPanelProps {
  session: InventorySession;
  presence: PresenceClient[];
  configuredAppUrl: string;
  onOpenMobileMode: (sessionId: string) => void;
}

export const QRPairingPanel: React.FC<QRPairingPanelProps> = ({
  session,
  presence,
  configuredAppUrl,
  onOpenMobileMode,
}) => {
  const originUrl = typeof window !== 'undefined' ? window.location.origin : '';
  const defaultBase =
    configuredAppUrl && !originUrl.includes('localhost')
      ? configuredAppUrl
      : originUrl || configuredAppUrl;

  const [baseUrl, setBaseUrl] = useState(defaultBase);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);

  const safeBase = baseUrl.trim().replace(/\/+$/, '');
  const pairUrl = `${safeBase}/?mode=mobile&session=${encodeURIComponent(session.id)}`;

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(pairUrl, {
      width: 320,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#0F172A',
        light: '#FFFFFF',
      },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [pairUrl]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(pairUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleDownloadQr = () => {
    if (!qrDataUrl) return;
    const link = document.createElement('a');
    link.href = qrDataUrl;
    link.download = `qr-${session.id}.png`;
    link.click();
  };

  const mobileCount = presence.filter((p) => p.role === 'mobile').length;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* QR Card */}
        <div
          id="qr-print-area"
          className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 flex flex-col items-center text-center justify-between gap-5"
        >
          <div>
            <h3 className="text-lg font-bold text-slate-900">اتصال مستقیم موبایل با کد QR</h3>
            <p className="text-xs text-slate-500 mt-1">
              دوربین گوشی را مقابل کد زیر بگیرید تا بدون نیاز به ورود IP، مستقیماً به پرونده «{session.name}» متصل شود.
            </p>
          </div>

          <div className="w-60 h-60 rounded-2xl border border-slate-200 bg-white p-3 flex items-center justify-center">
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt={`کد QR اتصال به پرونده ${session.name}`}
                className="w-full h-full object-contain"
              />
            ) : (
              <div className="text-xs text-slate-400">در حال ساخت کد QR...</div>
            )}
          </div>

          <div className="w-full space-y-2.5 print:hidden">
            <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
              <span
                dir="ltr"
                className="flex-1 text-left font-mono text-[11px] text-slate-700 truncate select-all"
              >
                {pairUrl}
              </span>
              <button
                type="button"
                onClick={() => void handleCopy()}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium text-teal-800 hover:bg-teal-100/70 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'کپی شد' : 'کپی لینک'}</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => onOpenMobileMode(session.id)}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-teal-700 text-white text-xs font-medium hover:bg-teal-800 transition-colors cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>باز کردن نمای موبایل</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadQr}
                disabled={!qrDataUrl}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-medium hover:bg-slate-50 transition-colors cursor-pointer disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" />
                <span>دانلود QR</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-medium hover:bg-slate-50 transition-colors cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>چاپ کارت QR</span>
              </button>
              <PWAInstallButton compact />
            </div>
          </div>

          <div className="hidden print:block text-sm text-slate-700 pt-2">
            <div className="font-bold">{session.name}</div>
            <div className="text-xs text-slate-500 mt-1">{session.warehouse}</div>
            <div dir="ltr" className="font-mono text-xs text-slate-600 mt-2">
              {pairUrl}
            </div>
          </div>
        </div>

        {/* Right column: PWA URL options + Installation instructions + Live devices */}
        <div className="lg:col-span-7 flex flex-col gap-5">
          {/* Base URL selector */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-sm font-semibold text-slate-900">تنظیم آدرس اتصال (بدون ورود دستی در گوشی)</h4>
            </div>
            <p className="text-xs text-slate-500 leading-relaxed">
              لینک اتصال به‌صورت خودکار بر اساس آدرس فعلی نرم‌افزار ساخته می‌شود. برای استفاده دوربین موبایل، حتماً از آدرس <span className="font-mono">HTTPS</span> استفاده کنید.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              {originUrl && (
                <button
                  type="button"
                  onClick={() => setBaseUrl(originUrl)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                    baseUrl === originUrl
                      ? 'border-teal-700 bg-teal-50 text-teal-900'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  آدرس فعلی مرورگر
                </button>
              )}
              {configuredAppUrl && configuredAppUrl !== originUrl && (
                <button
                  type="button"
                  onClick={() => setBaseUrl(configuredAppUrl)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                    baseUrl === configuredAppUrl
                      ? 'border-teal-700 bg-teal-50 text-teal-900'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  آدرس عمومی سرور
                </button>
              )}
            </div>
            <input
              dir="ltr"
              type="url"
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              placeholder="https://example.com"
              className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-left font-mono text-xs text-slate-800 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/15"
            />
          </div>

          {/* Step-by-step PWA install guides */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 flex-1">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <MoreVertical className="w-4 h-4 text-teal-700 shrink-0" />
                <span>آموزش نصب در اندروید (Chrome)</span>
              </div>
              <ol className="text-xs text-slate-600 leading-6 space-y-1.5 list-decimal list-inside">
                <li>کد QR را با دوربین یا لنز گوگل اسکن کنید و لینک را در <strong>Chrome</strong> باز کنید.</li>
                <li>دکمه <strong>نصب اپلیکیشن</strong> در بالای صفحه یا منوی سه‌نقطه مرورگر را بزنید.</li>
                <li>گزینه <strong>Add to Home screen / Install app</strong> را انتخاب کنید.</li>
                <li>اپ «شمارش‌گر» به‌صورت تمام‌صفحه روی گوشی نصب می‌شود و با دوربین اسکن می‌کند.</li>
              </ol>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <Share className="w-4 h-4 text-teal-700 shrink-0" />
                <span>آموزش نصب در آیفون (Safari)</span>
              </div>
              <ol className="text-xs text-slate-600 leading-6 space-y-1.5 list-decimal list-inside">
                <li>کد QR را با دوربین آیفون اسکن کرده و لینک را در مرورگر <strong>Safari</strong> باز کنید.</li>
                <li>در نوار پایین صفحه روی دکمه <strong>Share (اشتراک‌گذاری)</strong> بزنید.</li>
                <li>به پایین اسکرول کرده و <strong>Add to Home Screen</strong> را لمس کنید.</li>
                <li>در گوشه بالا روی <strong>Add</strong> بزنید تا اپ روی صفحه اصلی اضافه شود.</li>
              </ol>
            </div>
          </div>
        </div>
      </div>

      {/* Live Connected Devices */}
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex items-center justify-between gap-2 mb-4">
          <div className="flex items-center gap-2">
            <Wifi className="w-4 h-4 text-teal-700" />
            <h4 className="text-sm font-semibold text-slate-900">دستگاه‌های متصل به این پرونده</h4>
          </div>
          <span className="text-xs text-slate-500 tabular-nums">
            {presence.length} دستگاه آنلاین · {mobileCount} موبایل
          </span>
        </div>

        {presence.length === 0 ? (
          <p className="text-xs text-slate-500 py-3">هنوز دستگاهی متصل نشده است.</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {presence.map((client) => (
              <div
                key={`${client.deviceId}-${client.connectedAt}`}
                className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 py-2.5"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  {client.role === 'mobile' ? (
                    <Smartphone className="w-4 h-4 text-teal-700 shrink-0" />
                  ) : (
                    <Monitor className="w-4 h-4 text-slate-600 shrink-0" />
                  )}
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 truncate">{client.name}</div>
                    <div className="text-[11px] text-slate-500">
                      {getSourceLabel(client.role)} · اتصال {formatTimeOnly(client.connectedAt)}
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
