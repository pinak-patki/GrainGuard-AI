"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { ApiError, fetchMyProfile, invalidateQueryCache } from "@/lib/api-client";
import type { UserProfile } from "@/types/auth";

export interface AuthState {
  profile: UserProfile | null;
  accessToken: string | null;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
}

// Module-level cache persists across Next.js client-side route transitions
let cachedProfile: UserProfile | null = null;
let cachedToken: string | null = null;
let cachedAtMs = 0;
const CACHE_TTL_MS = 120_000; // 2 minutes

function isJwtFresh(token: string | null, bufferSec = 30): boolean {
  if (!token) return false;
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return false;
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const json = JSON.parse(atob(base64)) as { exp?: number };
    if (typeof json.exp !== "number") return true;
    return Date.now() + bufferSec * 1000 < json.exp * 1000;
  } catch {
    return false;
  }
}

export function clearAuthProfileCache(): void {
  cachedProfile = null;
  cachedToken = null;
  cachedAtMs = 0;
  invalidateQueryCache();
}

const AuthProfileContext = createContext<AuthState | null>(null);

function useAuthProfileInternal(enabled = true): AuthState {
  const isFresh =
    enabled &&
    cachedProfile !== null &&
    isJwtFresh(cachedToken) &&
    Date.now() - cachedAtMs < CACHE_TTL_MS;

  const [profile, setProfile] = useState<UserProfile | null>(
    isFresh ? cachedProfile : null
  );
  const [accessToken, setAccessToken] = useState<string | null>(
    isFresh ? cachedToken : null
  );
  const [loading, setLoading] = useState(enabled ? !isFresh : false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (force = false) => {
    if (
      !force &&
      cachedProfile !== null &&
      isJwtFresh(cachedToken) &&
      Date.now() - cachedAtMs < CACHE_TTL_MS
    ) {
      setProfile(cachedProfile);
      setAccessToken(cachedToken);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const supabase = createClient();
      const {
        data: { session },
        error: sessionError,
      } = await supabase.auth.getSession();

      if (sessionError) {
        clearAuthProfileCache();
        setError(sessionError.message);
        setProfile(null);
        setAccessToken(null);
        return;
      }

      if (!session?.access_token) {
        clearAuthProfileCache();
        setProfile(null);
        setAccessToken(null);
        return;
      }

      let activeToken = session.access_token;
      if (!isJwtFresh(activeToken, 15)) {
        const { data: refreshed } = await supabase.auth.refreshSession();
        if (refreshed.session?.access_token) {
          activeToken = refreshed.session.access_token;
        }
      }

      const userProfile = await fetchMyProfile(activeToken);
      cachedToken = activeToken;
      cachedProfile = userProfile;
      cachedAtMs = Date.now();
      setAccessToken(activeToken);
      setProfile(userProfile);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        clearAuthProfileCache();
        try {
          const supabase = createClient();
          await supabase.auth.signOut({ scope: "local" });
        } catch {
          // Ignore local sign-out failure
        }
        setProfile(null);
        setAccessToken(null);
        if (typeof window !== "undefined" && !window.location.pathname.startsWith("/login")) {
          window.location.replace("/login");
        }
        return;
      }
      setError(err instanceof Error ? err.message : "Failed to load profile");
      setProfile(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;
    void load(false);

    const supabase = createClient();
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT") {
        clearAuthProfileCache();
        setProfile(null);
        setAccessToken(null);
        return;
      }
      if (
        (event === "TOKEN_REFRESHED" || event === "SIGNED_IN") &&
        session?.access_token &&
        session.access_token !== cachedToken
      ) {
        cachedToken = session.access_token;
        cachedAtMs = Date.now();
        setAccessToken(session.access_token);
      }
    });

    return () => {
      subscription.unsubscribe();
    };
  }, [enabled, load]);

  const refresh = useCallback(async () => {
    await load(true);
  }, [load]);

  return { profile, accessToken, loading, error, refresh };
}

export function AuthProfileProvider({ children }: { children: React.ReactNode }) {
  const auth = useAuthProfileInternal();
  return React.createElement(AuthProfileContext.Provider, { value: auth }, children);
}

export function useAuthProfile(): AuthState {
  const ctx = useContext(AuthProfileContext);
  const fallback = useAuthProfileInternal(ctx === null);
  return ctx ?? fallback;
}
