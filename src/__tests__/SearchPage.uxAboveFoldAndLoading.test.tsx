/**
 * Track-A UI/UX Guardian (2026-12-28):
 * 1. /search loading H1 shows calm "Checking availability…" (never "0 homes — checking availability")
 *    and subtitle never exposes internal "when our live check succeeds" copy.
 * 2. /search places RecentlyViewedStrip BELOW the search results grid, filters out booked/unavailable
 *    units when availability is confirmed, and never displays misleading "Still available?" copy.
 * 3. Homepage SearchAvailabilityWidget aligns "Clear" inline inside .hf-cta-card beside "Browse all homes"
 *    when custom dates are selected (and hides it on untouched default dates).
 */

import React from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CurrencyProvider } from '../contexts/CurrencyContext';
import { BookingProvider } from '../contexts/BookingContext';
import SearchPage from '../pages/SearchPage';
import { SearchAvailabilityWidget } from '../components/availability/SearchAvailabilityWidget';
import { settle } from '../test/settle';

const mockFetchPublicListings = vi.fn();
vi.mock('../api/listingClient', () => ({
  fetchPublicListings: (...args: unknown[]) => mockFetchPublicListings(...args),
}));

vi.mock('../runtime-config', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../runtime-config')>();
  return {
    ...actual,
    getApiBaseUrl: () => 'https://api.example.com',
    getGlobalDiscountPercent: () => 0,
  };
});

vi.mock('../utils/analytics', () => ({
  trackEvent: vi.fn(),
  trackPageView: vi.fn(),
}));

const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

const RECENT_STORAGE_KEY = 'atlas_recent_listings_v1';

describe('SearchPage UX Guardian — above-the-fold order, stale booked units, and calm loading copy', () => {
  beforeEach(() => {
    window.localStorage.clear();
    mockFetch.mockReset();
    mockFetchPublicListings.mockReset();
    window.localStorage.setItem(
      RECENT_STORAGE_KEY,
      JSON.stringify([
        {
          listingId: 101,
          path: '/homes/atlas-homes/101',
          name: 'Booked Studio 101',
          viewedAtUtc: '2026-12-28T08:00:00Z',
        },
        {
          listingId: 102,
          path: '/homes/atlas-homes/102',
          name: 'Available Studio 102',
          viewedAtUtc: '2026-12-28T07:55:00Z',
        },
      ]),
    );
  });

  afterEach(() => {
    cleanup();
    window.localStorage.clear();
    vi.clearAllMocks();
  });

  it('shows calm "Checking availability…" (never "0 homes") while loading and avoids internal live-check copy', async () => {
    let resolveListings!: (rows: unknown[]) => void;
    let resolveAvail!: (resp: unknown) => void;
    mockFetchPublicListings.mockReturnValue(new Promise((r) => { resolveListings = r; }));
    mockFetch.mockImplementation((url: string) => {
      if (String(url).includes('availability-batch')) {
        return new Promise((r) => { resolveAvail = r; });
      }
      return new Promise(() => {});
    });

    render(
      <CurrencyProvider>
        <MemoryRouter initialEntries={['/search?checkIn=2027-01-15&checkOut=2027-01-17&guests=2']}>
          <SearchPage />
        </MemoryRouter>
      </CurrencyProvider>,
    );

    const h1 = screen.getByTestId('search-results-h1');
    expect(h1).toHaveTextContent('Checking availability…');
    expect(h1).not.toHaveTextContent(/\b0\s+homes?\b/i);
    expect(screen.queryByText(/when our live check succeeds/i)).not.toBeInTheDocument();
    expect(screen.getByText(/Live availability and all-inclusive prices for your dates/i)).toBeInTheDocument();
    // Stale booked recently viewed units must not flash while availability is still loading.
    expect(screen.queryByTestId('recently-viewed-strip')).not.toBeInTheDocument();

    await act(async () => {
      resolveListings([
        { id: 101, name: 'Booked Studio 101', maxGuests: 2, baseNightlyRate: 3000 },
        { id: 102, name: 'Available Studio 102', maxGuests: 2, baseNightlyRate: 3200 },
      ]);
      resolveAvail({
        ok: true,
        json: async () => ({ availableListingIds: [102] }),
      });
    });
    await settle();

    expect(h1).toHaveTextContent('1 home for your dates');
    const resultsGrid = screen.getByTestId('guest-search-results');
    const recentStrip = screen.getByTestId('recently-viewed-strip');

    // Recently viewed MUST appear AFTER the available search results grid in DOM order.
    const relation = resultsGrid.compareDocumentPosition(recentStrip);
    expect(relation & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    // Booked unit 101 is omitted; available unit 102 stays with honest CTA (never "Still available?").
    expect(recentStrip).not.toHaveTextContent('Booked Studio 101');
    expect(recentStrip).toHaveTextContent('Available Studio 102');
    expect(recentStrip).toHaveTextContent('Available · Book now →');
    expect(recentStrip).not.toHaveTextContent(/still available\?/i);
  });

  it('preserves TASK-2893 honesty copy on availability 503 and uses neutral "View Details →" in Recently Viewed', async () => {
    mockFetchPublicListings.mockResolvedValue([
      { id: 101, name: 'Booked Studio 101', maxGuests: 2, baseNightlyRate: 3000 },
      { id: 102, name: 'Available Studio 102', maxGuests: 2, baseNightlyRate: 3200 },
    ]);
    mockFetch.mockImplementation((url: string) => {
      if (String(url).includes('availability-batch')) {
        return Promise.resolve({ ok: false, status: 503 });
      }
      return new Promise(() => {});
    });

    render(
      <CurrencyProvider>
        <MemoryRouter initialEntries={['/search?checkIn=2027-01-15&checkOut=2027-01-17&guests=2']}>
          <SearchPage />
        </MemoryRouter>
      </CurrencyProvider>,
    );
    await settle();

    const h1 = screen.getByTestId('search-results-h1');
    expect(h1).not.toHaveTextContent(/for your dates/i);
    expect(screen.getByText(/couldn't confirm live availability/i)).toBeInTheDocument();

    const recentStrip = screen.getByTestId('recently-viewed-strip');
    expect(recentStrip).toHaveTextContent('View Details →');
    expect(recentStrip).not.toHaveTextContent(/still available\?/i);
  });
});

describe('SearchAvailabilityWidget — inline Clear dates alignment inside CTA card', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    window.localStorage.clear();
  });

  it('hides Clear on untouched default dates and aligns Clear inline inside .hf-cta-card when custom dates are active', async () => {
    const { unmount } = render(
      <MemoryRouter initialEntries={['/']}>
        <BookingProvider>
          <SearchAvailabilityWidget />
        </BookingProvider>
      </MemoryRouter>,
    );
    await settle();
    expect(screen.queryByTestId('hero-search-clear-dates')).not.toBeInTheDocument();
    unmount();

    window.localStorage.setItem(
      'atlasHeroSearch',
      JSON.stringify({
        propertyId: null,
        propertyName: null,
        checkIn: '2027-01-15T00:00:00+05:30',
        checkOut: '2027-01-17T00:00:00+05:30',
        guests: 2,
        listingDetailPath: null,
        datesChosen: true,
      }),
    );

    render(
      <MemoryRouter initialEntries={['/']}>
        <BookingProvider>
          <SearchAvailabilityWidget />
        </BookingProvider>
      </MemoryRouter>,
    );
    await settle();

    const clearBtn = screen.getByTestId('hero-search-clear-dates');
    const browseAllBtn = screen.getByTestId('hero-browse-all');
    const ctaCard = browseAllBtn.closest('.hf-cta-card');
    expect(ctaCard).not.toBeNull();
    expect(ctaCard).toContainElement(clearBtn);
  });
});
