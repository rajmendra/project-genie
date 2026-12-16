import { createContext, useCallback, useContext, useState, useEffect } from 'react';
import api from '../api/axios';

const AuthContext = createContext();
export const useAuth = () => useContext(AuthContext);

export function AuthProvider({ children }) {
  const [partner, setPartner] = useState(() => {
    try { return JSON.parse(localStorage.getItem('partner')); } catch { return null; }
  });
  const [loading, setLoading] = useState(() => Boolean(localStorage.getItem('token')));
  const logout = useCallback(() => {
    localStorage.removeItem('token'); localStorage.removeItem('partner'); setPartner(null);
  }, []);
  const refresh = useCallback(async () => {
    if (!localStorage.getItem('token')) return;
    try {
      const { data } = await api.get('/auth/me');
      localStorage.setItem('partner', JSON.stringify(data)); setPartner(data);
    } catch (error) { if (error.response?.status === 401) logout(); }
    finally { setLoading(false); }
  }, [logout]);
  const login = async (vendorCode, password) => {
    const { data } = await api.post('/auth/login', { vendorCode, password });
    localStorage.setItem('token', data.token); localStorage.setItem('partner', JSON.stringify(data)); setPartner(data); setLoading(false);
    return data;
  };
  useEffect(() => {
    refresh();
    const interval = setInterval(refresh, 60000);
    window.addEventListener('focus', refresh);
    window.addEventListener('account-access-changed', refresh);
    return () => { clearInterval(interval); window.removeEventListener('focus', refresh); window.removeEventListener('account-access-changed', refresh); };
  }, [refresh]);
  return <AuthContext.Provider value={{ partner, login, logout, loading, refresh }}>{children}</AuthContext.Provider>;
}
