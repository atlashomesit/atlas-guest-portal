import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { settle } from '@/test/settle';
import YourBookingPage from './YourBookingPage';
import BookingConfirmationPage from './BookingConfirmationPage';
import RebookingAssistPage from './RebookingAssistPage';
import { _resetTenantResolutionForTests } from '@/tenant/tenantResolver';

const yourBookingBase = {
  guestFirstName: 'Rohan',
  homeName: 'Coffee Ridge Cottage',
  brand: 'Malnad Stays',
  checkInDate: '2027-04-10',
  checkInTime: '14:00',
  checkOutDate: '2027-04-12',
  checkOutTime: '11:00',
  nights: 2,
  reference: 'ATL-192502',
  status: 'checked_in',
  isCancelled: false,
  statusMessage: null,
  directionsUrl: null,
  canClaimListingMismatch: true,
  hasListingMismatchClaim: false,
  receipt: {
    title: 'Payment receipt',
    note: 'This is a receipt, not a tax invoice.',
    currency: 'INR',
    total: 8000,
    amountReceived: 8000,
    balance: 0,
    paidThroughBookingSite: false,
    rows: [{ label: 'Total', value: '₹8,000' }],
    pdfPath: 'receipt.pdf',
  },
  houseRules: null,
  otherRules: null,
  cancellationPolicy: {
    policyName: 'Moderate',
    headline: 'Free cancellation',
    detail: 'Details',
    refundFreeUntilUtc: null,
    timezoneId: 'Asia/Kolkata',
  },
  agreementLine: 'You have agreed to these.',
  supportPhone: '+91 98450 01925',
};

describe('marketplace#1: Listing mismatch claim dialog -> RebookingAssistPage flow', () => {
  beforeEach(() => {
    _resetTenantResolutionForTests();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('YourBookingPage submits mismatch claim and navigates to /marketplace/rebooking-assist/{ref}?token=... showing comparable homes & refund', async () => {
    const fetchMock = vi.fn().mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/api/public/your-booking/yb-tok-1/mismatch-claim') && init?.method === 'POST') {
        return new Response(
          JSON.stringify({
            claimId: 501,
            bookingId: 192502,
            bookingRef: 'ATL-192502',
            category: 'photos_do_not_match',
            status: 'Open',
            reason: 'listing_mismatch',
            rebookingAssistToken: 'signed-mismatch-tok',
            rebookingAssistUrl: '/rebooking-assist/ATL-192502?t=signed-mismatch-tok&reason=listing_mismatch',
            marketplaceRebookingAssistUrl: '/marketplace/rebooking-assist/ATL-192502?token=signed-mismatch-tok&reason=listing_mismatch&checkIn=2027-04-10&checkOut=2027-04-12&guests=2',
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('/api/public/your-booking/yb-tok-1/pulse')) {
        return new Response(JSON.stringify({ canSubmit: false, submitted: false }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.includes('/api/public/your-booking/yb-tok-1')) {
        return new Response(JSON.stringify(yourBookingBase), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.includes('/marketplace/rebooking-assist/ATL-192502/claim')) {
        return new Response(
          JSON.stringify({ action: 'refund', bookingId: 192502, refundedAmount: 8000 }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('/marketplace/rebooking-assist/ATL-192502')) {
        return new Response(
          JSON.stringify({
            bookingRef: 'ATL-192502',
            reason: 'listing_mismatch',
            city: 'Chikmagalur',
            checkInDate: '2027-04-10',
            checkOutDate: '2027-04-12',
            guests: 2,
            capturedAmount: 8000,
            fullRefundAvailable: true,
            alternatives: [
              { id: 19252, title: 'Mist Valley Villa', city: 'Chikmagalur', pricePerNight: 4000, maxGuests: 4 },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({}), { status: 200, headers: { 'Content-Type': 'application/json' } });
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <MemoryRouter initialEntries={['/your-booking/yb-tok-1']}>
        <Routes>
          <Route path="/your-booking/:token" element={<YourBookingPage />} />
          <Route path="/marketplace/rebooking-assist/:bookingRef" element={<RebookingAssistPage />} />
        </Routes>
      </MemoryRouter>,
    );
    await settle();

    const trigger = screen.getByTestId('your-booking-mismatch-trigger');
    expect(trigger.textContent).toContain('Home badly unlike listing? Get free rebooking or full refund');
    fireEvent.click(trigger);

    expect(screen.getByTestId('your-booking-mismatch-dialog')).toBeInTheDocument();
    fireEvent.change(screen.getByTestId('your-booking-mismatch-description'), {
      target: { value: 'The cottage photos showed a pool and AC, neither exists here.' },
    });
    fireEvent.click(screen.getByTestId('your-booking-mismatch-submit'));
    await settle();

    // Landed on RebookingAssistPage via /marketplace/rebooking-assist/{ref}?token=... with mismatch copy
    const page = screen.getByTestId('rebooking-assist-page');
    expect(page.getAttribute('data-disruption-reason')).toBe('listing_mismatch');
    expect(screen.getByTestId('rebooking-assist-heading').textContent).toContain('Home unlike its listing');
    expect(screen.getByText('Mist Valley Villa')).toBeInTheDocument();
    expect(screen.getByTestId('rebooking-claim-refund')).toBeInTheDocument();

    // One-tap full refund works from the mismatch RebookingAssistPage
    fireEvent.click(screen.getByTestId('rebooking-claim-refund'));
    await settle();
    expect(screen.getByTestId('rebooking-claim-success')).toBeInTheDocument();
  });

  it('BookingConfirmationPage submits mismatch claim with ?t= token and navigates to RebookingAssistPage', async () => {
    const fetchMock = vi.fn().mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/api/guest/bookings/192502/summary')) {
        return new Response(
          JSON.stringify({
            bookingId: 192502,
            bookingRef: 'ATL-192502',
            status: 'Confirmed',
            canClaimListingMismatch: true,
            hasListingMismatchClaim: false,
            listingId: 19251,
            listingName: 'Coffee Ridge Cottage',
            propertyName: 'Malnad Estate',
            guestName: 'Rohan',
            checkinDate: 'Sat, 10 Apr 2027',
            checkoutDate: 'Mon, 12 Apr 2027',
            nights: 2,
            guestsPlanned: 2,
            currency: 'INR',
            totalAmount: 8000,
            amountReceived: 8000,
            balanceDue: 0,
            wifiVisible: false,
            propertyAddress: 'Chikmagalur',
            propertyPhone: '+919845001925',
            checkinInstructions: '',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('/api/guest/bookings/192502/mismatch-claim?t=guest-nonce-192502') && init?.method === 'POST') {
        return new Response(
          JSON.stringify({
            claimId: 502,
            bookingId: 192502,
            bookingRef: 'ATL-192502',
            category: 'unsafe_or_unclean',
            status: 'Open',
            reason: 'listing_mismatch',
            rebookingAssistToken: 'signed-confirm-tok',
            marketplaceRebookingAssistUrl: '/marketplace/rebooking-assist/ATL-192502?token=signed-confirm-tok&reason=listing_mismatch',
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('/marketplace/rebooking-assist/ATL-192502')) {
        return new Response(
          JSON.stringify({
            bookingRef: 'ATL-192502',
            reason: 'listing_mismatch',
            city: 'Chikmagalur',
            checkInDate: '2027-04-10',
            checkOutDate: '2027-04-12',
            guests: 2,
            capturedAmount: 8000,
            alternatives: [
              { id: 19252, title: 'Mist Valley Villa', city: 'Chikmagalur', pricePerNight: 4000, maxGuests: 4 },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify([]), { status: 200, headers: { 'Content-Type': 'application/json' } });
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <MemoryRouter initialEntries={['/booking/192502?t=guest-nonce-192502']}>
        <Routes>
          <Route path="/booking/:bookingId" element={<BookingConfirmationPage />} />
          <Route path="/marketplace/rebooking-assist/:bookingRef" element={<RebookingAssistPage />} />
        </Routes>
      </MemoryRouter>,
    );
    await settle();

    fireEvent.click(screen.getByTestId('confirmation-mismatch-trigger'));
    fireEvent.click(screen.getByTestId('confirmation-mismatch-cat-unsafe_or_unclean'));
    fireEvent.change(screen.getByTestId('confirmation-mismatch-description'), {
      target: { value: 'Broken door latch and unclean bathrooms on arrival.' },
    });
    fireEvent.click(screen.getByTestId('confirmation-mismatch-submit'));
    await settle();

    expect(screen.getByTestId('rebooking-assist-page')).toBeInTheDocument();
    expect(screen.getByTestId('rebooking-assist-heading').textContent).toContain('Home unlike its listing');
    expect(screen.getByText('Mist Valley Villa')).toBeInTheDocument();
  });

  it('RebookingAssistPage renders host-cancelled copy when reason=host_cancelled via ?token= link', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            bookingRef: 'BKG2027-192504',
            reason: 'host_cancelled',
            city: 'Chikmagalur',
            checkInDate: '2027-04-10',
            checkOutDate: '2027-04-12',
            guests: 2,
            capturedAmount: 8000,
            alternatives: [
              { id: 19252, title: 'Mist Valley Villa', city: 'Chikmagalur', pricePerNight: 4000, maxGuests: 4 },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      ),
    );

    render(
      <MemoryRouter initialEntries={['/marketplace/rebooking-assist/BKG2027-192504?token=signed-cancel-tok&reason=host_cancelled']}>
        <Routes>
          <Route path="/marketplace/rebooking-assist/:bookingRef" element={<RebookingAssistPage />} />
        </Routes>
      </MemoryRouter>,
    );
    await settle();

    expect(screen.getByTestId('rebooking-assist-page').getAttribute('data-disruption-reason')).toBe('host_cancelled');
    expect(screen.getByTestId('rebooking-assist-heading').textContent).toContain('Host cancelled');
    expect(screen.getByText('Mist Valley Villa')).toBeInTheDocument();
  });
});
