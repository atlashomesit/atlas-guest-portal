import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ChainSearchPage from './ChainSearchPage';
import { settle } from '@/test/settle';

vi.mock('@/api/client', () => ({ buildApiUrl: (p: string) => `https://api.test${p}`, getApiHeaders: () => ({}) }));
vi.mock('@/tenant/tenantContext', () => ({
  getTenantContext: () => ({ slug: 'h', name: 'H', legalContactPack: { contactPhone: '9812345678' } }),
}));

afterEach(() => vi.unstubAllGlobals());

describe('TASK-1040637 unpriced is not sold out', () => {
  it('says Price on request with a contact link and no price; a truly full property still says Sold out', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      json: async () => ({ checkIn: '2026-12-30', checkOut: '2027-01-01', guests: 2, cities: ['Goa'], properties: [
        { propertyId: 2, propertyName: 'Unpriced', city: 'Goa', availableRooms: 0, unpricedRooms: 3, lowestAllInNightlyRateInr: null },
        { propertyId: 3, propertyName: 'Full', city: 'Goa', availableRooms: 0, unpricedRooms: 0, lowestAllInNightlyRateInr: null },
      ] }),
    })));
    render(<MemoryRouter initialEntries={['/chain-search?checkIn=2026-12-30&checkOut=2027-01-01&guests=2']}><ChainSearchPage /></MemoryRouter>);
    await settle();
    expect(screen.getByTestId('chain-property-availability-2').textContent).toBe('Price on request');
    expect(screen.getByTestId('chain-property-card-2').textContent).not.toMatch(/sold out|₹|unavailable/i);
    expect(screen.getByTestId('chain-property-contact-2').getAttribute('href')).toBe('tel:9812345678');
    expect(screen.getByTestId('chain-property-availability-3').textContent).toBe('Sold out');
    expect(screen.queryByTestId('chain-property-contact-3')).toBeNull();
  });
});
