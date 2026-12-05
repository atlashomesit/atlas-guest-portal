import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import ChainSearchPage, { buildPropertyRoomsHref } from './ChainSearchPage';

vi.mock('@/tenant/tenantContext', () => ({
  getTenantContext: () => ({ slug: 'royal-chain' }),
}));

describe('ChainSearchPage (CHN-084)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('fetches /api/public/chain/search, renders available & sold-out properties without false positives, and links with prefilled dates/guests', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        checkIn: '2026-12-10',
        checkOut: '2026-12-12',
        guests: 2,
        nights: 2,
        cities: ['Goa', 'Jaipur'],
        properties: [
          {
            propertyId: 101,
            propertyName: 'Royal Sands Goa',
            city: 'Goa',
            availableRooms: 4,
            lowestAllInNightlyRateInr: 4500,
          },
          {
            propertyId: 102,
            propertyName: 'Royal Haveli Jaipur',
            city: 'Jaipur',
            availableRooms: 0,
            lowestAllInNightlyRateInr: null,
          },
        ],
      }),
    } as Response);

    render(
      <MemoryRouter initialEntries={['/chain-search?checkIn=2026-12-10&checkOut=2026-12-12&guests=2']}>
        <ChainSearchPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('chain-property-card-101')).toBeInTheDocument();
    });

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/api/public/chain/search?checkIn=2026-12-10&checkOut=2026-12-12&guests=2'),
      expect.any(Object),
    );

    expect(screen.getByTestId('chain-property-availability-101')).toHaveTextContent('4 rooms left');
    expect(screen.getByTestId('chain-property-price-101')).toHaveTextContent('4,500');
    const cta = screen.getByTestId('chain-property-cta-101');
    expect(cta).toHaveAttribute(
      'href',
      '/search?propertyId=101&checkIn=2026-12-10&checkOut=2026-12-12&guests=2',
    );

    // Zero sold-out false positives
    expect(screen.getByTestId('chain-property-availability-102')).toHaveTextContent('Sold out');
    expect(screen.getByTestId('chain-property-soldout-102')).toHaveTextContent('Unavailable');
    expect(screen.queryByTestId('chain-property-cta-102')).not.toBeInTheDocument();
  });

  it('filters properties by city chip', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({
        checkIn: '2026-12-10',
        checkOut: '2026-12-12',
        guests: 2,
        cities: ['Goa', 'Jaipur'],
        properties: [
          {
            propertyId: 101,
            propertyName: 'Royal Sands Goa',
            city: 'Goa',
            availableRooms: 3,
            lowestAllInNightlyRateInr: 4200,
          },
          {
            propertyId: 102,
            propertyName: 'Royal Haveli Jaipur',
            city: 'Jaipur',
            availableRooms: 2,
            lowestAllInNightlyRateInr: 5100,
          },
        ],
      }),
    } as Response);

    render(
      <MemoryRouter initialEntries={['/chain-search?checkIn=2026-12-10&checkOut=2026-12-12&guests=2']}>
        <ChainSearchPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('chain-city-chip-goa')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId('chain-city-chip-goa'));

    await waitFor(() => {
      expect(screen.getByTestId('chain-property-card-101')).toBeInTheDocument();
      expect(screen.queryByTestId('chain-property-card-102')).not.toBeInTheDocument();
    });
  });

  it('builds prefilled property rooms href accurately', () => {
    const href = buildPropertyRoomsHref(
      { propertyId: 55, propertyName: 'Hotel A', city: 'Goa', availableRooms: 2, lowestAllInNightlyRateInr: 3000 },
      '2026-12-20',
      '2026-12-22',
      3,
    );
    expect(href).toBe('/search?propertyId=55&checkIn=2026-12-20&checkOut=2026-12-22&guests=3');
  });
});
