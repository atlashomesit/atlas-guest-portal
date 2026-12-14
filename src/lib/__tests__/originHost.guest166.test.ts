import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getCurrentOriginHost, normalizeOriginHost } from '@/lib/originHost';
import { track } from '@/lib/events';
import { createOrder } from '@/api/payment';
import { createMultiRoomOrder } from '@/api/multiRoomClient';
import { recordMarketplaceFunnelEvent, resetFunnelDedupeForTests } from '@/api/marketplaceFunnel';

describe('GUEST-166: originHost forwarding on guest funnel events and checkout API clients', () => {
  const originalLocation = window.location;

  function setHostname(hostname: string) {
    Object.defineProperty(window, 'location', {
      configurable: true,
      writable: true,
      value: {
        ...originalLocation,
        hostname,
        host: hostname,
        href: hostname ? `https://${hostname}/` : 'about:blank',
        origin: hostname ? `https://${hostname}` : 'null',
        pathname: '/',
        search: '',
      } as unknown as Location,
    });
  }

  beforeEach(() => {
    window.sessionStorage.clear();
    resetFunnelDedupeForTests();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    Object.defineProperty(window, 'location', {
      configurable: true,
      writable: true,
      value: originalLocation,
    });
    vi.restoreAllMocks();
    window.sessionStorage.clear();
    resetFunnelDedupeForTests();
  });

  it('forwards normalized originHost on POST /api/funnel-events (strips www., lowercases, strips trailing dot)', () => {
    setHostname('WWW.StayMyVilla.IN.');
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetchMock);

    track('start_checkout', 42, {
      checkIn: '2027-06-10',
      checkOut: '2027-06-12',
      tenantSlug: 'my-villa',
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain('/api/funnel-events');
    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    expect(body.originHost).toBe('staymyvilla.in');
  });

  it('omits originHost on POST /api/funnel-events when hostname is blank', () => {
    setHostname('');
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetchMock);

    track('view_listing', 88);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    expect(body).not.toHaveProperty('originHost');
  });

  it('forwards normalized originHost on POST /marketplace/events', async () => {
    setHostname('www.AtlasTays.com.');
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ recorded: 1 }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    await recordMarketplaceFunnelEvent({
      eventType: 'BookingStarted',
      listingId: 55,
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain('/marketplace/events');
    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    expect(body.originHost).toBe('atlastays.com');
  });

  it('forwards normalized originHost on createOrder (POST /api/Razorpay/order) top-level and bookingDraft', async () => {
    setHostname('WWW.HilltopStays.co.in.');
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ orderId: 'order_1' }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    await createOrder(
      {
        bookingDraft: {
          listingId: 77,
          checkinDate: '2027-07-01',
          checkoutDate: '2027-07-03',
          guests: 2,
        },
        currency: 'INR',
      },
      'idem-origin-1',
      'hilltop',
    );

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain('/api/Razorpay/order');
    const body = JSON.parse(String(init.body)) as {
      originHost?: string;
      bookingDraft?: { originHost?: string };
    };
    expect(body.originHost).toBe('hilltopstays.co.in');
    expect(body.bookingDraft?.originHost).toBe('hilltopstays.co.in');
  });

  it('forwards normalized originHost on createMultiRoomOrder (POST /api/Razorpay/multi-room-order)', async () => {
    setHostname('www.GoaHostel.in.');
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          isHoldOnly: true,
          groupReference: 'GRP-1',
          holdExpiresAtUtc: '2099-01-01T00:00:00Z',
          amount: 4000,
          currency: 'INR',
          leadBookingId: 901,
          bookingIds: [901, 902],
          rooms: [],
        }),
        { status: 200 },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    await createMultiRoomOrder(
      {
        rooms: [{ listingId: 10, guests: 2 }],
        checkinDate: '2027-07-10',
        checkoutDate: '2027-07-12',
        currency: 'INR',
        guestConsentAccepted: false,
      },
      'goa-hostel',
    );

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain('/api/Razorpay/multi-room-order');
    const body = JSON.parse(String(init.body)) as { originHost?: string };
    expect(body.originHost).toBe('goahostel.in');
  });

  it('normalizes hostnames cleanly and returns undefined on blank/SSR inputs', () => {
    expect(normalizeOriginHost('WWW.AtlasHomestays.COM.')).toBe('atlashomestays.com');
    expect(normalizeOriginHost('  www.stay.myhost.in..  ')).toBe('stay.myhost.in');
    expect(normalizeOriginHost('wwwexample.com')).toBe('wwwexample.com');
    expect(normalizeOriginHost('')).toBeUndefined();
    expect(normalizeOriginHost('   ')).toBeUndefined();
    expect(normalizeOriginHost('www.')).toBeUndefined();
    expect(normalizeOriginHost(null)).toBeUndefined();
    expect(normalizeOriginHost(undefined)).toBeUndefined();

    setHostname('WWW.CoorgMist.com.');
    expect(getCurrentOriginHost()).toBe('coorgmist.com');

    vi.stubGlobal('window', undefined);
    expect(getCurrentOriginHost()).toBeUndefined();
  });
});
