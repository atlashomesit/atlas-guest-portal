/**
 * GCP-032: the checkout lines are parts of one total. The extra-guest money comes out of the room line, a child charge is a line of its
 * own (not also inside the room line), and the total is the server's, whichever of the website and the server was released first.
 */
import { cleanup, render } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BookingProvider } from '@/contexts/BookingContext';
import { istInstantFromCalendarDate } from '@/utils/date';
import GuestDetailsPage from './GuestDetailsPage';
import { settle } from '@/test/settle';

window.HTMLElement.prototype.scrollIntoView = vi.fn();
vi.mock('@/tenant/tenantContext', async (importOriginal) => ({ ...(await importOriginal<typeof import("@/tenant/tenantContext")>()),
  getTenantContext: () => ({ slug: 'misty-hills', name: 'Misty Hills', paymentProvider: 'RAZORPAY', bookingMode: 'ONLINE', onlinePaymentsEnabled: true }),
}));
vi.mock('@/tenant/paymentRail', () => ({
  hasOnlinePaymentRail: () => true,
  hasRazorpayRail: () => true,
  hasDirectUpiQrRail: () => false,
  isTenantNotTakingBookings: () => false,
  isTenantTrialPayAtPropertyOnly: () => false,
  NOT_TAKING_BOOKINGS_COPY: '',
  TRIAL_PAY_AT_PROPERTY_COPY: '',
}));

function show(breakdown: Record<string, number>, guests: number) {
  window.sessionStorage.setItem(
    'atlas_guest_checkout_hold',
    JSON.stringify({
      savedAt: Date.now(),
      holdListingId: 12,
      holdPropertySlug: 'misty-hills',
      holdUnitSlug: '12',
      holdTenantSlug: 'misty-hills',
      holdListingName: 'Cedar Room',
      checkIn: istInstantFromCalendarDate(new Date(2027, 5, 8)).toISOString(),
      checkOut: istInstantFromCalendarDate(new Date(2027, 5, 10)).toISOString(),
      guests,
      holdPriceBreakdown: { discountAmount: 0, convenienceFeeAmount: 0, nights: 2, currency: 'INR', ...breakdown },
    }),
  );
  return render(
    <MemoryRouter initialEntries={['/book/misty-hills/12/details']}>
      <BookingProvider>
        <Routes>
          <Route path="/book/:propertySlug/:unitSlug/details" element={<GuestDetailsPage />} />
        </Routes>
      </BookingProvider>
    </MemoryRouter>,
  );
}

/** Every money line above the total, as numbers. */
function lines(container: HTMLElement): number[] {
  return Array.from(container.querySelectorAll('.gd-price-row:not(.gd-price-total) .num')).map((n) =>
    Number(String(n.textContent).replace(/[^\d-]/g, '')),
  );
}
const total = (container: HTMLElement) => Number(String(container.querySelector('.gd-price-total .num')?.textContent).replace(/[^\d]/g, ''));
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

beforeEach(() => {
  window.sessionStorage.clear();
  window.localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({}), { status: 200 })));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('GCP-032 - checkout lines for extra guests and children', () => {
  it.each([
    ['the largest party, with a child', { baseAmount: 7000, extraGuestPortion: 2000, childChargeAmount: 500, finalAmount: 7500 }, 6, [5000, 2000, 500]],
    ['one guest with a child charge', { baseAmount: 4000, childChargeAmount: 500, finalAmount: 4500 }, 1, [4000, 500]],
    ["a server not yet sending the extra-guest part", { baseAmount: 6000, finalAmount: 6000 }, 4, [6000]],
  ])('%s: the lines add up to the total', async (_name, breakdown, guests, expected) => {
    const { container } = show(breakdown, guests);
    await settle();
    expect(lines(container)).toEqual(expected);
    expect(sum(lines(container))).toBe(total(container));
    expect(total(container)).toBe((breakdown as { finalAmount: number }).finalAmount);
  });
});
