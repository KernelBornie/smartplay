import axios from 'axios';
import BASE_URL from '../config';
import {
  getStoredToken,
  clearStoredSession,
  handleOfflineRequest,
  hydrateFromOnlineResponse,
  flushSyncQueue,
  getStoredTombstoneToken,
  saveTombstoneToken
} from './offlineEngine';

const api = axios.create({
  baseURL: BASE_URL,
  timeout: 25000,
  withCredentials: true
});

api.interceptors.request.use((config) => {
  const token = getStoredToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;

  const tombstoneToken = getStoredTombstoneToken();
  if (tombstoneToken) {
    config.headers['x-smartplay-tombstones'] = tombstoneToken;
  }

  const url = config.url || '';
  const isOffline = typeof navigator !== 'undefined' && !navigator.onLine;
  const bodySongId = String(config.data?.songId || '');
  const isLocalIdTarget =
    url.startsWith('/admin/songs/off_') ||
    url.startsWith('/admin/songs/local_') ||
    url.startsWith('/api/music/songs/off_') ||
    url.startsWith('/api/music/songs/local_');
  const isLocalSongAction =
    ((url.includes('/admin/approve-song') || url.includes('/admin/reject-song')) &&
      (bodySongId.startsWith('off_') || bodySongId.startsWith('local_'))) ||
    (isLocalIdTarget &&
      (config.method?.toLowerCase() === 'delete' || config.method?.toLowerCase() === 'put'));

  if ((isOffline || isLocalSongAction) && !config._isSyncFlush && !config._skipOfflineFallback) {
    config.adapter = () => handleOfflineRequest(config);
  }
  return config;
});

api.interceptors.response.use(
  (response) => {
    const resToken = response?.headers?.['x-smartplay-tombstones'] || response?.data?.deletedTombstoneToken;
    if (resToken) saveTombstoneToken(resToken);
    hydrateFromOnlineResponse(response?.config?.url, response?.config?.method, response?.data, response?.headers);
    return response;
  },
  async (error) => {
    const status = error?.response?.status;
    const reqUrl = error?.config?.url || '';
    const reqMethod = String(error?.config?.method || 'GET').toLowerCase();
    const isAuthAttempt = reqUrl.includes('/auth/login') || reqUrl.includes('/auth/register');
    const isDeleteMutation =
      reqMethod === 'delete' || reqUrl.includes('/admin/delete-songs');
    const token = getStoredToken();
    const skipOffline = Boolean(error?.config?._isSyncFlush || error?.config?._skipOfflineFallback);
    const shouldAllowOfflineFallback =
      !skipOffline &&
      error?.config &&
      (!error?.response ||
        (status >= 500 && !(isDeleteMutation && status === 500)) ||
        (status === 401 && !isAuthAttempt && token?.startsWith('offline.')));

    // Network unreachable, timeout, gateway error, or offline token on non-auth routes -> serve from local offline engine
    if (shouldAllowOfflineFallback) {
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