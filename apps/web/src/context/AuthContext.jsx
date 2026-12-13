import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import api from '../services/api';
import {
  getStoredToken,
  getStoredUser,
  saveStoredSession,
  clearStoredSession,
  cacheCredentialsFromOnline,
  verifyOfflineUserCredentials,
  hydrateUserFromOnline,
  flushSyncQueue,
  hydratePendingFromIDB,
  getSyncQueue
} from '../services/offlineEngine';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => getStoredUser());
  const [token, setToken] = useState(() => getStoredToken());
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const savedToken = getStoredToken();
    const savedUser = getStoredUser();
    if (savedToken && savedUser) {
      setToken(savedToken);
      setUser(savedUser);
    }
    setLoading(false);

    hydratePendingFromIDB()
      .then(() => {
        if (typeof navigator !== 'undefined' && navigator.onLine && getSyncQueue().length > 0) {
          return flushSyncQueue(api);
        }
        return 0;
      })
      .then(() => {
        const refreshedToken = getStoredToken();
        const refreshedUser = getStoredUser();
        if (refreshedToken && refreshedUser) {
          setToken(refreshedToken);
          setUser(refreshedUser);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const syncStateFromStorage = () => {
      const refreshedToken = getStoredToken();
      const refreshedUser = getStoredUser();
      if (refreshedToken && refreshedUser) {
        setToken(refreshedToken);
        setUser(refreshedUser);
      }
    };
    window.addEventListener('smartplay:sync-queue-updated', syncStateFromStorage);
    const timer = window.setInterval(() => {
      if (typeof navigator !== 'undefined' && navigator.onLine && getSyncQueue().length > 0) {
        flushSyncQueue(api).catch(() => {});
      }
    }, 15000);
    return () => {
      window.removeEventListener('smartplay:sync-queue-updated', syncStateFromStorage);
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    const handleExpired = () => {
      clearStoredSession();
      setToken(null);
      setUser(null);
    };
    window.addEventListener('smartplay:auth-expired', handleExpired);
    return () => window.removeEventListener('smartplay:auth-expired', handleExpired);
  }, []);

  const login = useCallback(async (email, password) => {
    let res;
    try {
      res = await api.post('/auth/login', { email, password });
    } catch (loginErr) {
      if (loginErr?.response?.status === 401 && typeof navigator !== 'undefined' && navigator.onLine) {
        const localUser = verifyOfflineUserCredentials(email, password);
        if (localUser) {
          res = await api.post('/auth/register', {
            username: localUser.username || email.split('@')[0],
            email: localUser.email || email,
            password,
            role: localUser.role || 'listener'
          });
        } else {
          throw loginErr;
        }
      } else {
        throw loginErr;
      }
    }
    const t = res?.data?.data?.token;
    const u = res?.data?.data?.user;
    if (!t || !u) throw new Error('Invalid login response');
    saveStoredSession(t, u);
    cacheCredentialsFromOnline(email, password);
    hydrateUserFromOnline(u);
    setToken(t);
    setUser(u);
    if (typeof navigator !== 'undefined' && navigator.onLine && !t.startsWith('offline.')) {
      await flushSyncQueue(api).catch(() => {});
    }
    return u;
  }, []);

  const register = useCallback(async (username, email, password, role = 'listener') => {
    const res = await api.post('/auth/register', { username, email, password, role });
    const t = res?.data?.data?.token;
    const u = res?.data?.data?.user;
    if (!t || !u) throw new Error('Invalid registration response');
    saveStoredSession(t, u);
    cacheCredentialsFromOnline(email, password);
    hydrateUserFromOnline(u);
    setToken(t);
    setUser(u);
    if (typeof navigator !== 'undefined' && navigator.onLine && !t.startsWith('offline.')) {
      await flushSyncQueue(api).catch(() => {});
    }
    return u;
  }, []);

  const updateSessionUser = useCallback((nextUser, nextToken = null) => {
    if (!nextUser) return;
    const merged = {
      id: nextUser.id || nextUser._id || user?.id,
      username: nextUser.username ?? user?.username,
      email: nextUser.email ?? user?.email,
      role: nextUser.role ?? user?.role,
      isOwner: nextUser.isOwner ?? user?.isOwner,
      profilePicture: nextUser.profilePicture ?? user?.profilePicture
    };
    saveStoredSession(nextToken, merged);
    if (nextToken) setToken(nextToken);
    setUser(merged);
  }, [user]);

  const logout = useCallback(() => {
    clearStoredSession();
    setToken(null);
    setUser(null);
  }, []);

  const isOfflineSession = Boolean(token && String(token).startsWith('offline.'));

  if (loading) return null;

  return (
    <AuthContext.Provider value={{ user, token, isOfflineSession, login, register, logout, updateSessionUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);