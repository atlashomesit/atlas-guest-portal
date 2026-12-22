/** GUEST-199: search and marketplace-home cards on atlastays.com make no payment or instant-book claim for a "Message the host" home. */
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CurrencyProvider } from '../contexts/CurrencyContext';
import SearchPage from './SearchPage';
import MarketplaceHomepage from './MarketplaceHomepage';
import { settle } from '../test/settle';

vi.mock('../runtime-config', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../runtime-config')>()),
  getApiBaseUrl: () => 'https://api.example.com',
  getGlobalDiscountPercent: () => 0,
}));
vi.mock('../tenant/paymentRail', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../tenant/paymentRail')>()),
  hasOnlinePaymentRail: () => true,
}));
vi.mock('@/components/SEO', () => ({ default: () => null }));
vi.mock('@/components/map/MultiPinMap', () => ({ default: () => null }));
vi.mock('@/components/ReviewSummary', () => ({ default: () => null }));
vi.mock('@/components/ui/OptimizedImage', () => ({ default: () => null }));
vi.mock('@/utils/marketplaceListingCover', () => ({ enrichMarketplaceCoverItems: async <T,>(items: T[]) => items }));

const item = (id: number, messageHostOnly: boolean) => ({
  id,
  tenantSlug: 'grove',
  tenantName: 'Grove',
  title: `Home ${id}`,
  slug: String(id),
  city: 'Goa',
  pricePerNight: 5000,
  maxGuests: 2,
  // The API sends false for these; true proves the cards gate on the flag themselves.
  isInstantBookable: true,
  onlinePaymentsAvailable: true,
  messageHostOnly,
});

beforeEach(() => {
  window.history.replaceState({}, '', '/?brand=atlastays');
  vi.stubGlobal('fetch', vi.fn(async (input: unknown) => {
    const url = String(input);
    const body = url.includes('/marketplace/properties')
      ? []
      : url.includes('/marketplace/listings')
        ? { items: [item(1, true), item(2, false)], total: 2, page: 1, pageSize: 20 }
        : {};
    return { ok: true, status: 200, json: async () => body };
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.sessionStorage.clear();
  window.history.replaceState({}, '', '/');
});

const mount = (page: React.ReactElement, url: string) =>
  render(
    <CurrencyProvider>
      <MemoryRouter initialEntries={[url]}>{page}</MemoryRouter>
    </CurrencyProvider>,
  );

describe('GUEST-199: card chips', () => {
  it('GUEST-202: a home whose payment availability is not stated has no "Online checkout" badge', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: unknown) => {
      const url = String(input);
      const { onlinePaymentsAvailable: _omitted, ...unstated } = item(1, false);
      const body = url.includes('/marketplace/properties') ? [] : url.includes('/marketplace/listings') ? { items: [unstated], total: 1, page: 1, pageSize: 20 } : {};
      return { ok: true, status: 200, json: async () => body };
    }));
    mount(<SearchPage />, '/search?brand=atlastays');
    await settle();
    await settle();
    expect(screen.getAllByRole('article').length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByTestId('search-listing-online-payment-chip')).toBeNull();
    expect(screen.getByTestId('search-ranking-explained')).toBeInTheDocument();
  });


  it('search: only the home that takes payment says "Online checkout"', async () => {
    mount(<SearchPage />, '/search?brand=atlastays');
    await settle();
    await settle();
    expect(screen.getAllByRole('article').length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByTestId('search-listing-online-payment-chip')).toHaveLength(1);
  });

  it('marketplace home: only the home that takes payment has the Instant Book chip', async () => {
    mount(<MarketplaceHomepage />, '/?brand=atlastays');
    await settle();
    await settle();
    const [hosted, payable] = screen.getAllByTestId('marketplace-card');
    expect(within(hosted!).queryByTestId('marketplace-instant-book-chip')).toBeNull();
    expect(within(payable!).getByTestId('marketplace-instant-book-chip')).toBeInTheDocument();
  });
});
