import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  apiRequest,
  type AuthSessionResponse,
  type NeonUser,
} from '../lib/neonClient';

interface AuthContextValue {
  user: NeonUser | null;
  loading: boolean;
  isConfigured: boolean;
  host: string | null;
  signInWithPassword: (email: string, password: string) => Promise<void>;
  signUpWithPassword: (email: string, password: string, displayName: string) => Promise<void>;
  signOut: () => Promise<void>;
  refreshSession: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<NeonUser | null>(null);
  const [isConfigured, setIsConfigured] = useState(false);
  const [host, setHost] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshSession = useCallback(async () => {
    try {
      const data = await apiRequest<AuthSessionResponse>('/api/auth', { method: 'GET' });
      setIsConfigured(Boolean(data.configured));
      setHost(data.host ?? null);
      setUser(data.user ?? null);
    } catch {
      setIsConfigured(false);
      setHost(null);
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  const signInWithPassword = useCallback(async (email: string, password: string) => {
    const res = await apiRequest<{ user: NeonUser }>('/api/auth?action=login', {
      method: 'POST',
      body: JSON.stringify({ email: email.trim(), password }),
    });
    setUser(res.user);
  }, []);

  const signUpWithPassword = useCallback(
    async (email: string, password: string, displayName: string) => {
      const res = await apiRequest<{ user: NeonUser }>('/api/auth?action=signup', {
        method: 'POST',
        body: JSON.stringify({
          email: email.trim(),
          password,
          displayName: displayName.trim() || email.split('@')[0],
        }),
      });
      setUser(res.user);
    },
    [],
  );

  const signOut = useCallback(async () => {
    await apiRequest<{ ok: boolean }>('/api/auth?action=logout', { method: 'POST' });
    setUser(null);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      loading,
      isConfigured,
      host,
      signInWithPassword,
      signUpWithPassword,
      signOut,
      refreshSession,
    }),
    [user, loading, isConfigured, host, signInWithPassword, signUpWithPassword, signOut, refreshSession],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth debe utilizarse dentro de AuthProvider');
  }
  return ctx;
}
