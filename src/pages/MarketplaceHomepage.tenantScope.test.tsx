import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { settle } from '@/test/settle';
import MarketplaceHomepage from './MarketplaceHomepage';
import { buildPropertyDetailBackHref } from '@/utils/marketplaceBackHref';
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

describe('TASK-1040503 & TASK-1040510 — Tenant-scoped Atlastays Marketplace root', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    _resetTenantResolutionForTests();
  });

  it('passes ?tenant=<slug> to /marketplace/listings and filters out any other host cards', async () => {
    const fetchUrls: string[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input);
      fetchUrls.push(url);
      if (url.includes('/marketplace/listings')) {
        return new Response(
          JSON.stringify({
            items: [
              {
                id: 201,
                tenantSlug: 'qa-bot-ddbb80',
                tenantName: 'Bot Villa Host',
                title: 'Bot Retreat',
                city: 'Goa',
                pricePerNight: 4500,
                maxGuests: 4,
                coverImageUrl: 'https://cdn.example.com/bot.jpg',
                slug: '201',
              },
              {
                id: 1,
                tenantSlug: 'atlas',
                tenantName: 'Atlas Homes',
                title: 'Competing Host Home',
                city: 'Hyderabad',
                pricePerNight: 3000,
                maxGuests: 2,
                coverImageUrl: 'https://cdn.example.com/atlas.jpg',
                slug: '1',
              },
            ],
            total: 2,
            page: 1,
            pageSize: 20,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('/marketplace/properties')) {
        return new Response(JSON.stringify([]), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      return new Response('{}', { status: 200 });
    });

    window.history.replaceState({}, '', '/?tenant=qa-bot-ddbb80&brand=atlastays');

    render(
      <MemoryRouter initialEntries={['/?tenant=qa-bot-ddbb80&brand=atlastays']}>
        <Routes>
          <Route path="/" element={<MarketplaceHomepage />} />
        </Routes>
      </MemoryRouter>,
    );

    await settle();
    const cards = screen.getAllByTestId('marketplace-card');
    expect(cards).toHaveLength(1);
    expect(cards[0].textContent).toContain('Bot Villa Host');
    expect(cards[0].textContent).toContain('Goa');

    expect(screen.queryByText(/Competing Host Home/i)).toBeNull();
    expect(screen.queryByText(/Atlas Homes/i)).toBeNull();

    const listingsCall = fetchUrls.find((u) => u.includes('/marketplace/listings') && !u.includes('pageSize=50'));
    expect(listingsCall).toContain('tenant=qa-bot-ddbb80');

    const cardLink = screen.getAllByTestId('marketplace-card')[0].querySelector('a');
    expect(cardLink).not.toBeNull();
    const href = cardLink?.getAttribute('href') ?? '';
    expect(href).toContain('tenant=qa-bot-ddbb80');
    expect(href).toContain('scope=tenant');
    expect(href).toContain('brand=atlastays');
  });

  it('preserves ?tenant=<slug>&scope=tenant on Back to all listings while leaving unscoped marketplace clicks unchanged', () => {
    const scopedParams = new URLSearchParams('tenant=qa-bot-ddbb80&brand=atlastays&scope=tenant');
    expect(buildPropertyDetailBackHref(scopedParams, true)).toBe('/?tenant=qa-bot-ddbb80&scope=tenant&brand=atlastays');

    const unscopedParams = new URLSearchParams('tenant=atlas&brand=atlastays');
    expect(buildPropertyDetailBackHref(unscopedParams, true)).toBe('/?brand=atlastays');
  });
});
