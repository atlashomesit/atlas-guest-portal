import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GuestAuthContext, type GuestAuthState } from '@/contexts/GuestAuthContext';
import { setDomainResolvedSlug } from '@/tenant/tenantResolver';
import { settle } from '@/test/settle';
import FavoritesPage from '../FavoritesPage';

vi.mock('@/components/SEO', () => ({ default: () => null }));
vi.mock('@/tenant/displayBrand', () => ({ getTenantBrandName: () => 'Test Stays' }));
vi.mock('@/api/listingClient', () => ({
  fetchPublicListings: vi.fn(async () => [
    { id: 11, name: 'Garden home', baseNightlyRate: 2400 },
    { id: 22, name: 'Hillside Villa', baseNightlyRate: 4800 },
  ]),
}));
vi.mock('@/api/client', () => ({
  buildApiUrl: (path: string) => `http://api.test${path}`,
  getApiHeaders: () => ({ 'X-Tenant-Slug': 'test-stays' }),
}));
vi.mock('@/hooks/useDailyPricingSummary', () => ({
  useDailyPricingSummary: () => ({ getListingPricing: () => null }),
}));
vi.mock('@/contexts/CurrencyContext', () => ({
  useCurrency: () => ({ format: (n: number) => `₹${n}`, formatINR: (n: number) => `₹${n}`, isConverted: false }),
}));

const signedIn = (token = 'guest-jwt-123', guestId = 42, email = 'guest@example.test'): GuestAuthState => ({
  isAuthenticated: true,
  token,
  email,
  guestId,
});

const signedOut: GuestAuthState = {
  isAuthenticated: false,
  token: null,
  email: null,
  guestId: null,
};

function renderPage(auth: GuestAuthState) {
  return render(
    <MemoryRouter initialEntries={['/favorites']}>
      <GuestAuthContext.Provider value={{ auth, isLoading: false, login: vi.fn(), logout: vi.fn() }}>
        <FavoritesPage />
      </GuestAuthContext.Provider>
    </MemoryRouter>,
  );
}

describe('MKT-124: FavoritesPage sync status probe (/api/saved-listings/account)', () => {
  beforeEach(() => {
    localStorage.clear();
    setDomainResolvedSlug('test-stays');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('calls GET /api/saved-listings/account with Authorization header when signed in (never GET /api/saved-listings) and shows Synced badge', async () => {
    const fetchMock = vi.fn<typeof fetch>(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/api/saved-listings/account') && (!init?.method || init.method === 'GET')) {
        return new Response(JSON.stringify({ favoriteListingIds: [22] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.endsWith('/api/saved-listings') && (!init?.method || init.method === 'GET')) {
        return new Response(null, { status: 405 });
      }
      return new Response(JSON.stringify([]), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);

    renderPage(signedIn('guest-jwt-123', 42));
    await settle();

    const accountCalls = fetchMock.mock.calls.filter(([input]) =>
      String(input).endsWith('/api/saved-listings/account'),
    );
    const bareSavedListingsGets = fetchMock.mock.calls.filter(([input, init]) => {
      const u = String(input);
      const method = (init?.method ?? 'GET').toUpperCase();
      return u.endsWith('/api/saved-listings') && method === 'GET';
    });

    expect(bareSavedListingsGets).toHaveLength(0);
    expect(accountCalls.length).toBeGreaterThanOrEqual(1);
    const headers = accountCalls[0][1]?.headers as Record<string, string>;
    expect(headers.Authorization).toBe('Bearer guest-jwt-123');
    expect(headers['X-Tenant-Slug']).toBe('test-stays');

    expect(screen.getByText(/Synced/i)).toBeInTheDocument();
    expect(screen.queryByText(/Local only/i)).not.toBeInTheDocument();
    // Server-returned favorite ID 22 is merged and rendered
    expect(screen.getByText('Hillside Villa')).toBeInTheDocument();
  });

  it('makes zero /api/saved-listings requests when anonymous and renders Local only badge', async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => new Response(JSON.stringify([]), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    renderPage(signedOut);
    await settle();

    const savedListingsCalls = fetchMock.mock.calls.filter(([input]) =>
      String(input).includes('/api/saved-listings'),
    );
    expect(savedListingsCalls).toHaveLength(0);
    expect(screen.getByText(/Local only/i)).toBeInTheDocument();
    expect(screen.queryByText(/Synced/i)).not.toBeInTheDocument();
  });

  it('updates badge from Local only to Synced when guest signs in, and falls back to Local only on account probe error', async () => {
    let okResponse = true;
    const fetchMock = vi.fn<typeof fetch>(async (input) => {
      if (String(input).endsWith('/api/saved-listings/account')) {
        return okResponse
          ? new Response(JSON.stringify({ favoriteListingIds: [11] }), {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            })
          : new Response(null, { status: 500 });
      }
      return new Response(JSON.stringify([]), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const view = renderPage(signedOut);
    await settle();
    expect(screen.getByText(/Local only/i)).toBeInTheDocument();

    // Sign in -> probes /api/saved-listings/account -> Synced
    view.rerender(
      <MemoryRouter initialEntries={['/favorites']}>
        <GuestAuthContext.Provider value={{ auth: signedIn('jwt-new', 77), isLoading: false, login: vi.fn(), logout: vi.fn() }}>
          <FavoritesPage />
        </GuestAuthContext.Provider>
      </MemoryRouter>,
    );
    await settle();
    expect(screen.getByText(/Synced/i)).toBeInTheDocument();

    // Different guest whose probe fails -> falls back to Local only
    okResponse = false;
    view.rerender(
      <MemoryRouter initialEntries={['/favorites']}>
        <GuestAuthContext.Provider value={{ auth: signedIn('jwt-fail', 88), isLoading: false, login: vi.fn(), logout: vi.fn() }}>
          <FavoritesPage />
        </GuestAuthContext.Provider>
      </MemoryRouter>,
    );
    await settle();
    expect(screen.getByText(/Local only/i)).toBeInTheDocument();
  });
});
