import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import api from '../services/api';
import {
  getStoredToken,
  getStoredUser,
  saveStoredSession,
  clearStoredSession,
  cacheCredentialsFromOnline,
  hydrateUserFromOnline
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
    const res = await api.post('/auth/login', { email, password });
    const t = res?.data?.data?.token;
    const u = res?.data?.data?.user;
    if (!t || !u) throw new Error('Invalid login response');
    saveStoredSession(t, u);
    cacheCredentialsFromOnline(email, password);
    hydrateUserFromOnline(u);
    setToken(t);
    setUser(u);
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
    return u;
  }, []);

  const updateSessionUser = useCallback((nextUser) => {
    if (!nextUser) return;
    const merged = {
      id: nextUser.id || nextUser._id || user?.id,
      username: nextUser.username ?? user?.username,
      email: nextUser.email ?? user?.email,
      role: nextUser.role ?? user?.role
    };
    saveStoredSession(null, merged);
    setUser(merged);
  }, [user]);

  const logout = useCallback(() => {
    clearStoredSession();
    setToken(null);
    setUser(null);
  }, []);

  if (loading) return null;

  return (
    <AuthContext.Provider value={{ user, token, login, register, logout, updateSessionUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);