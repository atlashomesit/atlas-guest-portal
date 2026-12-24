import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { settle } from '@/test/settle';
import HostelSocialEventsCard from '@/components/booking/HostelSocialEventsCard';
import GuestGuidebookPage from '@/pages/GuestGuidebookPage';
import ArrivalSlotPickerCard from '@/components/checkin/ArrivalSlotPickerCard';
import { applyResolvedChainBrandingToDocument, fetchResolvedChainBranding } from '@/tenant/ThemeContext';
import DaytimeEventSurchargeCard from '@/components/availability/DaytimeEventSurchargeCard';
import FindBookingPage from '@/pages/FindBookingPage';
import { ArrivalEtaLiveCard, SpecialRequestsEditorCard } from '@/components/booking/GuestPortalWave21Cards';
import CheckinVerificationBanner from '@/components/checkin/CheckinVerificationBanner';
import AtlasChat from '@/components/support-drawer/AtlasChat';
import { GuestCheckoutPaymentBadges } from '@/components/booking/GuestCheckoutPaymentBadges';
import PayLinkPage from '@/pages/PayLinkPage';
import ClientBillingPortalPage from '@/pages/ClientBillingPortalPage';
import MarketplaceHomepage from '@/pages/MarketplaceHomepage';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

afterEach(() => {
  vi.restoreAllMocks();
  document.documentElement.style.removeProperty('--brand-primary');
  document.documentElement.style.removeProperty('--cta-primary');
  delete document.documentElement.dataset.chainBrandingSource;
});

describe('Wave 4 D3 Guest Portal Suite (17 tasks)', () => {
  it('HSL-136: renders hostel social events and toggles 1-tap RSVP against live API', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.includes('/hostel-events/evt-1/rsvp') && init?.method === 'POST') {
        return jsonResponse({ eventId: 'evt-1', attending: true, rsvpCount: 4 });
      }
      if (url.includes('/hostel-events')) {
        return jsonResponse({
          items: [
            {
              id: 'evt-1',
              title: 'Rooftop Acoustic Jam',
              eventDate: '2026-12-20',
              startTimeIst: '19:00',
              location: 'Terrace',
              isRecurring: true,
              rsvpCount: 3,
              myRsvp: false,
            },
          ],
        });
      }
      return jsonResponse({});
    });

    render(<HostelSocialEventsCard token="tok-abc" />);
    await settle();
    expect(screen.getByText('Rooftop Acoustic Jam')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('hostel-event-rsvp-btn-evt-1'));
    await settle();
    expect(screen.getByTestId('hostel-event-count-evt-1').textContent).toContain('4');
    expect(fetchSpy).toHaveBeenCalledWith(
      expect.stringContaining('/api/public/your-booking/tok-abc/hostel-events/evt-1/rsvp'),
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('BNB-132: loads public non-PII Digital Welcome Book from /api/public/guide/:tenantSlug/:listingId', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      jsonResponse({
        tenantSlug: 'oak-bnb',
        listingId: 42,
        roomName: 'Cedar Attic',
        propertyName: 'Oak Tree Inn',
        wifiNetwork: 'OakWifi',
        wifiPassword: 'cedar-pass',
        checkInTime: '14:00',
        checkOutTime: '11:00',
        houseRules: 'Quiet hours after 10 PM.',
        localPins: [{ id: 'p1', name: 'Corner Bakery', note: 'Best croissants' }],
        publishedQa: [{ id: 'q1', question: 'Early breakfast?', answer: 'Yes from 7 AM.' }],
        hostContactPhone: '+91 9876543210',
      }),
    );

    render(
      <MemoryRouter initialEntries={['/guide/oak-bnb/42']}>
        <Routes>
          <Route path="/guide/:tenantSlug/:listingId" element={<GuestGuidebookPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await settle();
    expect(screen.getByTestId('guidebook-room-name')).toHaveTextContent('Cedar Attic');
    expect(screen.getByText('OakWifi')).toBeInTheDocument();
    expect(screen.getByText('Corner Bakery')).toBeInTheDocument();
    expect(screen.getByText('Early breakfast?')).toBeInTheDocument();
  });

  it('BNB-134: renders arrival slots and surfaces 409 SLOT_FULL error cleanly', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/api/bnb/arrival-slots/select')) {
        return jsonResponse(
          {
            error: 'SLOT_FULL',
            slots: [
              { slot: '14:00-15:00', capacity: 1, booked: 1, remaining: 0, isFull: true },
              { slot: '15:00-16:00', capacity: 2, booked: 0, remaining: 2, isFull: false },
            ],
          },
          409,
        );
      }
      return jsonResponse({
        enabled: true,
        slots: [
          { slot: '14:00-15:00', capacity: 1, booked: 0, remaining: 1, isFull: false },
          { slot: '15:00-16:00', capacity: 2, booked: 0, remaining: 2, isFull: false },
        ],
      });
    });

    render(<ArrivalSlotPickerCard bookingRef="ATL-55" bookingToken="tok55" checkinDate="2026-12-20" />);
    await settle();
    const firstSlot = screen.getByTestId('bnb-arrival-slot-14-00-15-00');
    fireEvent.click(firstSlot);
    await settle();
    expect(screen.getByTestId('bnb-arrival-slot-error')).toBeInTheDocument();
  });

  it('CHN-121: resolves chain branding hierarchy and applies safe CSS variables', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      jsonResponse({
        propertyId: 7,
        subBrandName: 'Heritage Collection',
        primaryColor: '#1e3a8a',
        accentColor: '#d97706',
        resolvedFrom: 'SubBrand',
      }),
    );

    const resolved = await fetchResolvedChainBranding(7);
    expect(resolved?.resolvedFrom).toBe('SubBrand');
    const cleanup = applyResolvedChainBrandingToDocument(resolved);
    expect(document.documentElement.style.getPropertyValue('--brand-primary')).toBe('#1e3a8a');
    expect(document.documentElement.dataset.chainBrandingSource).toBe('SubBrand');
    cleanup();
  });

  const dayEventPolicy = {
    allowDaytimeEvents: true,
    maxDayVisitors: 25,
    eventSurchargeInr: 7500,
    eventExtraDepositInr: 10000,
    eventTerms: null,
    includedInTotals: true,
  };

  it('CLU-157: reads the API field names, quotes on toggle and reports the amount', async () => {
    const calls: unknown[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      if (String(input).includes('/daytime-events/quote') && init?.method === 'POST') {
        calls.push(JSON.parse(String(init.body)));
        return jsonResponse({ eventSurchargeInr: 7500 });
      }
      return jsonResponse(dayEventPolicy);
    });
    const onQuoteChange = vi.fn();

    render(<DaytimeEventSurchargeCard listingId={88} baseStayTotalInr={20000} onQuoteChange={onQuoteChange} />);
    await settle();
    fireEvent.click(screen.getByTestId('cluster-daytime-event-toggle'));
    await settle();

    expect(screen.getByTestId('cluster-daytime-event-quote')).toHaveTextContent('27,500');
    expect(calls).toEqual([{ dayVisitorsCount: 10, acceptEventTerms: false }]);
    expect(onQuoteChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ enabled: true, visitorCount: 10, quote: { eventSurchargeInr: 7500 } }),
    );
  });

  it('CLU-158: until the terms are ticked the card says the event is not added, and the deposit is not part of this payment', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) =>
      jsonResponse(init?.method === 'POST' && String(input).includes('/quote')
        ? { eventSurchargeInr: 0 }
        : { ...dayEventPolicy, eventSurchargeInr: 0, eventTerms: 'Music off by 6 pm.' }));
    render(<DaytimeEventSurchargeCard listingId={88} />);
    await settle();
    fireEvent.click(screen.getByTestId('cluster-daytime-event-toggle'));
    await settle();

    expect(screen.getByTestId('cluster-daytime-event-not-added')).toHaveTextContent('not added yet');
    fireEvent.click(screen.getByRole('checkbox', { name: /accept/i }));
    await settle();
    expect(screen.queryByTestId('cluster-daytime-event-not-added')).not.toBeInTheDocument();
    expect(screen.getByText('Not part of this payment')).toBeInTheDocument();
  });

  it('CLU-157: card stays hidden when the surcharge is not part of the totals', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(jsonResponse({ ...dayEventPolicy, includedInTotals: false }));
    render(<DaytimeEventSurchargeCard listingId={88} />);
    await settle();
    expect(screen.queryByTestId('cluster-daytime-event-card')).not.toBeInTheDocument();
  });

  it('GUEST-175: Find my booking page posts to /api/public/bookings/resend-link with generic anti-enumeration status', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(jsonResponse({ sent: true }));
    render(
      <MemoryRouter>
        <FindBookingPage />
      </MemoryRouter>,
    );
    fireEvent.change(screen.getByTestId('find-booking-ref-input'), { target: { value: 'ATL-900' } });
    fireEvent.change(screen.getByTestId('find-booking-contact-input'), { target: { value: '+919876543210' } });
    fireEvent.click(screen.getByTestId('find-booking-submit'));
    await settle();
    expect(screen.getByTestId('find-booking-success')).toBeInTheDocument();
    expect(fetchSpy).toHaveBeenCalledWith(
      expect.stringContaining('/api/public/bookings/resend-link'),
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('GUEST-176 & GUEST-178: Arrival ETA chips and Special Requests editor persist via public API', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.includes('/arrival-eta') && init?.method === 'POST') {
        return jsonResponse({ etaMinutes: 30, etaLabel: '30 min' });
      }
      if (url.includes('/special-requests') && init?.method === 'PATCH') {
        return jsonResponse({ specialRequests: 'Extra pillows', arrivalNotes: 'Arriving late' });
      }
      return jsonResponse({});
    });

    const todayIso = new Date().toISOString().slice(0, 10);
    render(
      <>
        <ArrivalEtaLiveCard bookingRef="ATL-76" bookingToken="t76" checkinDate={todayIso} />
        <SpecialRequestsEditorCard bookingRef="ATL-76" bookingToken="t76" />
      </>,
    );

    fireEvent.click(screen.getByTestId('arrival-eta-chip-30m'));
    await settle();
    expect(screen.getByTestId('arrival-eta-confirmed')).toBeInTheDocument();

    fireEvent.change(screen.getByTestId('special-requests-input'), { target: { value: 'Extra pillows' } });
    fireEvent.click(screen.getByTestId('special-requests-save'));
    await settle();
    expect(screen.getByTestId('special-requests-saved')).toBeInTheDocument();
    expect(fetchSpy).toHaveBeenCalledWith(
      expect.stringContaining('/special-requests'),
      expect.objectContaining({ method: 'PATCH' }),
    );
  });

  it('GUEST-177 & GUEST-180: CheckinVerificationBanner fires /start and branches skip_verified_repeat vs id_and_selfie', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(jsonResponse({ started: true }));

    const { rerender } = render(
      <CheckinVerificationBanner
        bookingRef="ATL-177"
        bookingToken="t177"
        verificationDepth="skip_verified_repeat"
        skipIdForVerifiedRepeatGuest
        currentStepIndex={1}
        totalSteps={4}
      />,
    );
    expect(screen.getByTestId('checkin-repeat-guest-skip-banner')).toBeInTheDocument();
    await settle();
    expect(fetchSpy).toHaveBeenCalledWith(
      expect.stringContaining('/api/public/checkin/ATL-177/start'),
      expect.objectContaining({ method: 'POST' }),
    );

    rerender(
      <CheckinVerificationBanner
        bookingRef="ATL-177"
        bookingToken="t177"
        verificationDepth="id_and_selfie"
        requiresSelfie
        currentStepIndex={2}
        totalSteps={4}
        onSelfieSelected={vi.fn()}
      />,
    );
    expect(screen.getByTestId('checkin-selfie-required-banner')).toBeInTheDocument();
    expect(screen.getByTestId('checkin-selfie-input')).toBeInTheDocument();
  });

  it('MKT-137 & MKT-139: renders New on atlastays badge and honest scarcity ONLY when dates are selected and openUnitsForDates is 1 or 2', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/marketplace/listings')) {
        return jsonResponse({
          total: 2,
          items: [
            {
              id: 501,
              tenantSlug: 'goa-villa',
              tenantName: 'Goa Villa',
              title: 'Fresh Sunset Villa',
              city: 'Goa',
              pricePerNight: 5500,
              maxGuests: 4,
              slug: 'fresh-sunset-villa',
              isNewListing: true,
              openUnitsForDates: 1,
            },
            {
              id: 502,
              tenantSlug: 'goa-villa',
              tenantName: 'Goa Villa',
              title: 'Plentiful Resort',
              city: 'Goa',
              pricePerNight: 4200,
              maxGuests: 2,
              slug: 'plentiful-resort',
              isNewListing: false,
              openUnitsForDates: 5,
            },
          ],
        });
      }
      return jsonResponse({ items: [] });
    });

    // Undated search: New badge shows, scarcity MUST NOT show
    const { unmount } = render(
      <MemoryRouter initialEntries={['/']}>
        <MarketplaceHomepage />
      </MemoryRouter>,
    );
    await settle();
    await settle();
    expect(screen.getByTestId('marketplace-new-listing-badge-501')).toBeInTheDocument();
    expect(screen.queryByTestId('marketplace-honest-scarcity-badge-501')).not.toBeInTheDocument();
    expect(screen.getByTestId('marketplace-pill-new-on-atlastays')).toBeInTheDocument();
    unmount();

    // Dated search: scarcity shows for 1 open unit (501), NOT for 5 open units (502)
    render(
      <MemoryRouter initialEntries={['/?checkIn=2026-12-20&checkOut=2026-12-22']}>
        <MarketplaceHomepage />
      </MemoryRouter>,
    );
    await settle();
    await settle();
    expect(screen.getByTestId('marketplace-honest-scarcity-badge-501')).toBeInTheDocument();
    expect(screen.queryByTestId('marketplace-honest-scarcity-badge-502')).not.toBeInTheDocument();
  });

  it('AGT-1144 & AGT-1148: inline date picker submits structured dates & WhatsApp handoff surfaces web_ref URL', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/api/public/chat/whatsapp-handoff')) {
        return jsonResponse({
          token: 'web_abc123',
          whatsappUrl: 'https://wa.me/919876543210?text=Hi%20web_ref%3Aweb_abc123',
        });
      }
      return jsonResponse({
        reply: 'Ocean Suite is available for ₹8,000 total.',
        source: 'live_quote',
        needsDatePicker: false,
      });
    });

    render(<AtlasChat listingId="12" onBack={vi.fn()} />);
    fireEvent.click(screen.getByTestId('chat-pick-dates-toggle'));
    fireEvent.change(screen.getByTestId('chat-picker-checkin'), { target: { value: '2026-12-24' } });
    fireEvent.change(screen.getByTestId('chat-picker-checkout'), { target: { value: '2026-12-26' } });
    fireEvent.change(screen.getByTestId('chat-picker-guests'), { target: { value: '3' } });
    fireEvent.click(screen.getByTestId('chat-picker-submit'));

    await settle();
    expect(screen.getByText(/Ocean Suite is available/)).toBeInTheDocument();
    const chatCall = fetchSpy.mock.calls.find(([u]) => String(u).endsWith('/api/public/chat'));
    expect(chatCall).toBeTruthy();
    const body = JSON.parse(String((chatCall![1] as RequestInit).body));
    expect(body.checkInDate).toBe('2026-12-24');
    expect(body.checkOutDate).toBe('2026-12-26');
    expect(body.guestCount).toBe(3);

    fireEvent.click(screen.getByTestId('chat-continue-whatsapp-btn'));
    await settle();
    const link = screen.getByTestId('chat-whatsapp-handoff-link');
    expect(link).toHaveAttribute('href', expect.stringContaining('web_ref'));
  });

  it('PAY-1135: orders payment rails per property and marks default rail Recommended', () => {
    render(
      <GuestCheckoutPaymentBadges
        paymentMethodOrder={['card', 'upi_intent', 'netbanking']}
        defaultPaymentMethod="card"
      />,
    );
    const items = screen.getAllByRole('listitem');
    expect(items[0]).toHaveAttribute('data-testid', 'payment-rail-card');
    expect(items[0]).toHaveAttribute('data-default-rail', 'true');
    expect(items[1]).toHaveAttribute('data-testid', 'payment-rail-upi_intent');
  });

  it('PAY-1139: shows post-payment redirect countdown ONLY for safe URLs when paid and rejects javascript: URLs', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      jsonResponse({
        bookingId: 91,
        propertyName: 'Hill Lodge',
        listingName: 'Pine Room',
        checkIn: '2026-12-20',
        checkOut: '2026-12-22',
        nights: 2,
        guestFirstName: 'Asha',
        hostName: 'Hill Lodge',
        amountDueInr: 0,
        currency: 'INR',
        mode: 'RAZORPAY',
        alreadyPaid: true,
        postPaymentRedirectUrl: 'https://stay.example.com/welcome',
      }),
    );

    const { unmount } = render(
      <MemoryRouter initialEntries={['/pay/safe-tok']}>
        <Routes>
          <Route path="/pay/:token" element={<PayLinkPage />} />
        </Routes>
      </MemoryRouter>,
    );
    await settle();
    expect(screen.getByTestId('pay-link-post-redirect-panel')).toBeInTheDocument();
    expect(screen.getByTestId('pay-link-redirect-now')).toHaveAttribute('href', 'https://stay.example.com/welcome');
    fireEvent.click(screen.getByTestId('pay-link-redirect-stay'));
    unmount();

    // Unsafe javascript: scheme MUST be blocked
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      jsonResponse({
        bookingId: 92,
        propertyName: 'Hill Lodge',
        listingName: 'Pine Room',
        checkIn: '2026-12-20',
        checkOut: '2026-12-22',
        nights: 2,
        guestFirstName: 'Asha',
        hostName: 'Hill Lodge',
        amountDueInr: 0,
        currency: 'INR',
        mode: 'RAZORPAY',
        alreadyPaid: true,
        postPaymentRedirectUrl: 'javascript:alert(1)',
      }),
    );

    render(
      <MemoryRouter initialEntries={['/pay/bad-tok']}>
        <Routes>
          <Route path="/pay/:token" element={<PayLinkPage />} />
        </Routes>
      </MemoryRouter>,
    );
    await settle();
    expect(screen.getByTestId('pay-link-paid')).toBeInTheDocument();
    expect(screen.queryByTestId('pay-link-post-redirect-panel')).not.toBeInTheDocument();
  });

  it('BILL-218: renders B2B Client Billing Portal invoices, credit notes, receipts and invalid state', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      jsonResponse({
        partyName: 'Acme Corp Travel',
        partyGstin: '29ABCDE1234F1Z5',
        hostBrandName: 'Grand Hotel',
        currency: 'INR',
        openBalanceInr: 12000,
        creditLimitInr: 50000,
        expiresAtUtc: '2027-01-01T00:00:00Z',
        invoices: [
          {
            id: 401,
            invoiceNumber: 'INV-2026-001',
            propertyName: 'Grand Hotel',
            listingName: 'Exec Suite',
            checkinDate: '2026-12-10',
            checkoutDate: '2026-12-12',
            baseAmountInr: 10000,
            gstAmountInr: 2000,
            totalAmountInr: 12000,
            issuedAtUtc: '2026-12-12T00:00:00Z',
            status: 'generated',
            pdfPath: '/api/public/client-billing/tok-bill/invoices/401/pdf',
          },
        ],
        creditNotes: [
          {
            id: 601,
            creditNoteNumber: 'CN-2026-001',
            totalAmountInr: 1000,
            reason: 'Rate adjustment',
            issuedAtUtc: '2026-12-12T00:00:00Z',
            status: 'issued',
          },
        ],
        receipts: [
          {
            id: 'pay-1',
            receivedAtUtc: '2026-12-12T00:00:00Z',
            amountInr: 5000,
            method: 'NEFT',
            reference: 'UTR12345',
          },
        ],
      }),
    );

    const { unmount } = render(
      <MemoryRouter initialEntries={['/client-billing/tok-bill']}>
        <Routes>
          <Route path="/client-billing/:token" element={<ClientBillingPortalPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await settle();
    expect(screen.getByTestId('client-billing-party-name')).toHaveTextContent('Acme Corp Travel');
    expect(screen.getByTestId('client-billing-invoice-401')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('client-billing-tab-credit-notes'));
    expect(screen.getByText('CN-2026-001')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('client-billing-tab-receipts'));
    expect(screen.getByText('UTR12345')).toBeInTheDocument();
    unmount();

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(jsonResponse({ error: 'INVALID_PORTAL_TOKEN' }, 404));
    render(
      <MemoryRouter initialEntries={['/client-billing/revoked']}>
        <Routes>
          <Route path="/client-billing/:token" element={<ClientBillingPortalPage />} />
        </Routes>
      </MemoryRouter>,
    );
    await settle();
    expect(screen.getByTestId('client-billing-invalid')).toBeInTheDocument();
  });
});
