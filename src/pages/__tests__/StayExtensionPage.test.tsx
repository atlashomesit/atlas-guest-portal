import { settle } from '@/test/settle';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import StayExtensionPage from '../StayExtensionPage';

describe('NOTIF-176: StayExtensionPage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('renders discounted extra night with savings and confirms one-tap acceptance', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (!init?.method || init.method === 'GET') {
        expect(url).toContain('/api/public/stay-extension/ext_tok_1');
        return new Response(
          JSON.stringify({
            bookingId: 601,
            guestName: 'Kabir',
            propertyName: 'Oakwood Homestay',
            listingName: 'Garden Room',
            side: 'after',
            extraNightDate: '2026-12-24',
            newCheckInDate: '2026-12-22',
            newCheckOutDate: '2026-12-25',
            standardRateInr: 4000,
            discountedRateInr: 3400,
            gstAmountInr: 161.9,
            totalOfferInr: 3400,
            discountPercent: 15,
            savingsInr: 600,
            available: true,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      expect(url).toContain('/api/public/stay-extension/ext_tok_1/accept');
      return new Response(
        JSON.stringify({
          accepted: true,
          bookingId: 601,
          newCheckInDate: '2026-12-22',
          newCheckOutDate: '2026-12-25',
          newTotalAmountInr: 11400,
          payUrl: null,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });

    render(
      <MemoryRouter initialEntries={['/stay-extension/ext_tok_1']}>
        <Routes>
          <Route path="/stay-extension/:token" element={<StayExtensionPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect((await settle(), screen.getByText(/Oakwood Homestay/i))).toBeTruthy();
    expect(screen.getByTestId('stay-extension-savings').textContent).toContain('600');
    expect(screen.getByTestId('stay-extension-total').textContent).toContain('3,400');
    // The tax is inside the 3,400, never added to it.
    expect(screen.getByTestId('stay-extension-gst').textContent).toMatch(/Includes GST.*161\.9/);
    expect(screen.getByTestId('stay-extension-page').textContent).not.toContain('+');

    fireEvent.click(screen.getByRole('button', { name: /Extend my stay/i }));

    await settle();
      expect(screen.getByTestId('stay-extension-confirmed')).toBeTruthy();
    ;
  });

  it('renders a clear conflict message when the gap night was already booked (409)', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_input, init) => {
      if (!init?.method || init.method === 'GET') {
        return new Response(
          JSON.stringify({
            bookingId: 601,
            guestName: 'Kabir',
            propertyName: 'Oakwood Homestay',
            listingName: 'Garden Room',
            side: 'after',
            extraNightDate: '2026-12-24',
            newCheckInDate: '2026-12-22',
            newCheckOutDate: '2026-12-25',
            standardRateInr: 4000,
            discountedRateInr: 3400,
            gstAmountInr: 161.9,
            totalOfferInr: 3400,
            discountPercent: 15,
            savingsInr: 600,
            available: true,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(
        JSON.stringify({ message: 'Sorry, this extra night is no longer available.' }),
        { status: 409, headers: { 'Content-Type': 'application/json' } },
      );
    });

    render(
      <MemoryRouter initialEntries={['/stay-extension/ext_tok_conflict']}>
        <Routes>
          <Route path="/stay-extension/:token" element={<StayExtensionPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect((await settle(), screen.getByText(/Oakwood Homestay/i))).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Extend my stay/i }));

    const alert = (await settle(), screen.getByRole('alert'));
    expect(alert.textContent).toContain('no longer available');
  });
});
