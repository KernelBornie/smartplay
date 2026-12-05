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

  const isOffline = typeof navigator !== 'undefined' && !navigator.onLine;
  const isOfflineToken = Boolean(token && token.startsWith('offline.'));
  const isLocalSongAction =
    ((config.url?.includes('/admin/approve-song') || config.url?.includes('/admin/reject-song')) &&
      String(config.data?.songId || '').startsWith('off_')) ||
    (config.url?.startsWith('/admin/songs/off_') &&
      (config.method?.toLowerCase() === 'delete' || config.method?.toLowerCase() === 'put'));

  if (isOffline || isOfflineToken || isLocalSongAction) {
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

    // Network unreachable, timeout, 5xx server/proxy error, or offline token -> serve seamlessly from local offline engine
    if (
      error?.config &&
      (!error?.response || status >= 500 || (status === 401 && token?.startsWith('offline.')))
    ) {
      try {
        return await handleOfflineRequest(error.config);
      } catch (offlineErr) {
        return Promise.reject(offlineErr);
      }
    }

    if (status === 401 && !isAuthAttempt && token) {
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
    const token = getStoredToken();
    if (token && !token.startsWith('offline.')) {
      flushSyncQueue(api).catch(() => {});
    }
  });
}

export default api;