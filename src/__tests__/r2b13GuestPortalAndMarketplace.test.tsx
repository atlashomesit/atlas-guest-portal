import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import {
  buildMetaRewriteValues,
  buildTenantLodgingJsonLd,
  serializeSafeJsonLd,
  type TenantSiteMeta,
} from '../../functions/_lib/tenantSiteMeta';
import { buildMarketplaceMetaValues } from '../../functions/_lib/marketplaceSiteMeta';
import { onRequestGet as llmsGet } from '../../functions/llms.txt';
import { onRequestGet as availabilityGet } from '../../functions/api/public/availability';
import { onRequestGet as aiFeedGet } from '../../functions/api/public/marketplace/ai-feed.json';
import { buildMarketplaceMealBadges, MARKETPLACE_MEAL_PLAN_FILTERS } from '@/utils/amenityFilters';
import { captureAbandonedCheckoutContact } from '@/utils/abandonedCheckout';
import { CORS_ALLOWED_REQUEST_HEADERS } from '@/api/client';
import { guestAuthClient } from '@/api/guestAuthClient';
import { setMarketplaceMode, _resetTenantResolutionForTests } from '@/tenant/tenantResolver';
import RebookingAssistPage from '@/pages/RebookingAssistPage';
import BookingConfirmationPage from '@/pages/BookingConfirmationPage';
import { settle } from '@/test/settle';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('GUEST-156 & MKT-126: SSR JSON-LD, llms.txt marketplace/host proxy, and AI availability/feed proxies', () => {
  it('builds enriched LodgingBusiness JSON-LD with >=4★ rating only and escapes script breakout', () => {
    const meta: TenantSiteMeta = {
      tenantSlug: 'misty-coorg',
      propertyName: 'Misty </script> Villa',
      description: 'Coffee estate stay',
      photoUrl: 'https://cdn.example/cover.jpg',
      canonicalUrl: 'https://misty-coorg.atlastays.com/',
      address: 'Estate Rd',
      city: 'Madikeri',
      phone: '+919845001561',
      latitude: 12.42,
      longitude: 75.73,
      checkInTime: '14:00',
      checkOutTime: '11:00',
      minNightlyRate: 4500,
      maxNightlyRate: 6500,
      currency: 'INR',
      ratingValue: 4.7,
      reviewCount: 12,
      rooms: [{ id: 1, name: 'Estate Suite', maxGuests: 4, minNightlyRate: 4500 }],
    };
    const values = buildMetaRewriteValues(meta, 'https://misty-coorg.atlastays.com/');
    const jsonLd = buildTenantLodgingJsonLd(meta, values);
    expect(jsonLd['@type']).toBe('LodgingBusiness');
    expect(jsonLd.priceRange).toBe('INR 4500 - INR 6500');
    expect((jsonLd.aggregateRating as { ratingValue: number }).ratingValue).toBe(4.7);
    expect(Array.isArray(jsonLd.containsPlace)).toBe(true);

    const safe = serializeSafeJsonLd(jsonLd);
    expect(safe).not.toContain('</script>');

    // Sub-4★ review suppression invariant
    const lowRated = buildTenantLodgingJsonLd({ ...meta, ratingValue: 3.4, reviewCount: 5 }, values);
    expect(lowRated.aggregateRating).toBeUndefined();
  });

  it('builds SSR JSON-LD for marketplace home (WebSite+SearchAction) and city pages (CollectionPage)', () => {
    const home = buildMarketplaceMetaValues('/', '', 'https://atlastays.com');
    expect(home.jsonLd?.['@type']).toBe('WebSite');
    expect((home.jsonLd?.potentialAction as Record<string, unknown>)?.['@type']).toBe('SearchAction');

    const city = buildMarketplaceMetaValues('/homestays-in-goa', '', 'https://atlastays.com');
    expect(city.jsonLd?.['@type']).toBe('CollectionPage');
  });

  it('proxies /llms.txt on atlastays.com to marketplace llms.txt and /api/public/availability + ai-feed.json as JSON', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/api/public/marketplace/llms.txt')) {
        return new Response('# Atlastays Marketplace', { status: 200, headers: { 'Content-Type': 'text/plain' } });
      }
      if (url.includes('/api/public/availability')) {
        return new Response(JSON.stringify({ available: true }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      if (url.includes('/api/public/marketplace/ai-feed.json')) {
        return new Response(JSON.stringify({ schemaVersion: '1.0', items: [] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      return new Response('not found', { status: 404 });
    });

    const mktLlms = await llmsGet({
      request: new Request('https://atlastays.com/llms.txt'),
      env: { ATLAS_API_BASE_URL: 'https://api.test' },
    });
    expect(mktLlms.status).toBe(200);
    expect(await mktLlms.text()).toContain('# Atlastays Marketplace');

    const avail = await availabilityGet({
      request: new Request('https://misty-coorg.atlastays.com/api/public/availability?checkIn=2027-01-10&checkOut=2027-01-12'),
      env: { ATLAS_API_BASE_URL: 'https://api.test' },
    });
    expect(avail.status).toBe(200);
    expect(avail.headers.get('Content-Type')).toContain('application/json');
    expect(await avail.json()).toEqual({ available: true });

    const feed = await aiFeedGet({
      request: new Request('https://atlastays.com/api/public/marketplace/ai-feed.json?city=Goa'),
      env: { ATLAS_API_BASE_URL: 'https://api.test' },
    });
    expect(feed.status).toBe(200);
    expect(await feed.json()).toEqual({ schemaVersion: '1.0', items: [] });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});

describe('MKT-127: Full hospitality meal-plan badges and filter pills', () => {
  it('renders distinct badges for AP, MAP, CP, Pure Veg, and In-Villa Chef', () => {
    expect(MARKETPLACE_MEAL_PLAN_FILTERS.map((f) => f.code)).toEqual([
      'cp', 'map', 'ap', 'pure_veg', 'in_villa_chef',
    ]);

    const badges = buildMarketplaceMealBadges({
      mealPlanCodes: ['CP', 'MAP', 'AP'],
      hasHalfBoardMap: true,
      hasAllMealsAp: true,
      isPureVeg: true,
      hasInVillaChef: true,
    });
    expect(badges.map((b) => b.code)).toEqual(['ap', 'map', 'cp', 'pure_veg', 'in_villa_chef']);
  });
});

describe('GUEST-160: Abandoned checkout phone-only lead capture passes tenantSlug', () => {
  it('fires /api/public/checkout/abandon-capture for phone-only guest with tenant header', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ captured: true }), { status: 200 }),
    );
    const ok = await captureAbandonedCheckoutContact({
      listingId: 42,
      checkIn: '2027-02-01',
      checkOut: '2027-02-03',
      phone: '+919876543210',
      tenantSlug: 'wayanad-mist',
    });
    expect(ok).toBe(true);
    expect(String(fetchMock.mock.calls[0][0])).toContain('/api/public/checkout/abandon-capture');
    const headers = fetchMock.mock.calls[0][1]?.headers as Record<string, string>;
    expect(headers['X-Tenant-Slug']).toBe('wayanad-mist');
  });
});

describe('MKT-125: RebookingAssistPage fails closed without token and invokes signed lookup + /claim', () => {
  it('fails closed when ?t= is missing on /rebooking-assist/:bookingRef without calling API', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    render(
      <MemoryRouter initialEntries={['/rebooking-assist/ATL-125101']}>
        <Routes>
          <Route path="/rebooking-assist/:bookingRef" element={<RebookingAssistPage />} />
        </Routes>
      </MemoryRouter>,
    );
    await settle();
    expect(screen.getByTestId('rebooking-token-invalid')).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('loads signed alternatives and posts signed /claim when Switch to this stay is tapped', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            bookingRef: 'ATL-125101',
            city: 'Coorg',
            checkInDate: '2027-02-10',
            checkOutDate: '2027-02-12',
            guests: 2,
            originalTotal: 8000,
            capturedAmount: 8000,
            alternatives: [
              { id: 901, title: 'Coffee Estate Villa', city: 'Coorg', pricePerNight: 4000, maxGuests: 4 },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ action: 'rebook', newBookingId: 999, newBookingRef: 'ATL-999' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );

    render(
      <MemoryRouter initialEntries={['/rebooking-assist/ATL-125101?t=signed-offer-tok']}>
        <Routes>
          <Route path="/rebooking-assist/:bookingRef" element={<RebookingAssistPage />} />
        </Routes>
      </MemoryRouter>,
    );
    await settle();

    expect(String(fetchSpy.mock.calls[0][0])).toContain('/marketplace/rebooking-assist/ATL-125101?t=signed-offer-tok');
    expect(screen.getByTestId('rebooking-claim-refund')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('rebooking-claim-rebook-901'));
    await settle();

    expect(String(fetchSpy.mock.calls[1][0])).toContain('/marketplace/rebooking-assist/ATL-125101/claim?t=signed-offer-tok');
    expect(screen.getByTestId('rebooking-claim-success')).toHaveTextContent('ATL-999');
  });

  it('renders Rebooking Assist CTA on BookingConfirmationPage when booking is cancelled and rebookingAssistUrl is present', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/summary')) {
        return new Response(
          JSON.stringify({
            bookingId: 125101,
            bookingReference: 'ATL-125101',
            status: 'Cancelled',
            listingId: 10,
            listingName: 'Coorg Mist Cottage',
            propertyName: 'Coorg Mist',
            guestName: 'Aarav',
            checkinDate: '2027-02-10',
            checkoutDate: '2027-02-12',
            nights: 2,
            guestsPlanned: 2,
            currency: 'INR',
            totalAmount: 8000,
            amountReceived: 8000,
            balanceDue: 0,
            rebookingAssistToken: 'offer-1',
            rebookingAssistUrl: '/rebooking-assist/ATL-125101?t=offer-1',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify([]), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    render(
      <MemoryRouter initialEntries={['/booking/125101?t=guest-tok']}>
        <Routes>
          <Route path="/booking/:bookingId" element={<BookingConfirmationPage />} />
        </Routes>
      </MemoryRouter>,
    );
    await settle();

    const cta = screen.getByTestId('confirmation-rebooking-assist-cta') as HTMLAnchorElement;
    expect(cta).toBeInTheDocument();
    expect(cta.getAttribute('href')).toBe('/rebooking-assist/ATL-125101?t=offer-1');
  });
});

describe('MKT-129: Marketplace guest auth CORS header allowlist & platform tenant slug consistency', () => {
  it('lists X-Atlas-Surface in CORS_ALLOWED_REQUEST_HEADERS', () => {
    expect(CORS_ALLOWED_REQUEST_HEADERS).toContain('X-Atlas-Surface');
  });

  it('sends both X-Tenant-Slug: atlas and X-Atlas-Surface: marketplace on atlastays.com verifyOtp', async () => {
    setMarketplaceMode(true);
    try {
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
        new Response(
          JSON.stringify({ token: 'jwt-tok', email: 'guest@example.com', scope: 'marketplace' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );
      await guestAuthClient.verifyOtp('guest@example.com', '123456');
      const headers = fetchSpy.mock.calls[0][1]?.headers as Record<string, string>;
      expect(headers['X-Tenant-Slug']).toBe('atlas');
      expect(headers['X-Atlas-Surface']).toBe('marketplace');
    } finally {
      _resetTenantResolutionForTests();
    }
  });
});
