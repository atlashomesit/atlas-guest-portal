import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import MarketplaceHomepage from './MarketplaceHomepage';
import { _resetTenantResolutionForTests } from '@/tenant/tenantResolver';

vi.mock('@/components/AirbnbSearchBar', () => ({
  __esModule: true,
  default: () => <div data-testid="search-bar" />,
}));

vi.mock('@/components/map/MultiPinMap', () => ({
  __esModule: true,
  default: () => <div data-testid="multi-pin-map" />,
}));

vi.mock('@/hooks/useMarketplaceCardPrices', () => ({
  useMarketplaceCardPrices: () => new Map(),
}));

describe('MKT-103 — Landmark proximity, spoken languages, and safety filters in MarketplaceHomepage', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    _resetTenantResolutionForTests();
  });

  it('syncs landmark, spoken languages, and safety filter selections to /marketplace/listings query params', async () => {
    const fetchUrls: string[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input);
      fetchUrls.push(url);
      if (url.includes('/marketplace/listings')) {
        return new Response(
          JSON.stringify({ items: [], total: 0, page: 1, pageSize: 20 }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify([]), { status: 200, headers: { 'Content-Type': 'application/json' } });
    });

    render(
      <MemoryRouter initialEntries={['/?brand=atlastays']}>
        <Routes>
          <Route path="/" element={<MarketplaceHomepage />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(fetchUrls.some((u) => u.includes('/marketplace/listings'))).toBe(true);
    });

    fireEvent.click(screen.getByTestId('marketplace-landmark-baga-beach'));
    fireEvent.click(screen.getByTestId('marketplace-lang-hi'));
    fireEvent.click(screen.getByTestId('marketplace-safety-smoke_alarm'));

    await waitFor(() => {
      const matching = fetchUrls.find(
        (u) =>
          u.includes('/marketplace/listings') &&
          u.includes('nearLat=15.5553') &&
          u.includes('languages=hi') &&
          u.includes('safety=smoke_alarm'),
      );
      expect(matching).toBeTruthy();
    });
  });
});
