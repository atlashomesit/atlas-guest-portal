/**
 * TASK-1480 / DYN-039 / TANA-099 / GUEST-166: Conversion funnel event tracking.
 * Posts events to /api/funnel-events (anonymous, fire-and-forget).
 *
 * TASK-10087: fixed anonymous vocabulary for terminal checkout outcomes. Payloads
 * carry session/listing identifiers, deviceType ("mobile" | "desktop"), and
 * website domain (`originHost`) only — never guest PII, payment/order IDs,
 * amounts, provider data, or free-text failure reasons.
 */

import { buildApiUrl, getApiHeaders } from '../api/client';
import { getCurrentOriginHost } from './originHost';

export { getCurrentOriginHost };

const SESSION_KEY = 'atlas_session_id';
const SITE_VISIT_SENT_KEY = 'atlas_funnel_site_visit_sent';
const VIEW_LISTING_PREFIX = 'atlas_funnel_view_listing_';
const MOBILE_UA_REGEX = /Mobi|Android|iPhone|iPad|iPod|Windows Phone|webOS|BlackBerry/i;

export type FunnelDeviceType = 'mobile' | 'desktop';

function getSessionId(): string {
  let sid = sessionStorage.getItem(SESSION_KEY);
  if (!sid) {
    sid = crypto.randomUUID();
    sessionStorage.setItem(SESSION_KEY, sid);
  }
  return sid;
}

/**
 * TANA-099: Classify viewport / User-Agent into anonymous "mobile" | "desktop"
 * so GET /api/analytics/direct-funnel separates mobile vs desktop conversion across all 4 steps.
 */
export function detectDeviceType(): FunnelDeviceType {
  try {
    if (typeof window !== 'undefined' && typeof window.innerWidth === 'number' && window.innerWidth > 0 && window.innerWidth < 768) {
      return 'mobile';
    }
    if (typeof navigator !== 'undefined' && MOBILE_UA_REGEX.test(navigator.userAgent ?? '')) {
      return 'mobile';
    }
  } catch { /* ignore */ }
  return 'desktop';
}

/**
 * TASK-10087: fixed anonymous vocabulary for terminal checkout outcomes. Each
 * checkout attempt emits at most one of these; the wire values must match
 * FunnelEventsController.TerminalCheckoutOutcomeEvents server-side.
 */
export const TerminalCheckoutOutcomeEvents = {
  PaymentModalDismissed: 'payment_modal_dismissed',
  PaymentFailed: 'payment_failed',
  HoldExpiredDuringPayment: 'hold_expired_during_payment',
  ChargedUnconfirmed: 'charged_unconfirmed',
  PaymentConfirmed: 'payment_confirmed',
} as const;

export type TerminalCheckoutOutcome =
  (typeof TerminalCheckoutOutcomeEvents)[keyof typeof TerminalCheckoutOutcomeEvents];

export interface TrackFunnelEventOptions {
  checkIn?: string | null;
  checkOut?: string | null;
  tenantSlug?: string | null;
}

export function track(eventName: string, listingId?: number, options?: TrackFunnelEventOptions): void {
  try {
    const sessionId = getSessionId();

    // TANA-099: Deduplicate site_visit once per (session, tenantSlug) and view_listing once per (session, listingId)
    // so React StrictMode re-renders do not inflate counts and a marketplace '/' visit never suppresses a tenant site_visit.
    if (eventName === 'site_visit') {
      const slugScope = (options?.tenantSlug ?? '').trim().toLowerCase() || 'default';
      const key = `${SITE_VISIT_SENT_KEY}:${sessionId}:${slugScope}`;
      if (sessionStorage.getItem(key) === '1') return;
      sessionStorage.setItem(key, '1');
    } else if (eventName === 'view_listing') {
      const normalizedLid = typeof listingId === 'number' && Number.isFinite(listingId) && listingId > 0 ? String(listingId) : 'none';
      const key = `${VIEW_LISTING_PREFIX}${sessionId}:${normalizedLid}`;
      if (sessionStorage.getItem(key) === '1') return;
      sessionStorage.setItem(key, '1');
    }

    const normalizedListingId =
      typeof listingId === 'number' && Number.isFinite(listingId) && listingId > 0
        ? listingId
        : null;

    const originHost = getCurrentOriginHost();
    const payload: Record<string, unknown> = {
      eventName,
      sessionId,
      listingId: normalizedListingId,
      deviceType: detectDeviceType(),
      ...(originHost ? { originHost } : {}),
    };
    if (options?.checkIn && options?.checkOut) {
      payload.checkIn = options.checkIn;
      payload.checkOut = options.checkOut;
    }
    const url = buildApiUrl('/api/funnel-events');
    const body = JSON.stringify(payload);
    // GUEST-187: keepalive prevents browser ERR_ABORTED on route/checkout transitions
    // (fetch keepalive enforces a 64 KiB body limit; our anonymous payload is ~180 bytes).
    const useKeepalive = body.length < 60_000;
    fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getApiHeaders(options?.tenantSlug ?? undefined) },
      body,
      ...(useKeepalive ? { keepalive: true } : {}),
    }).catch(() => {
      try {
        if (useKeepalive && typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
          navigator.sendBeacon(url, new Blob([body], { type: 'application/json' }));
        }
      } catch { /* fire and forget */ }
    });
  } catch { /* ignore */ }
}
