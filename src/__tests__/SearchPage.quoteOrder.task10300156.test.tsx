/**
 * TASK-10300156: with dates searched, prices are asked for exactly the cards on screen, in on-screen order,
 * not for the first cards of the unsorted list (which left reordered cards on a loading skeleton).
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';

import { CurrencyProvider } from '../contexts/CurrencyContext';
import { clearMarketplaceCardPriceCache, useMarketplaceCardPrices } from '../hooks/useMarketplaceCardPrices';
import SearchPage from '../pages/SearchPage';
import { settle } from '../test/settle';

/** ITEMS_PER_PAGE in SearchPage.tsx. */
const PAGE_SIZE = 12;

// The page sorts the API rows by floor, then name, so with no floors and padded names this IS the incoming order:
// six group homes first, ten homes sized for two last. The three cheapest (107-109) are on the first page in both
// sort orders below, so the empty-state suggestions add no home to the price request.
const HOMES = vi.hoisted(() =>
  Array.from({ length: 16 }, (_, i) => ({
    id: 101 + i,
    name: `Home ${String(i + 1).padStart(2, '0')}`,
    title: `Home ${String(i + 1).padStart(2, '0')}`,
    maxGuests: i < 6 ? 7 : 3,
    baseNightlyRate: i < 6 ? 6000 : i < 9 ? 2000 : 3000,
  })),
);

vi.mock('../api/listingClient', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/listingClient')>()),
  fetchPublicListings: vi.fn(() => Promise.resolve(HOMES)),
}));

vi.mock('../hooks/useMarketplaceCardPrices', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../hooks/useMarketplaceCardPrices')>();
  return { ...actual, useMarketplaceCardPrices: vi.fn(actual.useMarketplaceCardPrices) };
});

vi.mock('../runtime-config', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../runtime-config')>();
  return { ...actual, getApiBaseUrl: () => 'https://api.example.com', getGlobalDiscountPercent: () => 0 };
});

const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);
const json = (body: unknown) => Promise.resolve({ ok: true, status: 200, json: async () => body });

beforeEach(() => {
  vi.mocked(useMarketplaceCardPrices).mockClear();
  clearMarketplaceCardPriceCache();
  mockFetch.mockReset();
  mockFetch.mockImplementation((input: unknown) => {
    const url = String(input);
    if (url.includes('/api/pricing/guest-breakdown')) {
      return json({ baseAmount: 6000, discountAmount: 0, convenienceFeeAmount: 0, finalAmount: 6000 });
    }
    if (url.includes('/api/pricing/daily-summary')) return json({ listings: [] });
    return json({ availableListingIds: HOMES.map((h) => h.id) });
  });
});

const isoInDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

async function renderSearch() {
  render(
    <CurrencyProvider>
      <MemoryRouter initialEntries={[`/search?checkIn=${isoInDays(30)}&checkOut=${isoInDays(32)}&guests=2`]}>
        <SearchPage />
      </MemoryRouter>
    </CurrencyProvider>,
  );
  await settle();
}

const idsOnScreen = () =>
  screen.getAllByTestId('guest-listing-card').map((card) => {
    const href = card.querySelector('a.search-card__cta')?.getAttribute('href') ?? '';
    return Number(new URL(href, 'https://guest.test').pathname.split('/').pop());
  });

const idsLastAskedForDates = () => {
  const dated = vi.mocked(useMarketplaceCardPrices).mock.calls.filter(([, stay]) => stay.checkIn);
  return dated[dated.length - 1]?.[0].map((item) => item.id);
};

function expectPricesAskedForCardsOnScreen() {
  const onScreen = idsOnScreen();
  expect(onScreen).toHaveLength(PAGE_SIZE);
  const firstIncomingPage = HOMES.slice(0, PAGE_SIZE).map((h) => h.id);
  expect([...onScreen].sort()).not.toEqual([...firstIncomingPage].sort());
  expect(idsLastAskedForDates()).toEqual(onScreen);
}

describe('SearchPage asks prices for the cards on screen (TASK-10300156)', () => {
  it('Recommended, 2 guests: homes sized for two move onto the first page and are the ones priced', async () => {
    await renderSearch();

    expectPricesAskedForCardsOnScreen();
  });

  it('Newest, chosen in the Sort control: the newest homes are the ones priced', async () => {
    await renderSearch();

    fireEvent.change(screen.getByTestId('marketplace-sort-select'), { target: { value: 'newest' } });
    await settle();

    expect(idsOnScreen()[0]).toBe(116);
    expectPricesAskedForCardsOnScreen();
  });
});
