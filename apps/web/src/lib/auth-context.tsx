"use client";

import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import type { UserRole } from "@ovro/shared";
import { apiRequest, getStoredToken, setStoredToken } from "./api";

export interface SessionUser {
  id: string;
  email: string;
  displayName: string;
  role: UserRole;
  pseudonymousId: string;
  stellarPublicKey: string | null;
  organizationName: string | null;
  organizationDomain: string | null;
  kybVerified: boolean;
}

interface AuthContextValue {
  user: SessionUser | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<SessionUser>;
  register: (payload: {
    email: string;
    password: string;
    displayName: string;
    role: "INDIVIDUAL" | "ORGANIZATION";
    organizationName?: string;
    organizationDomain?: string;
  }) => Promise<SessionUser>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  updateWalletAddress: (publicKey: string | null) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshUser = useCallback(async () => {
    try {
      const data = await apiRequest<{ user: SessionUser }>("/api/auth/me");
      setUser(data.user);
    } catch {
      setUser(null);
      if (getStoredToken()) {
        setStoredToken(null);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  const login = async (email: string, password: string) => {
    const data = await apiRequest<{ token: string; user: SessionUser }>(
      "/api/auth/login",
      {
        method: "POST",
        body: JSON.stringify({ email, password }),
      }
    );
    setStoredToken(data.token);
    setUser(data.user);
    return data.user;
  };

  const register = async (payload: {
    email: string;
    password: string;
    displayName: string;
    role: "INDIVIDUAL" | "ORGANIZATION";
    organizationName?: string;
    organizationDomain?: string;
  }) => {
    const data = await apiRequest<{ token: string; user: SessionUser }>(
      "/api/auth/register",
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    );
    setStoredToken(data.token);
    setUser(data.user);
    return data.user;
  };

  const logout = async () => {
    try {
      await apiRequest("/api/auth/logout", { method: "POST" });
    } catch {
      // Ignore network errors on logout
    }
    setStoredToken(null);
    setUser(null);
  };

  const updateWalletAddress = async (publicKey: string | null) => {
    await apiRequest("/api/auth/wallet", {
      method: "PUT",
      body: JSON.stringify({ stellarPublicKey: publicKey || "" }),
    });
    setUser((prev) => (prev ? { ...prev, stellarPublicKey: publicKey } : prev));
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        login,
        register,
        logout,
        refreshUser,
        updateWalletAddress,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
