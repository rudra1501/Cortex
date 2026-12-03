"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import { registerUnauthorizedHandler } from "@/lib/api";
import { getMeRequest, loginRequest, registerRequest } from "@/lib/auth-api";
import {
  clearStoredTokens,
  getStoredTokens,
  setStoredTokens,
} from "@/lib/auth-storage";
import type { User } from "@/lib/types";

type AuthContextValue = {
  user: User | null;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string) => Promise<void>;
  logout: () => void;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const logout = useCallback(() => {
    clearStoredTokens();
    setUser(null);
    router.replace("/login");
  }, [router]);

  useEffect(() => {
    return registerUnauthorizedHandler(() => {
      setUser(null);
      router.replace("/login");
    });
  }, [router]);

  useEffect(() => {
    let cancelled = false;

    async function hydrateSession() {
      const tokens = getStoredTokens();
      if (!tokens) {
        if (!cancelled) {
          setIsLoading(false);
        }
        return;
      }

      try {
        const me = await getMeRequest();
        if (!cancelled) {
          setUser({ id: me.userId, email: me.email });
        }
      } catch {
        clearStoredTokens();
        if (!cancelled) {
          setUser(null);
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }

    void hydrateSession();

    return () => {
      cancelled = true;
    };
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const res = await loginRequest(email, password);
    setStoredTokens({
      accessToken: res.accessToken,
      refreshToken: res.refreshToken,
    });
    setUser(res.user);
  }, []);

  const register = useCallback(async (email: string, password: string) => {
    const res = await registerRequest(email, password);
    setStoredTokens({
      accessToken: res.accessToken,
      refreshToken: res.refreshToken,
    });
    setUser(res.user);
  }, []);

  return (
    <AuthContext.Provider value={{ user, isLoading, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return ctx;
}
