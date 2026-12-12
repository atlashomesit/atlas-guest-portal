import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useSearchParams } from 'react-router-dom';
import { fireEvent } from '@testing-library/react';
import { settle } from '@/test/settle';
import RebookingAssistPage from './RebookingAssistPage';

describe('MKT-078: RebookingAssistPage', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('fetches and displays similar available alternative stays for a cancelled booking', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        listings: [
          {
            id: 201,
            name: 'Banjara Hills Luxury Villa',
            propertyName: 'Banjara Hills',
            city: 'Hyderabad',
            tenantSlug: 'atlas-homes',
            nightlyRate: 4500,
            maxGuests: 4,
            coverImageUrl: 'https://example.com/villa.jpg',
            rating: 4.8,
            reviewCount: 24,
            isInstantBookable: true,
          },
          {
            id: 202,
            name: 'Jubilee Courtyard Suite',
            propertyName: 'Jubilee Hills',
            city: 'Hyderabad',
            tenantSlug: 'atlas-homes',
            nightlyRate: 3800,
            maxGuests: 3,
            coverImageUrl: 'https://example.com/suite.jpg',
            rating: 4.6,
            reviewCount: 12,
            isInstantBookable: false,
          },
        ],
      }),
    });

    render(
      <MemoryRouter initialEntries={['/rebooking-assist/BK-9001?city=Hyderabad&guests=2&checkIn=2026-12-10&checkOut=2026-12-12']}>
        <Routes>
          <Route path="/rebooking-assist/:bookingRef" element={<RebookingAssistPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByTestId('rebooking-assist-page')).toBeTruthy();
    expect(screen.getByText(/BK-9001/i)).toBeTruthy();

    await settle();
    expect(screen.getByText('Banjara Hills Luxury Villa')).toBeTruthy();
    expect(screen.getByText('Jubilee Courtyard Suite')).toBeTruthy();

    const [url] = fetchMock.mock.calls[0];
    expect(String(url)).toContain('/marketplace/rebooking-assist/BK-9001?');
    expect(String(url)).toContain('city=Hyderabad');
    expect(String(url)).toContain('checkIn=2026-12-10');
    expect(String(url)).toContain('guests=2');
  });

  it('offers no refund or rebook claim, only the contact-your-host message, and never posts', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ alternatives: [{ id: 201, name: 'Villa', city: 'Hyderabad', nightlyRate: 4500 }] }),
    });

    render(
      <MemoryRouter initialEntries={['/rebooking-assist/BK-9001?city=Hyderabad&guests=2&checkIn=2026-12-10&checkOut=2026-12-12']}>
        <Routes>
          <Route path="/rebooking-assist/:bookingRef" element={<RebookingAssistPage />} />
        </Routes>
      </MemoryRouter>,
    );
    await settle();

    expect(screen.getByText('To change or refund this booking, please contact your host.')).toBeTruthy();
    expect(screen.queryByTestId('rebooking-request-refund')).toBeNull();
    expect(screen.queryByTestId('rebooking-free-201')).toBeNull();
    expect(screen.getByTestId('rebooking-book-201')).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect((fetchMock.mock.calls[0][1] as RequestInit | undefined)?.method ?? 'GET').toBe('GET');
  });

  it('shows a helpful empty state with browse link when no alternatives match', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ listings: [] }),
    });

    render(
      <MemoryRouter initialEntries={['/rebooking-assist?city=Shimla']}>
        <Routes>
          <Route path="/rebooking-assist" element={<RebookingAssistPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await settle();
    expect(screen.getByTestId('rebooking-assist-empty')).toBeTruthy();
  });

  it('resets resolved city/dates/guests when query params change while mounted', async () => {
    fetchMock
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          city: 'Hyderabad',
          checkInDate: '2026-12-10',
          checkOutDate: '2026-12-12',
          guests: 2,
          listings: [{ id: 201, name: 'Hyd Villa' }],
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          listings: [{ id: 301, name: 'Goa Villa' }],
        }),
      });

    const SwitchQuery = () => {
      const [, setSearchParams] = useSearchParams();
      return (
        <button
          type="button"
          data-testid="switch-query"
          onClick={() => setSearchParams({ city: 'Goa' })}
        >
          Switch to Goa
        </button>
      );
    };

    render(
      <MemoryRouter initialEntries={['/rebooking-assist?city=Hyderabad&checkIn=2026-12-10&checkOut=2026-12-12&guests=2']}>
        <SwitchQuery />
        <Routes>
          <Route path="/rebooking-assist" element={<RebookingAssistPage />} />
        </Routes>
      </MemoryRouter>,
    );
    await settle();
    expect(screen.getByText('Hyderabad')).toBeTruthy();
    expect(screen.getByText(/2026-12-10/)).toBeTruthy();

    fireEvent.click(screen.getByTestId('switch-query'));
    await settle();

    expect(screen.queryByText('Hyderabad')).toBeNull();
    expect(screen.queryByText(/2026-12-10/)).toBeNull();
    expect(screen.getByText('Goa')).toBeTruthy();
    expect(screen.getByTestId('rebooking-book-301').getAttribute('href')).not.toContain('checkIn=2026-12-10');
  });
});
