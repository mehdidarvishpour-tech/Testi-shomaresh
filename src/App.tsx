import { useEffect, useState } from 'react';
import { DesktopDashboard } from './components/DesktopDashboard';
import { MobileScannerView } from './components/MobileScannerView';
import { OfflineIndicator } from './components/OfflineIndicator';
import { useLiveSession } from './hooks/useLiveSession';
import { api } from './utils/api';
import { getStoredOperatorName, setStoredOperatorName } from './utils/format';

function getInitialRouteParams(): { mode: 'desktop' | 'mobile'; sessionId: string | null } {
  const params = new URLSearchParams(window.location.search);
  const modeParam = params.get('mode');
  const sessionParam = params.get('session');
  return {
    mode: modeParam === 'mobile' ? 'mobile' : 'desktop',
    sessionId: sessionParam || null,
  };
}

export default function App() {
  const initial = getInitialRouteParams();
  const [mode, setMode] = useState<'desktop' | 'mobile'>(initial.mode);
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(initial.sessionId);
  const [configuredAppUrl, setConfiguredAppUrl] = useState('');
  const [operatorName, setOperatorName] = useState(() =>
    getStoredOperatorName(initial.mode === 'mobile' ? 'اپراتور موبایل' : 'مدیر انبار')
  );

  const live = useLiveSession({
    sessionId: selectedSessionId,
    role: mode,
    operatorName,
  });

  // Load server-configured public APP_URL for accurate QR pairing links
  useEffect(() => {
    void api
      .getConfig()
      .then((cfg) => setConfiguredAppUrl(cfg.appUrl || ''))
      .catch(() => {});
  }, []);

  // Auto-select first session if none chosen yet
  useEffect(() => {
    if (!selectedSessionId && live.sessions.length > 0) {
      setSelectedSessionId(live.sessions[0].id);
    }
  }, [selectedSessionId, live.sessions]);

  // Keep URL query in sync cleanly without full reload
  useEffect(() => {
    const url = new URL(window.location.href);
    if (mode === 'mobile') {
      url.searchParams.set('mode', 'mobile');
    } else {
      url.searchParams.delete('mode');
    }
    if (selectedSessionId) {
      url.searchParams.set('session', selectedSessionId);
    }
    window.history.replaceState({}, '', url.toString());
  }, [mode, selectedSessionId]);

  const handleOperatorChange = (next: string) => {
    setOperatorName(next);
    setStoredOperatorName(next);
  };

  const handleOpenMobileMode = (sessionId: string) => {
    setSelectedSessionId(sessionId);
    setMode('mobile');
  };

  return (
    <>
      {mode === 'mobile' ? (
        <MobileScannerView
          sessions={live.sessions}
          session={live.session}
          selectedSessionId={selectedSessionId}
          onSelectSession={(id) => setSelectedSessionId(id)}
          wsConnected={live.wsConnected}
          operatorName={operatorName}
          onChangeOperatorName={handleOperatorChange}
          onSwitchToDesktop={() => setMode('desktop')}
          submitScan={live.submitScan}
        />
      ) : (
        <DesktopDashboard
          sessions={live.sessions}
          session={live.session}
          selectedSessionId={selectedSessionId}
          presence={live.presence}
          loading={live.loading}
          error={live.error}
          wsConnected={live.wsConnected}
          flashIds={live.recentFlashIds}
          configuredAppUrl={configuredAppUrl}
          operatorName={operatorName}
          onChangeOperatorName={handleOperatorChange}
          onSelectSession={(id) => setSelectedSessionId(id)}
          onRefreshSessions={live.refreshSessions}
          onRefreshActiveSession={live.refreshActiveSession}
          onOpenMobileMode={handleOpenMobileMode}
          submitScan={live.submitScan}
        />
      )}

      <OfflineIndicator
        queuedCount={live.offlineQueue.length}
        onRetrySync={() => void live.flushOfflineQueue()}
      />
    </>
  );
}
