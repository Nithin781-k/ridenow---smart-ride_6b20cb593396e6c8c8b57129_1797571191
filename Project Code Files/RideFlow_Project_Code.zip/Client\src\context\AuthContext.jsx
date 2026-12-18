import { useCallback, useEffect, useMemo, useState } from 'react';
import { AuthContext } from './authContextInstance';
import * as authService from '../services/authService';

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [sessionEpoch, setSessionEpoch] = useState(0);

  const bumpSession = useCallback(() => {
    setSessionEpoch((n) => n + 1);
  }, []);

  const refreshUser = useCallback(async (signal) => {
    try {
      const response = await authService.getCurrentUser(signal);
      const nextUser = response?.data?.user || null;
      setUser(nextUser);
      return nextUser;
    } catch (error) {
      if (error.name === 'AbortError') return null;
      setUser(null);
      return null;
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();

    async function bootstrapSession() {
      try {
        await authService.getCsrfToken(controller.signal).catch(() => null);
        if (controller.signal.aborted) return;

        const response = await authService.getCurrentUser(controller.signal);
        if (!controller.signal.aborted) {
          setUser(response?.data?.user || null);
        }
      } catch (error) {
        if (error.name === 'AbortError') return;
        setUser(null);
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    bootstrapSession();
    return () => controller.abort();
  }, []);

  const login = useCallback(async (credentials) => {
    const response = await authService.loginUser(credentials);
    const loggedInUser = response?.data?.user || null;

    // Defense-in-depth: never grant UI session if Admin Login returned a non-admin account
    if (credentials?.loginType === 'admin' && loggedInUser?.role !== 'admin') {
      await authService.logoutUser().catch(() => null);
      setUser(null);
      throw new Error(
        'This login portal is restricted to existing Admin accounts. Please use User Login.'
      );
    }

    setUser(loggedInUser);
    setSessionEpoch((n) => n + 1);
    return loggedInUser;
  }, []);

  const register = useCallback(async (payload) => {
    const response = await authService.registerRider(payload);
    const registeredUser = response?.data?.user || null;
    setUser(registeredUser);
    setSessionEpoch((n) => n + 1);
    return registeredUser;
  }, []);

  const logout = useCallback(async () => {
    try {
      await authService.logoutUser();
    } finally {
      setUser(null);
      setSessionEpoch((n) => n + 1);
    }
  }, []);

  const value = useMemo(
    () => ({
      user,
      loading,
      sessionEpoch,
      isAuthenticated: Boolean(user),
      login,
      register,
      logout,
      refreshUser,
      bumpSession,
    }),
    [user, loading, sessionEpoch, login, register, logout, refreshUser, bumpSession]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
