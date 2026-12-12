/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  addRecentlyViewed,
  getRecentlyViewed,
  removeRecentlyViewed,
  clearRecentlyViewed,
  loadRecentlyViewedIfAuthenticated,
  loadFavoritesIfAuthenticated,
  resetRecentlyViewedOnLogout,
  _resetRecentlyViewedSyncedForTesting,
  type GuestListingHistoryItem,
} from '../guestHistory';

// Mock storage
let mockAuthState: { isAuthenticated: boolean; token: string | null; email: string | null; guestId: number | null } | null = null;
vi.mock('@/storage/guestAuthStorage', () => ({
  getCachedGuestAuthState: () => mockAuthState,
}));

vi.mock('../api/client', () => ({
  buildApiUrl: (path: string) => `https://api.test${path}`,
  getApiHeaders: () => ({ 'X-Tenant-Slug': 'test' }),
}));

describe('GUEST-009: recently viewed listings cross-device sync', () => {
  beforeEach(() => {
    localStorage.clear();
    _resetRecentlyViewedSyncedForTesting();
    vi.clearAllMocks();
    mockAuthState = null;
  });

  it('merges server and local items, keeping latest timestamps and updating localStorage', async () => {
    mockAuthState = {
      isAuthenticated: true,
      token: 'jwt-123',
      email: 'guest@example.com',
      guestId: 42,
    };

    // Pre-populate local storage with listing 10 (older) and listing 30 (local only)
    const initialLocal: GuestListingHistoryItem[] = [
      {
        listingId: 10,
        path: '/listings/10',
        name: 'Cozy Beach Cottage',
        coverPhotoUrl: 'https://img.test/10.jpg',
        location: 'Goa',
        pricePerNight: 4500,
        viewedAtUtc: '2026-10-01T10:00:00.000Z',
      },
      {
        listingId: 30,
        path: '/listings/30',
        name: 'Mountain Chalet',
        location: 'Manali',
        viewedAtUtc: '2026-10-01T08:00:00.000Z',
      },
    ];
    localStorage.setItem('atlas_recent_listings_v1', JSON.stringify(initialLocal));

    // Mock fetch for GET /api/guest/recently-viewed and subsequent POST
    const fetchMock = vi.fn().mockImplementation((url: string, options?: RequestInit) => {
      if (url.includes('/api/guest/recently-viewed')) {
        if (!options || options.method === 'GET' || !options.method) {
          return Promise.resolve({
            ok: true,
            status: 200,
            json: () =>
              Promise.resolve({
                items: [
                  { listingId: 10, viewedAtUtc: '2026-10-01T12:00:00.000Z' }, // newer timestamp from other device
                  { listingId: 20, viewedAtUtc: '2026-10-01T11:00:00.000Z', propertySlug: 'goa', unitSlug: 'beach-side' }, // viewed on another device only
                ],
              }),
          });
        }
        if (options.method === 'POST') {
          return Promise.resolve({
            ok: true,
            status: 200,
            json: () => Promise.resolve({ items: [] }),
          });
        }
      }
      return Promise.resolve({ ok: false, status: 404 });
    });
    global.fetch = fetchMock;

    await loadRecentlyViewedIfAuthenticated();

    const merged = getRecentlyViewed();
    expect(merged.length).toBe(3);

    // Listing 10 should have updated ViewedAtUtc to 12:00 while preserving local metadata
    const item10 = merged.find((x) => x.listingId === 10);
    expect(item10).toBeDefined();
    expect(item10?.viewedAtUtc).toBe('2026-10-01T12:00:00.000Z');
    expect(item10?.name).toBe('Cozy Beach Cottage');
    expect(item10?.coverPhotoUrl).toBe('https://img.test/10.jpg');

    // Listing 20 should have been added from server
    const item20 = merged.find((x) => x.listingId === 20);
    expect(item20).toBeDefined();
    expect(item20?.viewedAtUtc).toBe('2026-10-01T11:00:00.000Z');
    expect(item20?.path).toBe('/homes/goa/beach-side');

    // Listing 30 should have been preserved from local
    const item30 = merged.find((x) => x.listingId === 30);
    expect(item30).toBeDefined();
    expect(item30?.viewedAtUtc).toBe('2026-10-01T08:00:00.000Z');

    // Check order: newest first (10 -> 20 -> 30)
    expect(merged[0].listingId).toBe(10);
    expect(merged[1].listingId).toBe(20);
    expect(merged[2].listingId).toBe(30);

    // localStorage should be updated
    const storedRaw = localStorage.getItem('atlas_recent_listings_v1');
    expect(storedRaw).toBeTruthy();
    const stored = JSON.parse(storedRaw!);
    expect(stored.length).toBe(3);

    // Ensure sync POST was called with merged items and guest Authorization header
    const postCall = fetchMock.mock.calls.find(
      (c: any[]) => c[0].includes('/api/guest/recently-viewed') && c[1]?.method === 'POST'
    );
    expect(postCall).toBeDefined();
    expect((postCall![1]?.headers as Record<string, string>)?.Authorization).toBe('Bearer jwt-123');
    const getCall = fetchMock.mock.calls.find(
      (c: any[]) => c[0].includes('/api/guest/recently-viewed') && (!c[1]?.method || c[1]?.method === 'GET')
    );
    expect((getCall![1]?.headers as Record<string, string>)?.Authorization).toBe('Bearer jwt-123');
  });

  it('does nothing when guest is unauthenticated', async () => {
    mockAuthState = {
      isAuthenticated: false,
      token: null,
      email: null,
      guestId: null,
    };

    const fetchMock = vi.fn();
    global.fetch = fetchMock;

    await loadRecentlyViewedIfAuthenticated();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('addRecentlyViewed triggers server sync when guest is authenticated', async () => {
    mockAuthState = {
      isAuthenticated: true,
      token: 'jwt-123',
      email: 'guest@example.com',
      guestId: 42,
    };

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: () => Promise.resolve({ items: [] }),
    });
    global.fetch = fetchMock;

    addRecentlyViewed({
      listingId: 55,
      path: '/listings/55',
      name: 'Sunset Villa',
    });

    const items = getRecentlyViewed();
    expect(items.length).toBe(1);
    expect(items[0].listingId).toBe(55);

    // Sync POST should be dispatched
    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.test/api/guest/recently-viewed',
      expect.objectContaining({
        method: 'POST',
      })
    );
  });

  it('server-only row yields /homes/ path or is omitted when unresolvable', async () => {
    mockAuthState = {
      isAuthenticated: true,
      token: 'jwt-123',
      email: 'guest@example.com',
      guestId: 42,
    };

    const fetchMock = vi.fn().mockImplementation((url: string, options?: RequestInit) => {
      if (url.includes('/api/guest/recently-viewed') && (!options || options.method === 'GET' || !options.method)) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () =>
            Promise.resolve({
              items: [
                // Server item with full /homes/ path
                { listingId: 101, viewedAtUtc: '2026-10-01T12:00:00.000Z', path: '/homes/goa/beach-villa' },
                // Server item with propertySlug and unitSlug
                { listingId: 102, viewedAtUtc: '2026-10-01T11:00:00.000Z', propertySlug: 'manali', unitSlug: 'mountain-chalet' },
                // Server item with unresolvable path (no /homes/ path or slugs) -> MUST BE OMITTED (not /listings/103)
                { listingId: 103, viewedAtUtc: '2026-10-01T10:00:00.000Z' },
              ],
            }),
        });
      }
      return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ items: [] }) });
    });
    global.fetch = fetchMock;

    await loadRecentlyViewedIfAuthenticated();

    const items = getRecentlyViewed();
    expect(items.find((x) => x.listingId === 101)?.path).toBe('/homes/goa/beach-villa');
    expect(items.find((x) => x.listingId === 102)?.path).toBe('/homes/manali/mountain-chalet');
    expect(items.find((x) => x.listingId === 103)).toBeUndefined();
  });

  it('clearRecentlyViewed and removeRecentlyViewed call server delete when authenticated', () => {
    mockAuthState = {
      isAuthenticated: true,
      token: 'jwt-123',
      email: 'guest@example.com',
      guestId: 42,
    };

    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200 });
    global.fetch = fetchMock;

    removeRecentlyViewed(42);
    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.test/api/guest/recently-viewed/42',
      expect.objectContaining({
        method: 'DELETE',
        headers: expect.objectContaining({ Authorization: 'Bearer jwt-123' }),
      })
    );

    clearRecentlyViewed();
    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.test/api/guest/recently-viewed',
      expect.objectContaining({
        method: 'DELETE',
        headers: expect.objectContaining({ Authorization: 'Bearer jwt-123' }),
      })
    );
  });

  it('DATA-001: resets recentlyViewedSynced on non-ok response and network failure so retry succeeds', async () => {
    mockAuthState = {
      isAuthenticated: true,
      token: 'jwt-retry',
      email: 'retry@example.com',
      guestId: 77,
    };

    let attempt = 0;
    const fetchMock = vi.fn().mockImplementation(() => {
      attempt += 1;
      if (attempt === 1) {
        return Promise.resolve({ ok: false, status: 401, statusText: 'Unauthorized' });
      }
      if (attempt === 2) {
        return Promise.reject(new Error('Network offline'));
      }
      return Promise.resolve({
        ok: true,
        status: 200,
        json: () =>
          Promise.resolve({
            items: [{ listingId: 501, viewedAtUtc: '2026-10-01T12:00:00.000Z', path: '/homes/goa/villa-501' }],
          }),
      });
    });
    global.fetch = fetchMock;

    await loadRecentlyViewedIfAuthenticated();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(getRecentlyViewed()).toEqual([]);

    await loadRecentlyViewedIfAuthenticated();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(getRecentlyViewed()).toEqual([]);

    await loadRecentlyViewedIfAuthenticated();
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(getRecentlyViewed().map((x) => x.listingId)).toEqual([501]);
  });

  it('DATA-001: clears previous guest recently viewed when switching directly without logout', async () => {
    mockAuthState = { isAuthenticated: true, token: 'jwt-a', email: 'a@example.com', guestId: 1 };
    const fetchMock = vi.fn().mockImplementation((_url: string, options?: RequestInit) => {
      if (!options?.method || options.method === 'GET') {
        const items =
          mockAuthState?.guestId === 1
            ? [{ listingId: 301, viewedAtUtc: '2026-10-01T10:00:00.000Z', path: '/homes/goa/a-301' }]
            : [{ listingId: 302, viewedAtUtc: '2026-10-01T10:00:00.000Z', path: '/homes/goa/b-302' }];
        return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ items }) });
      }
      return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ items: [] }) });
    });
    global.fetch = fetchMock;

    await loadRecentlyViewedIfAuthenticated();
    expect(getRecentlyViewed().map((x) => x.listingId)).toEqual([301]);

    // Switch directly to Guest B without calling resetRecentlyViewedOnLogout
    mockAuthState = { isAuthenticated: true, token: 'jwt-b', email: 'b@example.com', guestId: 2 };
    await loadRecentlyViewedIfAuthenticated();
    expect(getRecentlyViewed().map((x) => x.listingId)).toEqual([302]);
  });

  it('DATA-001: tolerates corrupted non-array localStorage in addRecentlyViewed and removeRecentlyViewed', () => {
    localStorage.setItem('atlas_recent_listings_v1', JSON.stringify({ corrupted: true }));
    expect(() =>
      addRecentlyViewed({ listingId: 88, path: '/homes/goa/ok-88', name: 'Safe Villa' })
    ).not.toThrow();
    expect(getRecentlyViewed().map((x) => x.listingId)).toEqual([88]);

    localStorage.setItem('atlas_recent_listings_v1', JSON.stringify('not-an-array'));
    expect(() => removeRecentlyViewed(88)).not.toThrow();
    expect(getRecentlyViewed()).toEqual([]);
  });

  it('after logout and second login, first account items are absent', async () => {
    mockAuthState = {
      isAuthenticated: true,
      token: 'jwt-user1',
      email: 'user1@example.com',
      guestId: 1,
    };

    const serverUser1Items = [
      { listingId: 201, viewedAtUtc: '2026-10-01T10:00:00.000Z', path: '/homes/goa/villa-1' },
    ];
    const serverUser2Items = [
      { listingId: 202, viewedAtUtc: '2026-10-01T10:00:00.000Z', path: '/homes/goa/villa-2' },
    ];

    const fetchMock = vi.fn().mockImplementation((url: string, options?: RequestInit) => {
      if (url.includes('/api/guest/recently-viewed')) {
        if (!options || options.method === 'GET' || !options.method) {
          const items = mockAuthState?.guestId === 1 ? serverUser1Items : serverUser2Items;
          return Promise.resolve({
            ok: true,
            status: 200,
            json: () => Promise.resolve({ items }),
          });
        }
      }
      return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({}) });
    });
    global.fetch = fetchMock;

    // User 1 logs in and loads items
    await loadRecentlyViewedIfAuthenticated();
    expect(getRecentlyViewed().map((x) => x.listingId)).toContain(201);

    // User 1 logs out
    mockAuthState = null;
    resetRecentlyViewedOnLogout();
    expect(getRecentlyViewed()).toEqual([]);

    // User 2 logs in
    mockAuthState = {
      isAuthenticated: true,
      token: 'jwt-user2',
      email: 'user2@example.com',
      guestId: 2,
    };
    await loadRecentlyViewedIfAuthenticated();
    const user2Viewed = getRecentlyViewed();
    expect(user2Viewed.map((x) => x.listingId)).toContain(202);
    expect(user2Viewed.map((x) => x.listingId)).not.toContain(201);
  });
});

describe('MKT-115: saved homes follow the signed-in guest', () => {
  beforeEach(() => {
    localStorage.clear();
    _resetRecentlyViewedSyncedForTesting();
    resetRecentlyViewedOnLogout();
    vi.restoreAllMocks();
    mockAuthState = { isAuthenticated: true, token: 'jwt-fav', email: 'g@example.com', guestId: 7 };
  });

  it('sends the guest token, merges, and pushes the merged list when longer than the server list', async () => {
    localStorage.setItem('atlas_favorites_v1', JSON.stringify([3]));
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      return { ok: true, statusText: 'OK', json: async () => ({ favoriteListingIds: [1, 2] }) } as Response;
    }));

    await loadFavoritesIfAuthenticated();

    expect(calls[0].url).toContain('/api/saved-listings/account');
    expect((calls[0].init?.headers as Record<string, string>).Authorization).toBe('Bearer jwt-fav');
    const push = calls.find((c) => c.init?.method === 'POST');
    expect(push).toBeDefined();
    expect((push!.init?.headers as Record<string, string>).Authorization).toBe('Bearer jwt-fav');
    expect(JSON.parse(String(push!.init?.body)).favoriteListingIds.sort()).toEqual([1, 2, 3]);
    vi.unstubAllGlobals();
  });

  it('DATA-001: filters invalid favorite IDs from server response and caps at 200', async () => {
    const many = Array.from({ length: 210 }, (_, i) => i + 1);
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      statusText: 'OK',
      json: async () => ({ favoriteListingIds: [null, -5, 0, 'bad', ...many] }),
    }) as unknown as Response));

    await loadFavoritesIfAuthenticated();

    const stored = JSON.parse(localStorage.getItem('atlas_favorites_v1') ?? '[]') as number[];
    expect(stored).toHaveLength(200);
    expect(stored.every((id) => typeof id === 'number' && Number.isFinite(id) && id > 0)).toBe(true);
    vi.unstubAllGlobals();
  });
});
