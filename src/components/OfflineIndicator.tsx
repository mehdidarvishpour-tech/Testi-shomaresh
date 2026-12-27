import React from 'react';
import { WifiOff, RefreshCw } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { formatNumber } from '../utils/format';

interface OfflineIndicatorProps {
  queuedCount?: number;
  onRetrySync?: () => void;
}

export const OfflineIndicator: React.FC<OfflineIndicatorProps> = ({
  queuedCount = 0,
  onRetrySync,
}) => {
  const isOnline = useOnlineStatus();

  if (isOnline && queuedCount === 0) return null;

  return (
    <div className="fixed bottom-20 lg:bottom-4 left-4 right-4 lg:right-auto z-50 flex items-center justify-between gap-3 rounded-xl bg-amber-600 px-4 py-2.5 text-xs font-medium text-white shadow-lg">
      <div className="flex items-center gap-2 min-w-0">
        {!isOnline ? (
          <WifiOff className="w-4 h-4 shrink-0" />
        ) : (
          <RefreshCw className="w-4 h-4 shrink-0 animate-spin" />
        )}
        <span className="truncate">
          {!isOnline
            ? queuedCount > 0
              ? `حالت آفلاین — ${formatNumber(queuedCount)} اسکن در صف همگام‌سازی`
              : 'اتصال اینترنت قطع است — اسکن‌ها به‌صورت موقت ذخیره می‌شوند'
            : `در حال ارسال ${formatNumber(queuedCount)} اسکن ذخیره‌شده...`}
        </span>
      </div>
      {isOnline && queuedCount > 0 && onRetrySync && (
        <button
          type="button"
          onClick={onRetrySync}
          className="px-2.5 py-1 rounded-lg bg-white/20 hover:bg-white/30 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          تلاش مجدد
        </button>
      )}
    </div>
  );
};
