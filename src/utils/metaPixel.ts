/**
 * MKTG-127 / CFB-061: DPDP cookie-consent-gated Meta Pixel loader and event tracker.
 *
 * Strict privacy & compliance invariants:
 *  1. NEVER injects `fbevents.js` or calls `window.fbq()` unless `hasAcceptedCookies() === true`.
 *  2. Listens to `atlas:cookie-consent-changed`:
 *     - Accepting initializes `fbq('init', pixelId)` and starts tracking immediately.
 *     - Rejecting or withdrawing (`resetCookieConsent()`) calls `fbq('consent', 'revoke')` and halts all calls.
 *  3. Emits zero PII in `PageView`, `ViewContent`, `InitiateCheckout`, and `Purchase`
 *     (`Purchase` carries `{ eventID: "booking-<id>" }` matching server CAPI deduplication).
 */
import { hasAcceptedCookies } from './cookieConsent';

type FbqFn = ((...args: unknown[]) => void) & {
  callMethod?: (...args: unknown[]) => void;
  queue?: unknown[][];
  push?: (...args: unknown[]) => unknown;
  loaded?: boolean;
  version?: string;
};

declare global {
  interface Window {
    fbq?: FbqFn;
    _fbq?: FbqFn;
  }
}

const META_PIXEL_SCRIPT_ID = 'atlas-meta-pixel-js';
const META_PIXEL_SCRIPT_SRC = 'https://connect.facebook.net/en_US/fbevents.js';

let configuredPixelId: string | null = null;
let initializedPixelId: string | null = null;
let consentRevoked = false;
let consentListenerBound = false;
let consentListenerFn: (() => void) | null = null;
const firedPurchaseEventIds = new Set<string>();

/**
 * Validates a host-entered Meta Pixel ID (strictly 10–20 ASCII digits).
 * Rejects any script tags, quotes, letters, or malformed values to `null`.
 */
export function sanitizeMetaPixelId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return /^\d{10,20}$/.test(trimmed) ? trimmed : null;
}

function ensureFbqStubAndScript(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;

  if (!window.fbq) {
    const queue: unknown[][] = [];
    const stub = function fbq(...args: unknown[]) {
      if (stub.callMethod) {
        stub.callMethod(...args);
      } else {
        queue.push(args);
      }
    } as FbqFn;
    stub.queue = queue;
    stub.push = stub;
    stub.loaded = true;
    stub.version = '2.0';
    window.fbq = stub;
    if (!window._fbq) {
      window._fbq = stub;
    }
  }

  if (!document.getElementById(META_PIXEL_SCRIPT_ID)) {
    const script = document.createElement('script');
    script.async = true;
    script.src = META_PIXEL_SCRIPT_SRC;
    script.id = META_PIXEL_SCRIPT_ID;
    document.head.appendChild(script);
  }

  return true;
}

function activatePixelIfConsented(): boolean {
  if (!configuredPixelId) return false;
  if (!hasAcceptedCookies()) return false;
  if (!ensureFbqStubAndScript()) return false;

  if (consentRevoked) {
    window.fbq?.('consent', 'grant');
    consentRevoked = false;
  }

  if (initializedPixelId !== configuredPixelId) {
    window.fbq?.('consent', 'grant');
    window.fbq?.('init', configuredPixelId);
    initializedPixelId = configuredPixelId;
    window.fbq?.('track', 'PageView');
  }

  return true;
}

function handleConsentChanged(resolvePixelId?: () => unknown): void {
  if (resolvePixelId) {
    const next = sanitizeMetaPixelId(resolvePixelId());
    if (next) configuredPixelId = next;
  }

  if (hasAcceptedCookies()) {
    activatePixelIfConsented();
    return;
  }

  // Consent missing, rejected, or withdrawn: revoke immediately if fbq was ever loaded and halt tracking.
  if (initializedPixelId && typeof window !== 'undefined' && typeof window.fbq === 'function') {
    window.fbq('consent', 'revoke');
  }
  consentRevoked = true;
}

export function bindMetaPixelConsentListener(resolvePixelId?: () => unknown): void {
  if (typeof window === 'undefined' || consentListenerBound) return;
  consentListenerFn = () => handleConsentChanged(resolvePixelId);
  window.addEventListener('atlas:cookie-consent-changed', consentListenerFn);
  consentListenerBound = true;
}

/**
 * Configures the tenant's Meta Pixel ID and binds the DPDP cookie-consent listener.
 * Does NOT inject `fbevents.js` or call `fbq` unless `hasAcceptedCookies() === true`.
 */
export function initMetaPixel(rawPixelId: unknown): boolean {
  const sanitized = sanitizeMetaPixelId(rawPixelId);
  configuredPixelId = sanitized;
  bindMetaPixelConsentListener();
  if (!sanitized) return false;
  if (!hasAcceptedCookies()) return false;
  return activatePixelIfConsented();
}

export function isMetaPixelTrackingActive(): boolean {
  return Boolean(
    configuredPixelId &&
      initializedPixelId === configuredPixelId &&
      !consentRevoked &&
      hasAcceptedCookies() &&
      typeof window !== 'undefined' &&
      typeof window.fbq === 'function',
  );
}

export function trackMetaPageView(): boolean {
  if (!hasAcceptedCookies()) return false;
  if (!initializedPixelId && configuredPixelId) {
    // Activate and emit initial PageView cleanly
    return activatePixelIfConsented();
  }
  if (!isMetaPixelTrackingActive()) return false;
  window.fbq?.('track', 'PageView');
  return true;
}

export function trackMetaViewContent(args: {
  listingId: string | number;
  value?: number;
  currency?: string;
}): boolean {
  if (!hasAcceptedCookies()) return false;
  if (!initializedPixelId && configuredPixelId) {
    activatePixelIfConsented();
  }
  if (!isMetaPixelTrackingActive()) return false;
  const idStr = String(args.listingId ?? '').trim();
  if (!idStr) return false;

  const payload: Record<string, unknown> = {
    content_ids: [idStr],
    content_type: 'product',
  };
  if (typeof args.value === 'number' && Number.isFinite(args.value) && args.value > 0) {
    payload.value = Math.round(args.value * 100) / 100;
    payload.currency = (args.currency || 'INR').toUpperCase();
  }
  window.fbq?.('track', 'ViewContent', payload);
  return true;
}

export function trackMetaInitiateCheckout(args?: {
  listingId?: string | number | null;
  value?: number;
  currency?: string;
}): boolean {
  if (!hasAcceptedCookies()) return false;
  if (!initializedPixelId && configuredPixelId) {
    activatePixelIfConsented();
  }
  if (!isMetaPixelTrackingActive()) return false;

  const payload: Record<string, unknown> = {};
  if (args?.listingId != null && String(args.listingId).trim().length > 0) {
    payload.content_ids = [String(args.listingId).trim()];
    payload.content_type = 'product';
  }
  if (typeof args?.value === 'number' && Number.isFinite(args.value) && args.value > 0) {
    payload.value = Math.round(args.value * 100) / 100;
    payload.currency = (args.currency || 'INR').toUpperCase();
  }
  window.fbq?.('track', 'InitiateCheckout', payload);
  return true;
}

export function trackMetaPurchase(args: {
  bookingId: string | number;
  listingId?: string | number | null;
  value?: number;
  currency?: string;
}): boolean {
  if (!hasAcceptedCookies()) return false;
  if (!initializedPixelId && configuredPixelId) {
    activatePixelIfConsented();
  }
  if (!isMetaPixelTrackingActive()) return false;

  const cleanBookingId = String(args.bookingId ?? '').trim();
  if (!cleanBookingId) return false;
  const eventID = `booking-${cleanBookingId}`;
  if (firedPurchaseEventIds.has(eventID)) return false;
  firedPurchaseEventIds.add(eventID);

  const payload: Record<string, unknown> = {
    value: typeof args.value === 'number' && Number.isFinite(args.value) && args.value >= 0
      ? Math.round(args.value * 100) / 100
      : 0,
    currency: (args.currency || 'INR').toUpperCase(),
  };
  if (args.listingId != null && String(args.listingId).trim().length > 0) {
    payload.content_ids = [String(args.listingId).trim()];
    payload.content_type = 'product';
  }

  window.fbq?.('track', 'Purchase', payload, { eventID });
  return true;
}

export function resetMetaPixelForTests(): void {
  if (typeof window !== 'undefined' && consentListenerFn) {
    window.removeEventListener('atlas:cookie-consent-changed', consentListenerFn);
  }
  if (typeof document !== 'undefined') {
    document.getElementById(META_PIXEL_SCRIPT_ID)?.remove();
  }
  if (typeof window !== 'undefined') {
    delete window.fbq;
    delete window._fbq;
  }
  configuredPixelId = null;
  initializedPixelId = null;
  consentRevoked = false;
  consentListenerBound = false;
  consentListenerFn = null;
  firedPurchaseEventIds.clear();
}
