/**
 * @vitest-environment jsdom
 */
import React from 'react';
import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GuestAuthProvider, useGuestAuth } from '@/contexts/GuestAuthContext';
import { clearGuestAuthState, persistGuestAuthState } from '@/storage/guestAuthStorage';
import {
  getFavoriteIds,
  loadFavoritesIfAuthenticated,
  resetFavoritesSyncOnLogout,
} from '../guestHistory';

vi.mock('@/api/client', () => ({
  buildApiUrl: (path: string) => `https://api.test${path}`,
  getApiHeaders: () => ({ 'X-Tenant-Slug': 'test-stays' }),
}));

describe('MKT-124: favorites sync reset on logout & transient fetch failures', () => {
  beforeEach(async () => {
    localStorage.clear();
    await clearGuestAuthState();
    resetFavoritesSyncOnLogout();
    vi.restoreAllMocks();
  });

  afterEach(async () => {
    vi.unstubAllGlobals();
    await clearGuestAuthState();
    localStorage.clear();
  });

  it('re-fetches /api/saved-listings/account for Guest B after Guest A logs out via GuestAuthContext without leaking Guest A favorites', async () => {
    const calls: Array<{ url: string; method: string; auth?: string; body?: string }> = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = (init?.method ?? 'GET').toUpperCase();
        const headers = (init?.headers ?? {}) as Record<string, string>;
        calls.push({ url, method, auth: headers.Authorization, body: init?.body ? String(init.body) : undefined });

        if (url.includes('/api/saved-listings/account') && method === 'GET') {
          if (headers.Authorization === 'Bearer token-guest-a') {
            return {
              ok: true,
              status: 200,
              statusText: 'OK',
              json: async () => ({ favoriteListingIds: [101, 102] }),
            } as Response;
          }
          if (headers.Authorization === 'Bearer token-guest-b') {
            return {
              ok: true,
              status: 200,
              statusText: 'OK',
              json: async () => ({ favoriteListingIds: [201] }),
            } as Response;
          }
        }
        return {
          ok: true,
          status: 200,
          statusText: 'OK',
          json: async () => ({ items: [], favoriteListingIds: [] }),
        } as Response;
      }),
    );

    let ctx!: ReturnType<typeof useGuestAuth>;
    function Harness() {
      ctx = useGuestAuth();
      return null;
    }

    render(
      React.createElement(GuestAuthProvider, null, React.createElement(Harness)),
    );

    // 1. Guest A logs in -> loads [101, 102]
    await act(async () => {
      ctx.login('token-guest-a', 'a@example.test', 1);
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(getFavoriteIds().sort((a, b) => a - b)).toEqual([101, 102]);
    const guestAGets = calls.filter(
      (c) => c.url.includes('/api/saved-listings/account') && c.method === 'GET' && c.auth === 'Bearer token-guest-a',
    );
    expect(guestAGets).toHaveLength(1);

    // 2. Guest A logs out -> resets favorites sync and clears Guest A's local favorites
    await act(async () => {
      ctx.logout();
      await Promise.resolve();
    });
    expect(getFavoriteIds()).toEqual([]);

    // 3. Guest B logs in -> fetches /api/saved-listings/account again and gets ONLY [201] (no leak from Guest A)
    await act(async () => {
      ctx.login('token-guest-b', 'b@example.test', 2);
      await Promise.resolve();
      await Promise.resolve();
    });

    const guestBGets = calls.filter(
      (c) => c.url.includes('/api/saved-listings/account') && c.method === 'GET' && c.auth === 'Bearer token-guest-b',
    );
    expect(guestBGets).toHaveLength(1);
    expect(getFavoriteIds()).toEqual([201]);

    // Must NEVER push Guest A's IDs [101, 102] into Guest B's server wishlist
    const guestBPosts = calls.filter(
      (c) => c.url.includes('/api/saved-listings/account') && c.method === 'POST' && c.auth === 'Bearer token-guest-b',
    );
    expect(guestBPosts).toHaveLength(0);
  });

  it('resets favoritesSynced on non-ok response and network failure so a subsequent retry succeeds', async () => {
    await persistGuestAuthState({
      isAuthenticated: true,
      token: 'token-retry',
      email: 'retry@example.test',
      guestId: 55,
    });

    let attempt = 0;
    const fetchMock = vi.fn(async () => {
      attempt += 1;
      if (attempt === 1) {
        return { ok: false, status: 503, statusText: 'Service Unavailable' } as Response;
      }
      if (attempt === 2) {
        throw new Error('Network offline');
      }
      return {
        ok: true,
        status: 200,
        statusText: 'OK',
        json: async () => ({ favoriteListingIds: [305] }),
      } as Response;
    });
    vi.stubGlobal('fetch', fetchMock);

    // Attempt 1: 503 -> must reset favoritesSynced so attempt 2 runs
    await loadFavoritesIfAuthenticated();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(getFavoriteIds()).toEqual([]);

    // Attempt 2: network rejection -> must reset favoritesSynced so attempt 3 runs
    await loadFavoritesIfAuthenticated();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(getFavoriteIds()).toEqual([]);

    // Attempt 3: succeeds -> hydrates [305] and stays synced on a 4th call
    await loadFavoritesIfAuthenticated();
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(getFavoriteIds()).toEqual([305]);

    await loadFavoritesIfAuthenticated();
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});
