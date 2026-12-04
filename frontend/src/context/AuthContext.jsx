import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { setAuthToken, setOnTokenRefreshed, setOnUnauthorized } from '../services/api';
import { authApi } from '../services/endpoints';

const AuthContext = createContext(undefined);

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(null);
  const [loading, setLoading] = useState(true);

  const syncSessionToken = useCallback((nextToken, nextUser) => {
    setAuthToken(nextToken);
    setToken(nextToken);
    if (nextUser) {
      setUser(nextUser);
    }
  }, []);

  const refreshUser = useCallback(async () => {
    try {
      const { data } = await authApi.me();
      setUser(data.user);
    } catch {
      setUser(null);
      setToken(null);
      setAuthToken(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setOnUnauthorized(() => {
      setAuthToken(null);
      setToken(null);
      setUser(null);
    });
    setOnTokenRefreshed(({ token: refreshedToken, user: refreshedUser }) => {
      setToken(refreshedToken);
      if (refreshedUser) {
        setUser(refreshedUser);
      }
    });
    return () => {
      setOnUnauthorized(null);
      setOnTokenRefreshed(null);
    };
  }, []);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  useEffect(() => {
    function handlePageShow(event) {
      if (event.persisted) {
        void refreshUser();
      }
    }
    window.addEventListener('pageshow', handlePageShow);
    return () => window.removeEventListener('pageshow', handlePageShow);
  }, [refreshUser]);

  const login = useCallback(async (email, password) => {
    setAuthToken(null);
    setToken(null);
    setUser(null);
    const { data } = await authApi.login({ email, password });
    if ('requiresTwoFactor' in data && data.requiresTwoFactor) {
      return { twoFactorChallenge: data };
    }
    setAuthToken(data.token);
    setToken(data.token);
    setUser(data.user);
    return { user: data.user };
  }, []);

  const verifyAdminTwoFactor = useCallback(async (challengeToken, code) => {
    const { data } = await authApi.verifyAdmin2fa({ challengeToken, code });
    setAuthToken(data.token);
    setToken(data.token);
    setUser(data.user);
    return data.user;
  }, []);

  const register = useCallback(async (payload) => {
    const { data } = await authApi.register(payload);
    return data;
  }, []);

  const verifyEmailOtp = useCallback(async (email, otp) => {
    setAuthToken(null);
    setToken(null);
    setUser(null);
    const { data } = await authApi.verifyEmail({ email, otp });
    setAuthToken(data.token);
    setToken(data.token);
    setUser(data.user);
    return data.user;
  }, []);

  const setupAdmin = useCallback(async (payload) => {
    setAuthToken(null);
    setToken(null);
    setUser(null);
    const { data } = await authApi.setupAdmin(payload);
    setAuthToken(data.token);
    setToken(data.token);
    setUser(data.user);
    return data.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await authApi.logout();
    } finally {
      setAuthToken(null);
      setToken(null);
      setUser(null);
    }
  }, []);

  const logoutAllDevices = useCallback(async () => {
    try {
      await authApi.logoutAllDevices();
    } finally {
      setAuthToken(null);
      setToken(null);
      setUser(null);
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        loading,
        login,
        verifyAdminTwoFactor,
        register,
        verifyEmailOtp,
        setupAdmin,
        logout,
        logoutAllDevices,
        syncSessionToken,
        refreshUser,
        setUserState: setUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
