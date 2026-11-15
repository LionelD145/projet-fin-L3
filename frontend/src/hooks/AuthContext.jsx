// État de connexion partagé par toute l'application.
// Au démarrage, on interroge /auth/me : si le cookie de session est valide, l'utilisateur est reconnu.
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api } from '../services/api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [sessionMessage, setSessionMessage] = useState('');

  useEffect(() => {
    let alive = true;
    api
      .me()
      .then((r) => alive && setUser(r.data.user))
      .catch(() => alive && setUser(null))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, []);

  // Session expirée ou invalidée pendant l'utilisation : retour propre à la connexion.
  useEffect(() => {
    const onExpired = (e) => {
      setUser(null);
      setSessionMessage(
        e.detail?.code === 'SESSION_EXPIREE'
          ? 'Votre session a expiré. Veuillez vous reconnecter.'
          : 'Votre session n’est plus valide. Veuillez vous reconnecter.'
      );
    };
    window.addEventListener('auth:expired', onExpired);
    return () => window.removeEventListener('auth:expired', onExpired);
  }, []);

  const login = useCallback(async (telephone, motDePasse) => {
    const r = await api.login(telephone, motDePasse);
    setSessionMessage('');
    setUser(r.data.user);
    return r.data.user;
  }, []);

  const register = useCallback(async (payload) => {
    const r = await api.register(payload);
    setSessionMessage('');
    setUser(r.data.user);
    return r.data.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.logout();
    } finally {
      setSessionMessage('');
      setUser(null);
    }
  }, []);

  const value = useMemo(
    () => ({ user, loading, sessionMessage, login, register, logout, setUser }),
    [user, loading, sessionMessage, login, register, logout]
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth doit être utilisé dans <AuthProvider>.');
  return ctx;
}
