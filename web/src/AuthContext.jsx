import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import * as auth from './auth';

const Ctx = createContext(null);
export const useAuth = () => useContext(Ctx);

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    auth.getSession().then(setSession).finally(() => setLoading(false));
  }, []);

  const signIn = useCallback(async (u, p) => {
    const s = await auth.login(u, p);
    setSession(s);
    return s;
  }, []);

  const signOut = useCallback(async () => {
    await auth.logout();
    setSession(null);
  }, []);

  const value = useMemo(() => ({ session, loading, signIn, signOut }), [session, loading, signIn, signOut]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
