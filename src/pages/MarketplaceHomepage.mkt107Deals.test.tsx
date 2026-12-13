import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { settle } from '@/test/settle';
import MarketplaceHomepage from './MarketplaceHomepage';
import { _resetTenantResolutionForTests } from '@/tenant/tenantResolver';

vi.mock('@/components/AirbnbSearchBar', () => ({ __esModule: true, default: () => <div /> }));
vi.mock('@/components/map/MultiPinMap', () => ({ __esModule: true, default: () => <div /> }));
vi.mock('@/hooks/useMarketplaceCardPrices', () => ({ useMarketplaceCardPrices: () => new Map() }));

describe('MKT-107 Special deals', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    _resetTenantResolutionForTests();
  });

  it('asks the server for deals only after the chip is pressed', async () => {
    const urls: string[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = input instanceof Request ? input.url : String(input);
      urls.push(url);
      const body = url.includes('/marketplace/listings') ? { items: [], total: 0, page: 1, pageSize: 20 } : [];
      return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
    });
    render(
      <MemoryRouter initialEntries={['/?brand=atlastays']}>
        <MarketplaceHomepage />
      </MemoryRouter>,
    );
    await settle();
    expect(urls.some((u) => u.includes('/marketplace/listings'))).toBe(true);
    expect(urls.some((u) => u.includes('dealsOnly'))).toBe(false);

    fireEvent.click(screen.getByTestId('marketplace-filter-deals'));
    await settle();

    expect(urls.some((u) => u.includes('dealsOnly=true'))).toBe(true);
  });
});
