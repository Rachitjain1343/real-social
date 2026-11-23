import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, getTokens, setOnLoggedOut, setTokens } from './api.js';

const AuthCtx = createContext(null);
export const useAuth = () => useContext(AuthCtx);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(false);

  const refreshMe = useCallback(async () => {
    const me = await api('/me/');
    setUser(me);
    return me;
  }, []);

  useEffect(() => {
    setOnLoggedOut(() => setUser(null));
    if (!getTokens()) { setReady(true); return; }
    refreshMe().catch(() => setTokens(null)).finally(() => setReady(true));
  }, [refreshMe]);

  const login = async (loginName, password, keep) => {
    const d = await api('/auth/login/', { method: 'POST', body: { login: loginName, password }, auth: false });
    setTokens({ access: d.access, refresh: d.refresh }, keep);
    setUser(d.user);
    return d.user;
  };

  // credential = the ID token from Google's "Sign in with Google" button
  const googleLogin = async credential => {
    const d = await api('/auth/google/', { method: 'POST', body: { credential }, auth: false });
    setTokens({ access: d.access, refresh: d.refresh }, true);
    setUser(d.user);
    return d;
  };

  const register = async fields => {
    const d = await api('/auth/register/', { method: 'POST', body: fields, auth: false });
    setTokens({ access: d.access, refresh: d.refresh }, true);
    setUser(d.user);
    return d.user;
  };

  const logout = async () => {
    const t = getTokens();
    try { if (t?.refresh) await api('/auth/logout/', { method: 'POST', body: { refresh: t.refresh } }); } catch { /* ignore */ }
    setTokens(null);
    setUser(null);
  };

  return (
    <AuthCtx.Provider value={{ user, setUser, ready, login, googleLogin, register, logout, refreshMe }}>
      {children}
    </AuthCtx.Provider>
  );
}
