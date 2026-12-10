import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { apiFetch } from '../api/client';
import { AuthContext } from './context';
import type {
  AuthContextValue,
  AuthStatus,
  AuthUser,
  LoginInput,
  SignupInput,
  UpdateMeInput,
} from './types';

function LoadingScreen() {
  return (
    <div
      className="flex min-h-screen items-center justify-center bg-slate-950 text-slate-100"
      role="status"
      aria-live="polite"
    >
      <div className="flex items-center gap-3">
        <span
          className="h-5 w-5 animate-spin rounded-full border-2 border-slate-600 border-t-cyan-400"
          aria-hidden="true"
        />
        <span>Loading SeaMaps…</span>
      </div>
    </div>
  );
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [status, setStatus] = useState<AuthStatus>('loading');

  useEffect(() => {
    let active = true;

    apiFetch<{ user: AuthUser }>('/api/me', { redirectOnUnauthorized: false })
      .then((data) => {
        if (!active) {
          return;
        }
        setUser(data.user);
        setStatus('authenticated');
      })
      .catch(() => {
        if (!active) {
          return;
        }
        setUser(null);
        setStatus('anonymous');
      });

    return () => {
      active = false;
    };
  }, []);

  const login = useCallback(async (input: LoginInput): Promise<AuthUser> => {
    const data = await apiFetch<{ user: AuthUser }>('/api/auth/login', {
      method: 'POST',
      body: input,
    });
    setUser(data.user);
    setStatus('authenticated');
    return data.user;
  }, []);

  const signup = useCallback(async (input: SignupInput): Promise<AuthUser> => {
    const data = await apiFetch<{ user: AuthUser }>('/api/auth/signup', {
      method: 'POST',
      body: input,
    });
    setUser(data.user);
    setStatus('authenticated');
    return data.user;
  }, []);

  const logout = useCallback(async (): Promise<void> => {
    try {
      await apiFetch<void>('/api/auth/logout', { method: 'POST' });
    } finally {
      setUser(null);
      setStatus('anonymous');
    }
  }, []);

  const updateMe = useCallback(async (input: UpdateMeInput): Promise<AuthUser> => {
    const data = await apiFetch<{ user: AuthUser }>('/api/me', {
      method: 'PATCH',
      body: input,
    });
    setUser(data.user);
    return data.user;
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({ user, status, login, signup, logout, updateMe }),
    [user, status, login, signup, logout, updateMe],
  );

  if (status === 'loading') {
    return <LoadingScreen />;
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
