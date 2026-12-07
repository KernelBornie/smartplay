import axios from 'axios';
import BASE_URL from '../config';
import {
  getStoredToken,
  clearStoredSession,
  handleOfflineRequest,
  hydrateFromOnlineResponse,
  flushSyncQueue
} from './offlineEngine';

const api = axios.create({
  baseURL: BASE_URL,
  timeout: 15000
});

api.interceptors.request.use((config) => {
  const token = getStoredToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;

  const url = config.url || '';
  const isOffline = typeof navigator !== 'undefined' && !navigator.onLine;
  const isLocalSongAction =
    ((url.includes('/admin/approve-song') || url.includes('/admin/reject-song')) &&
      String(config.data?.songId || '').startsWith('off_')) ||
    (url.startsWith('/admin/songs/off_') &&
      (config.method?.toLowerCase() === 'delete' || config.method?.toLowerCase() === 'put'));

  if ((isOffline || isLocalSongAction) && !config._isSyncFlush && !config._skipOfflineFallback) {
    config.adapter = () => handleOfflineRequest(config);
  }
  return config;
});

api.interceptors.response.use(
  (response) => {
    hydrateFromOnlineResponse(response?.config?.url, response?.config?.method, response?.data);
    return response;
  },
  async (error) => {
    const status = error?.response?.status;
    const reqUrl = error?.config?.url || '';
    const isAuthAttempt = reqUrl.includes('/auth/login') || reqUrl.includes('/auth/register');
    const token = getStoredToken();
    const skipOffline = Boolean(error?.config?._isSyncFlush || error?.config?._skipOfflineFallback);

    // Network unreachable, timeout, 5xx server/proxy error, or offline token on non-auth routes -> serve from local offline engine
    if (
      !skipOffline &&
      error?.config &&
      (!error?.response || status >= 500 || (status === 401 && !isAuthAttempt && token?.startsWith('offline.')))
    ) {
      if (status === 401 && token?.startsWith('offline.') && typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('smartplay:offline-session-detected'));
      }
      try {
        return await handleOfflineRequest(error.config);
      } catch (offlineErr) {
        return Promise.reject(offlineErr);
      }
    }

    if (status === 401 && !isAuthAttempt && token && !error?.config?._isSyncFlush) {
      if (!token.startsWith('offline.')) {
        clearStoredSession();
        window.dispatchEvent(new CustomEvent('smartplay:auth-expired'));
      }
    }
    return Promise.reject(error);
  }
);

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    flushSyncQueue(api).catch(() => {});
  });
}

export default api;