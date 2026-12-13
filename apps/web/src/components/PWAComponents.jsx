import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { getSyncQueue, getStoredToken, retrySyncQueue } from '../services/offlineEngine';
import api from '../services/api';

function InstallGuideModal({ onClose, isIOS, isAndroid, isInIframe, isInstallable, onNativeInstall }) {
  const currentUrl = typeof window !== 'undefined' ? window.location.href : '/';

  useEffect(() => {
    const autoCloseTimer = window.setTimeout(() => {
      onClose();
    }, 60000);
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(autoCloseTimer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [onClose]);

  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 2500,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'rgba(0,0,0,0.78)',
        padding: '16px'
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: '420px',
          background: '#161616',
          border: '1px solid #2b2b2b',
          borderRadius: '16px',
          padding: '24px',
          color: '#fff',
          boxShadow: '0 20px 48px rgba(0,0,0,0.6)'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '16px' }}>
          <img
            src="/pwa-192x192.png"
            alt="SmartPlay"
            style={{ width: '48px', height: '48px', borderRadius: '12px', objectFit: 'cover' }}
          />
          <div style={{ flex: 1 }}>
            <h3 style={{ margin: 0, fontSize: '18px' }}>Download SmartPlay App</h3>
            <div style={{ color: '#999', fontSize: '12px', marginTop: '2px' }}>
              Standalone app with 100% offline playback
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close install dialog"
            style={{
              background: 'none',
              border: 'none',
              color: '#888',
              fontSize: '18px',
              cursor: 'pointer'
            }}
          >
            ✕
          </button>
        </div>

        {isInstallable && (
          <button
            onClick={async () => {
              const res = await onNativeInstall();
              if (res?.outcome === 'accepted') onClose();
            }}
            style={{
              width: '100%',
              padding: '12px',
              background: '#1db954',
              color: '#000',
              border: 'none',
              borderRadius: '10px',
              fontWeight: 'bold',
              fontSize: '14px',
              cursor: 'pointer',
              marginBottom: '14px'
            }}
          >
            ⬇ Install SmartPlay Now
          </button>
        )}

        {isInIframe && (
          <div
            style={{
              background: '#1db9541a',
              border: '1px solid #1db95455',
              borderRadius: '10px',
              padding: '12px',
              marginBottom: '14px',
              fontSize: '13px',
              lineHeight: 1.5,
              color: '#e5e5e5'
            }}
          >
            <div style={{ marginBottom: '10px' }}>
              Open SmartPlay in its own browser tab so your browser can install it directly to your home screen or desktop:
            </div>
            <a
              href={currentUrl}
              target="_blank"
              rel="noopener noreferrer"
              style={{
                display: 'block',
                textAlign: 'center',
                padding: '10px 14px',
                background: '#1db954',
                color: '#000',
                borderRadius: '8px',
                fontWeight: 'bold',
                textDecoration: 'none'
              }}
            >
              ↗ Open App Tab to Install
            </a>
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '13px', color: '#ccc', lineHeight: 1.5 }}>
          {isIOS ? (
            <div style={{ background: '#1f1f1f', borderRadius: '10px', padding: '12px' }}>
              <strong style={{ color: '#fff', display: 'block', marginBottom: '4px' }}>iPhone / iPad (Safari)</strong>
              1. Tap the <strong>Share</strong> icon in Safari's toolbar.<br />
              2. Scroll down and tap <strong>Add to Home Screen</strong>.<br />
              3. Tap <strong>Add</strong> to install SmartPlay.
            </div>
          ) : isAndroid ? (
            <div style={{ background: '#1f1f1f', borderRadius: '10px', padding: '12px' }}>
              <strong style={{ color: '#fff', display: 'block', marginBottom: '4px' }}>Android (Chrome / Edge)</strong>
              1. Open the browser menu (<strong>⋮</strong>) in the top right.<br />
              2. Tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.<br />
              3. Confirm <strong>Install</strong> to download the app icon.
            </div>
          ) : (
            <div style={{ background: '#1f1f1f', borderRadius: '10px', padding: '12px' }}>
              <strong style={{ color: '#fff', display: 'block', marginBottom: '4px' }}>Desktop & Mobile Browsers</strong>
              • <strong>Chrome / Edge (Desktop):</strong> Click the <strong>Install</strong> icon in the address bar or Menu → <em>Save and share → Install SmartPlay</em>.<br />
              • <strong>Android Chrome:</strong> Menu (<strong>⋮</strong>) → <em>Install app</em>.<br />
              • <strong>iPhone / iPad Safari:</strong> Share button → <em>Add to Home Screen</em>.
            </div>
          )}
        </div>

        <button
          onClick={onClose}
          style={{
            width: '100%',
            marginTop: '16px',
            padding: '10px',
            background: '#252525',
            color: '#fff',
            border: '1px solid #333',
            borderRadius: '8px',
            fontWeight: 'bold',
            cursor: 'pointer'
          }}
        >
          Done
        </button>
      </div>
    </div>
  );
}

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, isAndroid, isInIframe, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) return null;

  const handleClick = async () => {
    if (isInstallable) {
      const result = await install();
      if (result?.triggered) return;
    }
    setShowGuide(true);
  };

  return (
    <>
      <button
        onClick={handleClick}
        style={{
          padding: '8px 14px',
          background: isInstallable ? '#1db954' : 'transparent',
          color: isInstallable ? '#000' : '#1db954',
          border: '1px solid #1db954',
          borderRadius: '20px',
          fontWeight: 'bold',
          fontSize: '13px',
          cursor: 'pointer',
          display: 'inline-flex',
          alignItems: 'center',
          gap: '6px'
        }}
      >
        ⬇ Download App
      </button>

      {showGuide && (
        <InstallGuideModal
          onClose={() => setShowGuide(false)}
          isIOS={isIOS}
          isAndroid={isAndroid}
          isInIframe={isInIframe}
          isInstallable={isInstallable}
          onNativeInstall={install}
        />
      )}
    </>
  );
}

export function PWAInstallBanner() {
  const { isInstallable, isInstalled, isIOS, isAndroid, isInIframe, install } = usePWAInstall();
  const [dismissed, setDismissed] = useState(() => {
    try {
      return sessionStorage.getItem('smartplay_install_banner_dismissed') === '1';
    } catch {
      return false;
    }
  });
  const [showGuide, setShowGuide] = useState(false);

  useEffect(() => {
    if (isInstalled || dismissed) return undefined;
    const autoHideTimer = window.setTimeout(() => {
      setDismissed(true);
      try {
        sessionStorage.setItem('smartplay_install_banner_dismissed', '1');
      } catch {}
    }, 60000);
    return () => window.clearTimeout(autoHideTimer);
  }, [isInstalled, dismissed]);

  if (isInstalled || dismissed) return null;

  const handleAction = async () => {
    if (isInstallable) {
      const result = await install();
      if (result?.triggered) return;
    }
    setShowGuide(true);
  };

  const handleDismiss = () => {
    setDismissed(true);
    try {
      sessionStorage.setItem('smartplay_install_banner_dismissed', '1');
    } catch {}
  };

  return (
    <>
      <div
        style={{
          background: 'linear-gradient(90deg, #1db95422, #151515)',
          border: '1px solid #1db95444',
          borderRadius: '14px',
          padding: '14px 18px',
          marginBottom: '20px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '14px',
          flexWrap: 'wrap'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <img
            src="/pwa-192x192.png"
            alt="SmartPlay"
            style={{ width: '40px', height: '40px', borderRadius: '10px' }}
          />
          <div>
            <div style={{ fontWeight: 'bold', fontSize: '14px', color: '#fff' }}>
              Get the SmartPlay App
            </div>
            <div style={{ fontSize: '12px', color: '#aaa' }}>
              Install SmartPlay on your phone or computer for offline listening and lock-screen controls.
            </div>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <button
            onClick={handleAction}
            style={{
              padding: '8px 16px',
              background: '#1db954',
              color: '#000',
              border: 'none',
              borderRadius: '20px',
              fontWeight: 'bold',
              fontSize: '13px',
              cursor: 'pointer'
            }}
          >
            ⬇ Install App
          </button>
          <button
            onClick={handleDismiss}
            aria-label="Dismiss install banner"
            style={{
              background: 'none',
              border: 'none',
              color: '#888',
              cursor: 'pointer',
              padding: '4px 8px',
              fontSize: '14px'
            }}
          >
            ✕
          </button>
        </div>
      </div>

      {showGuide && (
        <InstallGuideModal
          onClose={() => setShowGuide(false)}
          isIOS={isIOS}
          isAndroid={isAndroid}
          isInIframe={isInIframe}
          isInstallable={isInstallable}
          onNativeInstall={install}
        />
      )}
    </>
  );
}

function readQueueSnapshot() {
  const q = getSyncQueue();
  const tok = getStoredToken();
  const needsAuth =
    q.length > 0 &&
    (!tok || tok.startsWith('offline.')) &&
    !q.some((item) => item.type === 'REGISTER_USER');
  const failedItem = q.find((item) => item?.syncFailed || item?.lastError);
  return {
    count: q.length,
    needsAuth,
    hasFailed: Boolean(failedItem),
    lastError: failedItem?.lastError || ''
  };
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  const [queueState, setQueueState] = useState(() => readQueueSnapshot());
  const [retrying, setRetrying] = useState(false);
  const [syncNotice, setSyncNotice] = useState('');
  const [visible, setVisible] = useState(() => {
    const snap = readQueueSnapshot();
    const online = typeof navigator === 'undefined' || navigator.onLine;
    return !online || snap.count > 0;
  });

  const { count: pendingCount, needsAuth, hasFailed, lastError } = queueState;

  useEffect(() => {
    const onQueueUpdate = (e) => {
      const snap = readQueueSnapshot();
      const nextCount = e?.detail?.count ?? snap.count;
      const nextNeedsAuth = typeof e?.detail?.needsAuth === 'boolean' ? e.detail.needsAuth : snap.needsAuth;
      const nextLastError = e?.detail?.lastError || snap.lastError;
      const nextHasFailed = Boolean(snap.hasFailed || e?.detail?.errorCount > 0 || nextLastError);

      setQueueState({
        count: nextCount,
        needsAuth: nextNeedsAuth,
        hasFailed: nextHasFailed,
        lastError: nextLastError
      });

      if (e?.detail?.syncedCount > 0 && nextCount === 0) {
        setSyncNotice(`✓ Synced ${e.detail.syncedCount} offline ${e.detail.syncedCount === 1 ? 'change' : 'changes'}!`);
        setVisible(true);
      } else if (nextCount > 0) {
        setVisible(true);
      }
    };
    window.addEventListener('smartplay:sync-queue-updated', onQueueUpdate);
    return () => window.removeEventListener('smartplay:sync-queue-updated', onQueueUpdate);
  }, []);

  useEffect(() => {
    if (isOnline && pendingCount === 0 && !syncNotice) {
      setVisible(false);
      return undefined;
    }
    setVisible(true);
    if (hasFailed && pendingCount > 0) {
      return undefined;
    }
    const hideTimer = window.setTimeout(() => {
      setSyncNotice('');
      setVisible(false);
    }, syncNotice ? 4000 : 7000);
    return () => window.clearTimeout(hideTimer);
  }, [isOnline, pendingCount, needsAuth, hasFailed, syncNotice]);

  const handleRetrySync = async () => {
    if (retrying) return;
    setRetrying(true);
    setSyncNotice('');
    try {
      const res = await retrySyncQueue(api);
      const snap = readQueueSnapshot();
      setQueueState(snap);
      if (res?.syncedCount > 0 && snap.count === 0) {
        setSyncNotice(`✓ Synced ${res.syncedCount} queued ${res.syncedCount === 1 ? 'item' : 'items'}!`);
      } else if (res?.needsAuth) {
        setSyncNotice('Sign in online to sync queued items.');
      } else if (res?.errorCount > 0) {
        setSyncNotice(res.lastError || 'Sync failed — check connection and retry.');
      }
    } finally {
      setRetrying(false);
    }
  };

  if (!visible || (isOnline && pendingCount === 0 && !syncNotice)) return null;

  const bgColor =
    isOnline && pendingCount === 0 && syncNotice
      ? '#1db954'
      : hasFailed
        ? '#e74c3c'
        : isOnline && !needsAuth
          ? '#1db954'
          : '#f39c12';
  const textColor = hasFailed ? '#fff' : '#000';

  return (
    <>
      <style>{`
        @keyframes smartplayToastPop {
          0% { opacity: 0; transform: translateY(-10px) scale(0.96); }
          100% { opacity: 1; transform: translateY(0) scale(1); }
        }
      `}</style>
      <div
        role="status"
        aria-live="polite"
        style={{
          position: 'fixed',
          top: '76px',
          right: '20px',
          maxWidth: 'calc(100vw - 40px)',
          zIndex: 1200,
          background: bgColor,
          color: textColor,
          padding: '8px 14px',
          borderRadius: '14px',
          fontSize: '12px',
          fontWeight: 'bold',
          boxShadow: '0 8px 24px rgba(0,0,0,0.45)',
          display: 'flex',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '10px',
          animation: 'smartplayToastPop 0.24s ease-out'
        }}
      >
        {syncNotice && pendingCount === 0 ? (
          <span>{syncNotice}</span>
        ) : isOnline ? (
          needsAuth ? (
            <span>
              🔒 {pendingCount} offline {pendingCount === 1 ? 'change' : 'changes'} waiting —{' '}
              <Link
                to="/login"
                onClick={() => setVisible(false)}
                style={{ color: textColor, textDecoration: 'underline', fontWeight: 'bold' }}
              >
                Sign in online to sync
              </Link>
            </span>
          ) : hasFailed ? (
            <span>
              ⚠️ {pendingCount} queued {pendingCount === 1 ? 'upload' : 'uploads'} failed to sync
              {lastError ? `: ${lastError}` : ''}
            </span>
          ) : (
            <span>🔄 {pendingCount} offline {pendingCount === 1 ? 'change' : 'changes'} queued</span>
          )
        ) : (
          <span>
            📡 Offline Mode — 100% Local Playback & Sync Active
            {pendingCount > 0 ? ` (${pendingCount} queued)` : ''}
          </span>
        )}
        {pendingCount > 0 && (
          <button
            type="button"
            onClick={handleRetrySync}
            disabled={retrying}
            style={{
              background: hasFailed ? '#fff' : 'rgba(0,0,0,0.85)',
              color: hasFailed ? '#000' : '#fff',
              border: 'none',
              borderRadius: '12px',
              padding: '4px 10px',
              fontSize: '11px',
              fontWeight: 'bold',
              cursor: retrying ? 'not-allowed' : 'pointer',
              flexShrink: 0
            }}
          >
            {retrying ? 'Syncing...' : '↻ Retry Sync'}
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            setSyncNotice('');
            setVisible(false);
          }}
          aria-label="Dismiss notification"
          style={{
            background: hasFailed ? 'rgba(255,255,255,0.2)' : 'rgba(0,0,0,0.14)',
            border: 'none',
            color: textColor,
            borderRadius: '50%',
            width: '20px',
            height: '20px',
            lineHeight: '20px',
            textAlign: 'center',
            fontSize: '11px',
            fontWeight: 'bold',
            cursor: 'pointer',
            flexShrink: 0,
            padding: 0
          }}
        >
          ✕
        </button>
      </div>
    </>
  );
}
