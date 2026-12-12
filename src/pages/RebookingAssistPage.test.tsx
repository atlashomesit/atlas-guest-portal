import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useSearchParams } from 'react-router-dom';
import { settle } from '@/test/settle';
import RebookingAssistPage from './RebookingAssistPage';

describe('MKT-078 / MKT-125: RebookingAssistPage', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('fetches and displays similar available alternative stays for a signed cancelled booking link', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        city: 'Hyderabad',
        checkInDate: '2026-12-10',
        checkOutDate: '2026-12-12',
        guests: 2,
        capturedAmount: 8000,
        alternatives: [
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
      <MemoryRouter
        initialEntries={[
          '/rebooking-assist/BK-9001?t=signed-token-9001&city=Hyderabad&guests=2&checkIn=2026-12-10&checkOut=2026-12-12',
        ]}
      >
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
    expect(String(url)).toContain('t=signed-token-9001');
    expect(String(url)).toContain('city=Hyderabad');
    expect(String(url)).toContain('checkIn=2026-12-10');
    expect(String(url)).toContain('guests=2');
  });

  it('fails closed when /rebooking-assist/:bookingRef is opened without a signed ?t= token and never calls the API', async () => {
    render(
      <MemoryRouter initialEntries={['/rebooking-assist/BK-9001?city=Hyderabad&guests=2&checkIn=2026-12-10&checkOut=2026-12-12']}>
        <Routes>
          <Route path="/rebooking-assist/:bookingRef" element={<RebookingAssistPage />} />
        </Routes>
      </MemoryRouter>,
    );
    await settle();

    expect(screen.getByTestId('rebooking-token-invalid')).toBeTruthy();
    expect(screen.queryByTestId('rebooking-claim-refund')).toBeNull();
    expect(screen.queryByTestId('rebooking-claim-rebook-201')).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('shows newBookingRef, remaining balance, and Pay remaining balance CTA when /claim returns PaymentPending', async () => {
    fetchMock
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          city: 'Hyderabad',
          checkInDate: '2026-12-10',
          checkOutDate: '2026-12-12',
          guests: 2,
          capturedAmount: 7500,
          alternatives: [
            {
              id: 201,
              name: 'Banjara Hills Luxury Villa',
              city: 'Hyderabad',
              nightlyRate: 4500,
              matchedTotalPrice: 9000,
            },
          ],
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          action: 'rebook',
          originalBookingId: 9001,
          newBookingId: 9555,
          newBookingRef: 'ATL-9555',
          newBookingStatus: 'PaymentPending',
          balanceDifference: 1500,
          balancePaymentUrl: '/pay/tok-balance-9555',
        }),
      });

    render(
      <MemoryRouter initialEntries={['/rebooking-assist/BK-9001?t=signed-token-9001']}>
        <Routes>
          <Route path="/rebooking-assist/:bookingRef" element={<RebookingAssistPage />} />
        </Routes>
      </MemoryRouter>,
    );
    await settle();

    fireEvent.click(screen.getByTestId('rebooking-claim-rebook-201'));
    await settle();

    expect(screen.getByTestId('rebooking-claim-success').textContent).toContain('ATL-9555');
    expect(screen.getByTestId('rebooking-balance-due').textContent).toContain('1,500');
    const payLink = screen.getByTestId('rebooking-pay-balance-cta') as HTMLAnchorElement;
    expect(payLink.getAttribute('href')).toBe('/pay/tok-balance-9555');
    expect(payLink.textContent).toContain('Pay remaining balance');
  });

  it('shows a helpful empty state with browse link when no alternatives match on city browse route', async () => {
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
