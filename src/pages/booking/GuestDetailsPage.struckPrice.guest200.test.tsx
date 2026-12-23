/** GUEST-200: checkout shows no crossed-out price on atlastays.com; a host's own checkout is unchanged. */
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BookingProvider } from '@/contexts/BookingContext';
import { _setTenantContextForTests } from '@/tenant/tenantContext';
import { _resetTenantResolutionForTests, setMarketplaceMode } from '@/tenant/tenantResolver';
import { istInstantFromCalendarDate } from '@/utils/date';
import { settle } from '../../test/settle';
import GuestDetailsPage from './GuestDetailsPage';

vi.mock('@/lib/events', () => ({ track: vi.fn(), TerminalCheckoutOutcomeEvents: {} }));
vi.mock('@/api/checkoutInfoClient', () => ({
  fetchListingCheckoutInfo: vi.fn(async () => ({
    listingId: 637,
    hostName: 'Comfort Cove',
    hasHouseRules: false,
    bookingMode: 'ONLINE',
    onlinePaymentsAvailable: true,
  })),
}));

window.HTMLElement.prototype.scrollIntoView = vi.fn();

async function renderCheckout(discountAmount = 0) {
  window.sessionStorage.setItem(
    'atlas_guest_checkout_hold',
    JSON.stringify({
      savedAt: Date.now(),
      holdListingId: 637,
      holdPropertySlug: 'comfort-cove',
      holdUnitSlug: '450',
      holdTenantSlug: 'atlas',
      holdListingName: 'Comfort Cove',
      holdPriceBreakdown: {
        baseAmount: 8000,
        discountAmount,
        appliedPromotionLabel: 'Monsoon (25% off)',
        convenienceFeeAmount: 240,
        finalAmount: 8240 - discountAmount,
        originalNightlyRate: 6000,
        nights: 2,
        currency: 'INR',
      },
      checkIn: istInstantFromCalendarDate(new Date(2027, 9, 20)).toISOString(),
      checkOut: istInstantFromCalendarDate(new Date(2027, 9, 22)).toISOString(),
      guests: 2,
    }),
  );
  render(
    <MemoryRouter initialEntries={['/book/comfort-cove/450/details?tenant=atlas']}>
      <BookingProvider>
        <Routes>
          <Route path="/book/:propertySlug/:unitSlug/details" element={<GuestDetailsPage />} />
        </Routes>
      </BookingProvider>
    </MemoryRouter>,
  );
  await settle();
  await settle();
}

describe('GUEST-200: checkout crossed-out price', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    _resetTenantResolutionForTests();
    _setTenantContextForTests({ slug: 'atlas', name: 'Atlas Homes', bookingMode: 'ONLINE', paymentProvider: 'RAZORPAY' });
  });

  afterEach(() => {
    cleanup();
    window.sessionStorage.clear();
    _resetTenantResolutionForTests();
    vi.restoreAllMocks();
  });

  it("is shown on a host's own website", async () => {
    await renderCheckout();
    expect(screen.getByTestId('checkout-original-nightly-rate')).toHaveTextContent('6,000');
  });

  it('a promotion badge carries no percentage on atlastays.com', async () => {
    setMarketplaceMode(true);
    await renderCheckout(2000);
    expect(screen.getByTestId('price-line-base')).toHaveTextContent('Monsoon');
    expect(screen.getByTestId('price-line-base')).not.toHaveTextContent('% off');
  });

  it("a promotion badge keeps its percentage on a host's own website", async () => {
    await renderCheckout(2000);
    expect(screen.getByTestId('price-line-base')).toHaveTextContent('% off');
  });

  it('is not shown on atlastays.com', async () => {
    setMarketplaceMode(true);
    await renderCheckout();
    expect(screen.getByTestId('price-line-base')).toHaveTextContent('4,000');
    expect(screen.queryByTestId('checkout-original-nightly-rate')).toBeNull();
  });
});
