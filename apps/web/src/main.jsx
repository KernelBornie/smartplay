import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { registerSW } from 'virtual:pwa-register';
import App from './App';
import { AuthProvider } from './context/AuthContext';
import { PlayerProvider } from './context/PlayerContext';
import api from './services/api';
import { flushSyncQueue } from './services/offlineEngine';
import './index.css';

registerSW({ immediate: true });

if (typeof navigator !== 'undefined' && navigator.onLine) {
  flushSyncQueue(api).catch(() => {});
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