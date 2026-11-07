import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from './api.js';

const SessionContext = createContext(null);

/** Sends a logged-out visitor to the login screen without losing the page they're on. */
export function useAskToLogin() {
  const navigate = useNavigate();
  return useCallback(() => navigate(`${window.location.pathname}?login=1`), [navigate]);
}

export function SessionProvider({ children }) {
  const [me, setMe] = useState(undefined); // undefined = loading, null = logged out
  const [meta, setMeta] = useState(null);
  const [error, setError] = useState(null);

  const load = useCallback(() => {
    setError(null);
    Promise.all([api('/meta'), api('/auth/me')])
      .then(([m, { user }]) => {
        setMeta(m);
        setMe(user);
        document.title = m.appName;
      })
      .catch((e) => setError(e.message));
  }, []);

  useEffect(load, [load]);

  const logout = useCallback(async () => {
    await api('/auth/logout', { method: 'POST' });
    setMe(null);
  }, []);

  const patchMe = useCallback((changes) => setMe((m) => (m ? { ...m, ...changes } : m)), []);

  return (
    <SessionContext.Provider value={{ me, setMe, patchMe, meta, error, retry: load, logout }}>
      {children}
    </SessionContext.Provider>
  );
}

export const useSession = () => useContext(SessionContext);
