import { useState } from 'react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        onClick={install}
        style={{
          padding: '8px 14px',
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
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          onClick={() => setShowIOSGuide(true)}
          style={{
            padding: '6px 12px',
            background: 'transparent',
            color: '#1db954',
            border: '1px solid #1db954',
            borderRadius: '20px',
            fontWeight: 'bold',
            fontSize: '12px',
            cursor: 'pointer'
          }}
        >
          Install on iOS
        </button>

        {showIOSGuide && (
          <div style={{
            position: 'fixed', inset: 0, zIndex: 2000,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            background: 'rgba(0,0,0,0.75)', padding: '16px'
          }}>
            <div style={{
              width: '100%', maxWidth: '360px', background: '#181818',
              border: '1px solid #333', borderRadius: '14px', padding: '24px', color: '#fff'
            }}>
              <h3 style={{ marginBottom: '12px' }}>Install SmartPlay on iOS</h3>
              <p style={{ color: '#ccc', fontSize: '14px', lineHeight: 1.5, marginBottom: '16px' }}>
                1. Tap the <strong>Share</strong> button in Safari.<br />
                2. Scroll down and tap <strong>Add to Home Screen</strong>.
              </p>
              <button
                onClick={() => setShowIOSGuide(false)}
                style={{
                  width: '100%', padding: '10px', background: '#1db954', color: '#000',
                  border: 'none', borderRadius: '8px', fontWeight: 'bold', cursor: 'pointer'
                }}
              >
                Close
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div style={{
      position: 'fixed',
      top: '16px',
      left: '50%',
      transform: 'translateX(-50%)',
      zIndex: 2000,
      background: '#f39c12',
      color: '#000',
      padding: '6px 14px',
      borderRadius: '20px',
      fontSize: '12px',
      fontWeight: 'bold',
      boxShadow: '0 4px 12px rgba(0,0,0,0.4)',
      display: 'flex',
      alignItems: 'center',
      gap: '8px'
    }}>
      <span>📡 Offline Mode — Playing cached songs</span>
    </div>
  );
}
