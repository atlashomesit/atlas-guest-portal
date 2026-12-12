/**
 * @vitest-environment jsdom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  COOKIE_CONSENT_STORAGE_KEY,
  resetCookieConsent,
  setCookieConsent,
} from '../cookieConsent';
import {
  initMetaPixel,
  isMetaPixelTrackingActive,
  resetMetaPixelForTests,
  sanitizeMetaPixelId,
  trackMetaInitiateCheckout,
  trackMetaPageView,
  trackMetaPurchase,
  trackMetaViewContent,
} from '../metaPixel';

describe('metaPixel DPDP cookie-consent gate (MKTG-127 / CFB-061)', () => {
  beforeEach(() => {
    window.localStorage.clear();
    resetMetaPixelForTests();
  });

  afterEach(() => {
    resetMetaPixelForTests();
    window.localStorage.clear();
  });

  it('validates 10-20 digit Meta Pixel IDs and rejects XSS or malformed strings', () => {
    expect(sanitizeMetaPixelId('123456789012345')).toBe('123456789012345');
    expect(sanitizeMetaPixelId('  9876543210  ')).toBe('9876543210');
    expect(sanitizeMetaPixelId('12345')).toBeNull();
    expect(sanitizeMetaPixelId('<script>alert(1)</script>')).toBeNull();
    expect(sanitizeMetaPixelId('G-ABCD1234')).toBeNull();
    expect(sanitizeMetaPixelId(null)).toBeNull();
  });

  it('never injects fbevents.js or fires fbq when cookie consent is missing or rejected', () => {
    expect(window.localStorage.getItem(COOKIE_CONSENT_STORAGE_KEY)).toBeNull();

    const started = initMetaPixel('123456789012345');
    expect(started).toBe(false);
    expect(document.getElementById('atlas-meta-pixel-js')).toBeNull();
    expect(window.fbq).toBeUndefined();

    expect(trackMetaPageView()).toBe(false);
    expect(trackMetaViewContent({ listingId: 101, value: 4500 })).toBe(false);
    expect(trackMetaInitiateCheckout({ listingId: 101, value: 9000 })).toBe(false);
    expect(trackMetaPurchase({ bookingId: 7788, listingId: 101, value: 9000 })).toBe(false);
    expect(document.getElementById('atlas-meta-pixel-js')).toBeNull();

    // Explicitly rejected cookies also keep Pixel 100% off
    setCookieConsent('rejected');
    expect(isMetaPixelTrackingActive()).toBe(false);
    expect(document.getElementById('atlas-meta-pixel-js')).toBeNull();
    expect(window.fbq).toBeUndefined();
  });

  it('initializes immediately upon accepting cookies, emits zero-PII ViewContent/InitiateCheckout/Purchase with CAPI booking eventID, and halts on withdrawal', () => {
    initMetaPixel('123456789012345');
    expect(document.getElementById('atlas-meta-pixel-js')).toBeNull();

    // Accept DPDP cookie banner -> atlas:cookie-consent-changed fires
    setCookieConsent('accepted');

    const script = document.getElementById('atlas-meta-pixel-js') as HTMLScriptElement | null;
    expect(script).not.toBeNull();
    expect(script?.src).toBe('https://connect.facebook.net/en_US/fbevents.js');
    expect(isMetaPixelTrackingActive()).toBe(true);

    const spy = vi.fn();
    window.fbq = spy as unknown as typeof window.fbq;

    expect(trackMetaViewContent({ listingId: 404, value: 5200, currency: 'INR' })).toBe(true);
    expect(spy).toHaveBeenCalledWith('track', 'ViewContent', {
      content_ids: ['404'],
      content_type: 'product',
      value: 5200,
      currency: 'INR',
    });

    expect(trackMetaInitiateCheckout({ listingId: 404, value: 10400, currency: 'INR' })).toBe(true);
    expect(spy).toHaveBeenCalledWith('track', 'InitiateCheckout', {
      content_ids: ['404'],
      content_type: 'product',
      value: 10400,
      currency: 'INR',
    });

    expect(trackMetaPurchase({ bookingId: 99123, listingId: 404, value: 10400, currency: 'INR' })).toBe(true);
    expect(spy).toHaveBeenCalledWith(
      'track',
      'Purchase',
      {
        content_ids: ['404'],
        content_type: 'product',
        value: 10400,
        currency: 'INR',
      },
      { eventID: 'booking-99123' },
    );

    // Duplicate Purchase for same bookingId is suppressed client-side
    expect(trackMetaPurchase({ bookingId: 99123, listingId: 404, value: 10400, currency: 'INR' })).toBe(false);

    // Withdraw consent -> revokes immediately and blocks subsequent events
    resetCookieConsent();
    expect(spy).toHaveBeenCalledWith('consent', 'revoke');
    expect(isMetaPixelTrackingActive()).toBe(false);

    spy.mockClear();
    expect(trackMetaViewContent({ listingId: 404, value: 5200 })).toBe(false);
    expect(trackMetaPurchase({ bookingId: 99124, listingId: 404, value: 5200 })).toBe(false);
    expect(spy).not.toHaveBeenCalled();
  });
});
