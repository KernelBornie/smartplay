import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { registerSW } from 'virtual:pwa-register';
import App from './App';
import { AuthProvider } from './context/AuthContext';
import { PlayerProvider } from './context/PlayerContext';
import api from './services/api';
import { flushSyncQueue, warmOfflineCache } from './services/offlineEngine';
import './index.css';

const updateSW = registerSW({
  immediate: true,
  onNeedRefresh() {
    updateSW(true);
  }
});

if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
  let reloading = false;
  const hadController = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloading) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    try {
      if (sessionStorage.getItem('smartplay_sw_reloaded') === '1') return;
      sessionStorage.setItem('smartplay_sw_reloaded', '1');
    } catch {}
    reloading = true;
    window.location.reload();
  });
}

if (typeof navigator !== 'undefined' && navigator.onLine) {
  flushSyncQueue(api).catch(() => {});
  setTimeout(() => {
    warmOfflineCache(api).catch(() => {});
  }, 1200);
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    flushSyncQueue(api).catch(() => {});
    warmOfflineCache(api).catch(() => {});
  });
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <BrowserRouter>
    <AuthProvider>
      <PlayerProvider>
        <App />
      </PlayerProvider>
    </AuthProvider>
  </BrowserRouter>
);