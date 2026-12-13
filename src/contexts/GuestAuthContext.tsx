import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import {
  hydrateGuestAuthState,
  getCachedGuestAuthState,
  persistGuestAuthState,
  clearGuestAuthState,
} from '@/storage/guestAuthStorage';
import {
  loadFavoritesIfAuthenticated,
  loadRecentlyViewedIfAuthenticated,
  resetFavoritesSyncOnLogout,
  resetRecentlyViewedOnLogout,
} from '@/utils/guestHistory'; // TASK-4515 / GUEST-009 / TASK-103034 / MKT-124

/**
 * TASK-4017: Guest authentication context
 * Manages OTP-based guest login and JWT storage
 * TASK-4198: JWT persisted via Preferences on native Android
 */

export interface GuestAuthState {
  isAuthenticated: boolean;
  token: string | null;
  email: string | null;
  guestId: number | null;
}

type GuestAuthContextValue = {
  auth: GuestAuthState;
  login: (token: string, email: string, guestId?: number) => void;
  logout: () => void;
  isLoading: boolean;
};

const defaultState: GuestAuthState = {
  isAuthenticated: false,
  token: null,
  email: null,
  guestId: null,
};

// eslint-disable-next-line react-refresh/only-export-components
export const GuestAuthContext = createContext<GuestAuthContextValue | undefined>(undefined);

export const GuestAuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [auth, setAuth] = useState<GuestAuthState>(() => getCachedGuestAuthState() ?? defaultState);
  const [isLoading, setIsLoading] = useState(Capacitor.isNativePlatform());

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) {
      if (getCachedGuestAuthState()?.isAuthenticated) {
        void loadFavoritesIfAuthenticated().catch((error) => {
          console.warn('Failed to sync favorites on hydration:', error);
        });
        void loadRecentlyViewedIfAuthenticated().catch((error) => {
          console.warn('Failed to sync recently viewed on hydration:', error);
        });
      }
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const stored = await hydrateGuestAuthState();
        if (!cancelled && stored) {
          setAuth(stored);
          if (stored.isAuthenticated) {
            void loadFavoritesIfAuthenticated().catch((error) => {
              console.warn('Failed to sync favorites on hydration:', error);
            });
            void loadRecentlyViewedIfAuthenticated().catch((error) => {
              console.warn('Failed to sync recently viewed on hydration:', error);
            });
          }
        }
      } catch (error) {
        console.error('Failed to load guest auth from storage:', error);
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const login = useCallback((token: string, email: string, guestId?: number) => {
    const prevAuth = getCachedGuestAuthState();
    const isDifferentGuest =
      Boolean(prevAuth?.isAuthenticated) &&
      ((prevAuth?.guestId != null && guestId != null && prevAuth.guestId !== guestId) ||
        (Boolean(prevAuth?.email?.trim()) &&
          Boolean(email.trim()) &&
          prevAuth!.email!.trim().toLowerCase() !== email.trim().toLowerCase()));
    if (isDifferentGuest) {
      resetRecentlyViewedOnLogout();
      resetFavoritesSyncOnLogout();
    }

    const newAuth: GuestAuthState = {
      isAuthenticated: true,
      token,
      email,
      guestId: guestId ?? null,
    };
    setAuth(newAuth);
    void persistGuestAuthState(newAuth).catch((error) => {
      console.error('Failed to save guest auth to storage:', error);
    });
    // TASK-4515: sync server favorites with local on authenticated login
    void loadFavoritesIfAuthenticated().catch((error) => {
      console.warn('Failed to sync favorites on login:', error);
    });
    // GUEST-009: sync server recently viewed with local on authenticated login
    void loadRecentlyViewedIfAuthenticated().catch((error) => {
      console.warn('Failed to sync recently viewed on login:', error);
    });
  }, []);

  const logout = useCallback(() => {
    setAuth(defaultState);
    resetRecentlyViewedOnLogout();
    resetFavoritesSyncOnLogout();
    void clearGuestAuthState().catch((error) => {
      console.error('Failed to clear guest auth from storage:', error);
    });
  }, []);

  const value = useMemo<GuestAuthContextValue>(
    () => ({
      auth,
      login,
      logout,
      isLoading,
    }),
    [auth, login, logout, isLoading],
  );

  return <GuestAuthContext.Provider value={value}>{children}</GuestAuthContext.Provider>;
};

// eslint-disable-next-line react-refresh/only-export-components -- hook co-located with provider
export const useGuestAuth = (): GuestAuthContextValue => {
  const context = useContext(GuestAuthContext);
  if (!context) {
    throw new Error('useGuestAuth must be used within GuestAuthProvider');
  }
  return context;
};
