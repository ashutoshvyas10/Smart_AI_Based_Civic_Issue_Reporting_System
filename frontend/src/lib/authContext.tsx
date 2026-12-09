"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { apiClient, tokenStorage } from "./api";
import { AuthUser } from "@/types/api";

interface RegisterInput {
  name: string;
  email: string;
  password: string;
  phone?: string;
  address?: string;
  ward?: string;
  city?: string;
  preferredLanguage?: "en" | "hi" | "hinglish";
}

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<AuthUser>;
  registerCitizen: (input: RegisterInput) => Promise<AuthUser>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshProfile = useCallback(async () => {
    const token = tokenStorage.getAccessToken();
    if (!token) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const res = await apiClient.get<{ data: AuthUser }>("/auth/me");
      setUser(res.data.data);
    } catch {
      tokenStorage.clear();
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshProfile();
  }, [refreshProfile]);

  const login = useCallback(async (email: string, password: string): Promise<AuthUser> => {
    const res = await apiClient.post<{
      data: { user: AuthUser; accessToken: string; refreshToken: string };
    }>("/auth/login", { email, password });
    const { user: loggedUser, accessToken, refreshToken } = res.data.data;
    tokenStorage.setTokens(accessToken, refreshToken);
    setUser(loggedUser);
    return loggedUser;
  }, []);

  const registerCitizen = useCallback(async (input: RegisterInput): Promise<AuthUser> => {
    const res = await apiClient.post<{
      data: { user: AuthUser; accessToken: string; refreshToken: string };
    }>("/auth/register", input);
    const { user: createdUser, accessToken, refreshToken } = res.data.data;
    tokenStorage.setTokens(accessToken, refreshToken);
    setUser(createdUser);
    return createdUser;
  }, []);

  const logout = useCallback(async () => {
    try {
      if (tokenStorage.getAccessToken()) {
        await apiClient.post("/auth/logout");
      }
    } catch {
      // Clear local session even if token already expired
    } finally {
      tokenStorage.clear();
      setUser(null);
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{ user, loading, login, registerCitizen, logout, refreshProfile }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside an AuthProvider");
  }
  return ctx;
}

export function getDashboardPathForRole(role: AuthUser["role"]): string {
  if (role === "admin") return "/admin";
  if (role === "department_officer") return "/department";
  return "/citizen";
}
