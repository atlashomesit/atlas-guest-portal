import { settle } from '@/test/settle';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import StayExtensionPage from './StayExtensionPage';

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/stay-extension/:token" element={<StayExtensionPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('StayExtensionPage (UI-003)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('announces loading with role="status", formats ISO dates for en-IN, and announces confirmation', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/accept')) {
        return new Response(
          JSON.stringify({
            accepted: true,
            bookingId: 101,
            newCheckInDate: '2026-12-14',
            newCheckOutDate: '2026-12-17',
            newTotalAmountInr: 10500,
            payUrl: 'https://atlastays.com/pay/abc',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(
        JSON.stringify({
          bookingId: 101,
          propertyName: 'Sea Breeze Villa',
          listingName: 'Suite 1',
          side: 'after',
          extraNightDate: '2026-12-16',
          newCheckInDate: '2026-12-14',
          newCheckOutDate: '2026-12-17',
          standardRateInr: 4000,
          discountedRateInr: 3200,
          gstAmountInr: 384,
          totalOfferInr: 3584,
          discountPercent: 20,
          savingsInr: 800,
          available: true,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });

    renderAt('/stay-extension/tok-123');
    expect(screen.getByRole('status')).toHaveTextContent(/checking live room availability/i);

    await settle();
      expect(screen.getByText(/Sea Breeze Villa/i)).toBeInTheDocument();
    ;

    expect(screen.getByText(/16 Dec 2026/)).toBeInTheDocument();
    expect(screen.getByText(/14 Dec 2026 to 17 Dec 2026/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /extend my stay/i }));

    const confirmed = (await settle(), screen.getByTestId('stay-extension-confirmed'));
    expect(confirmed).toHaveAttribute('role', 'status');
    expect(confirmed).toHaveTextContent(/14 Dec 2026 to 17 Dec 2026/);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('shows role="alert" when the extra night is no longer available and disables CTA', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          bookingId: 102,
          propertyName: 'Hilltop House',
          side: 'before',
          extraNightDate: '2026-12-13',
          newCheckInDate: '2026-12-13',
          newCheckOutDate: '2026-12-15',
          standardRateInr: 3000,
          discountedRateInr: 2500,
          gstAmountInr: 300,
          totalOfferInr: 2800,
          discountPercent: 17,
          savingsInr: 500,
          available: false,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    renderAt('/stay-extension/tok-sold-out');

    expect((await settle(), screen.getByRole('alert'))).toHaveTextContent(/no longer available/i);
    expect(screen.getByRole('button', { name: /extend my stay/i })).toBeDisabled();
  });

  it('omits unsafe javascript: payUrl from confirmation link (SEC-006)', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/accept')) {
        return new Response(
          JSON.stringify({
            accepted: true,
            bookingId: 103,
            newCheckInDate: '2026-12-14',
            newCheckOutDate: '2026-12-17',
            newTotalAmountInr: 10500,
            payUrl: 'javascript:alert(1)',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(
        JSON.stringify({
          bookingId: 103,
          propertyName: 'Palm Villa',
          side: 'after',
          extraNightDate: '2026-12-16',
          newCheckInDate: '2026-12-14',
          newCheckOutDate: '2026-12-17',
          standardRateInr: 4000,
          discountedRateInr: 3200,
          gstAmountInr: 384,
          totalOfferInr: 3584,
          discountPercent: 20,
          savingsInr: 800,
          available: true,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });

    renderAt('/stay-extension/tok-unsafe-url');
    await settle();
      expect(screen.getByText(/Palm Villa/i)).toBeInTheDocument();
    ;

    fireEvent.click(screen.getByRole('button', { name: /extend my stay/i }));
    const confirmed = (await settle(), screen.getByTestId('stay-extension-confirmed'));
    expect(confirmed).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /complete payment now/i })).not.toBeInTheDocument();
  });
});
