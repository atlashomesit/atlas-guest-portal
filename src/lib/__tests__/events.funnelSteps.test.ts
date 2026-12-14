import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../api/client', () => ({
  buildApiUrl: (p: string) => `https://api.test${p}`,
  getApiHeaders: (slug?: string) => ({ 'X-Tenant-Slug': slug || 'test-tenant' }),
}));

import { detectDeviceType, TerminalCheckoutOutcomeEvents, track } from '../events';

describe('TANA-099 4-step guest funnel events and mobile/desktop deviceType', () => {
  const origInnerWidth = window.innerWidth;
  const origUserAgent = navigator.userAgent;

  beforeEach(() => {
    sessionStorage.clear();
    sessionStorage.setItem('atlas_session_id', 'sess-tana099');
  });

  afterEach(() => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: origInnerWidth });
    Object.defineProperty(navigator, 'userAgent', { configurable: true, value: origUserAgent });
    vi.restoreAllMocks();
    sessionStorage.clear();
  });

  it('detects mobile when viewport < 768px or mobile UA, and desktop otherwise', () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 393 });
    Object.defineProperty(navigator, 'userAgent', { configurable: true, value: 'Mozilla/5.0 (X11; Linux x86_64)' });
    expect(detectDeviceType()).toBe('mobile');

    Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 1280 });
    Object.defineProperty(navigator, 'userAgent', { configurable: true, value: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)' });
    expect(detectDeviceType()).toBe('mobile');

    Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 1280 });
    Object.defineProperty(navigator, 'userAgent', { configurable: true, value: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' });
    expect(detectDeviceType()).toBe('desktop');
  });

  it('emits all 4 funnel stages with deviceType and zero PII, deduplicating site_visit and view_listing per session', () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 390 });
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetchMock);

    // Step 1: site_visit (deduplicated on repeat mount)
    track('site_visit');
    track('site_visit');

    // Step 2: view_listing (deduplicated per listingId, emits again for a different listing)
    track('view_listing', 101);
    track('view_listing', 101);
    track('view_listing', 102);

    // Step 3: start_checkout
    track('start_checkout', 101, { checkIn: '2027-01-10', checkOut: '2027-01-12', tenantSlug: 'coorg-mist' });

    // Step 4: payment_confirmed
    track(TerminalCheckoutOutcomeEvents.PaymentConfirmed, 101);

    expect(fetchMock).toHaveBeenCalledTimes(5);
    const payloads = fetchMock.mock.calls.map(([, init]) => JSON.parse(String(init.body)));

    expect(payloads.map((p) => p.eventName)).toEqual([
      'site_visit',
      'view_listing',
      'view_listing',
      'start_checkout',
      'payment_confirmed',
    ]);

    for (const p of payloads) {
      expect(p.deviceType).toBe('mobile');
      expect(p.sessionId).toBe('sess-tana099');
      expect(p.email).toBeUndefined();
      expect(p.phone).toBeUndefined();
      expect(p.guestName).toBeUndefined();
    }

    expect(payloads[0].listingId).toBeNull();
    expect(payloads[1].listingId).toBe(101);
    expect(payloads[2].listingId).toBe(102);
    expect(payloads[3].checkIn).toBe('2027-01-10');
    expect(payloads[4].listingId).toBe(101);
  });

  it('scopes site_visit deduplication per tenantSlug so marketplace visits never suppress tenant site_visit', () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetchMock);

    // Marketplace '/' visit (no tenantSlug -> 'default')
    track('site_visit');
    track('site_visit');

    // Navigating into tenant storefront in the same session MUST still emit tenant site_visit once
    track('site_visit', undefined, { tenantSlug: 'coorg-mist' });
    track('site_visit', undefined, { tenantSlug: 'coorg-mist' });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect((fetchMock.mock.calls[0][1]?.headers as Record<string, string>)['X-Tenant-Slug']).toBe('test-tenant');
    expect((fetchMock.mock.calls[1][1]?.headers as Record<string, string>)['X-Tenant-Slug']).toBe('coorg-mist');
  });
});
