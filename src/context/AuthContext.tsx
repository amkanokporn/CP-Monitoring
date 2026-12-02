import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import { auth, googleAuthProvider } from '../lib/firebase.ts';
import type { UserRole } from '../types/scada.ts';

// Temporary development mode toggle: set VITE_ENABLE_FIREBASE_AUTH=true to restore login screen
export const AUTH_ENABLED = import.meta.env.VITE_ENABLE_FIREBASE_AUTH === 'true';

export interface SessionUser {
  uid: string;
  email: string | null;
  displayName: string | null;
}

const DEV_SESSION_USER: SessionUser = {
  uid: 'dev-operator',
  email: 'dev-operator@egat.local',
  displayName: 'EGAT Development Engineer',
};

interface AuthContextValue {
  user: SessionUser | null;
  role: UserRole;
  authEnabled: boolean;
  loading: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;
  getToken: () => Promise<string | null>;
  authFetch: (input: string, init?: RequestInit) => Promise<Response>;
  refreshRole: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(AUTH_ENABLED ? null : DEV_SESSION_USER);
  const [role, setRole] = useState<UserRole>(AUTH_ENABLED ? 'viewer' : 'admin');
  const [loading, setLoading] = useState(AUTH_ENABLED);
  const [authError, setAuthError] = useState<string | null>(null);

  const getToken = useCallback(async () => {
    if (!AUTH_ENABLED) return 'dev-mode';
    if (!auth.currentUser) return null;
    return await auth.currentUser.getIdToken();
  }, []);

  const authFetch = useCallback(async (input: string, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    if (AUTH_ENABLED && auth.currentUser) {
      const token = await auth.currentUser.getIdToken();
      headers.set('Authorization', `Bearer ${token}`);
    }
    if (init?.body && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    return fetch(input, { ...init, headers });
  }, []);

  const refreshRole = useCallback(async () => {
    if (AUTH_ENABLED && !auth.currentUser) {
      setRole('viewer');
      return;
    }
    try {
      const res = await authFetch('/api/me');
      if (res.ok) {
        const data = (await res.json()) as { role?: UserRole };
        if (data.role) setRole(data.role);
      }
    } catch {
      // Keep current role on transient failure
    }
  }, [authFetch]);

  useEffect(() => {
    if (!AUTH_ENABLED) {
      setUser(DEV_SESSION_USER);
      refreshRole();
      setLoading(false);
      return;
    }

    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (firebaseUser) {
        setUser({
          uid: firebaseUser.uid,
          email: firebaseUser.email,
          displayName: firebaseUser.displayName,
        });
        await refreshRole();
      } else {
        setUser(null);
        setRole('viewer');
      }
      setLoading(false);
    });
    return () => unsubscribe();
  }, [refreshRole]);

  const signInWithGoogle = useCallback(async () => {
    if (!AUTH_ENABLED) return;
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleAuthProvider);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Sign-in failed.';
      setAuthError(msg);
    }
  }, []);

  const logout = useCallback(async () => {
    if (!AUTH_ENABLED) return;
    await signOut(auth);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        role,
        authEnabled: AUTH_ENABLED,
        loading,
        authError,
        signInWithGoogle,
        logout,
        getToken,
        authFetch,
        refreshRole,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
