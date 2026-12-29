import { buildApiUrl, getApiHeaders } from '@/api/client';
import { toSafeHttpsUrl } from '@/utils/safeUrl';

/**
 * GUEST-028 (founder ruling 2026-10-19): tell Atlas what Razorpay said when a payment failed in the checkout window, and which website the
 * checkout ran on. Razorpay's own webhook only reaches Atlas when the host's dashboard sends it, so this report (authorised by the booking's
 * own guest-link token, like abandon-checkout) is the one that proves a "Business - Website Mismatch" refusal.
 */
export interface PaymentFailureDetails {
  code?: string | null;
  description?: string | null;
  source?: string | null;
  step?: string | null;
  reason?: string | null;
  method?: string | null;
  orderId?: string | null;
  paymentId?: string | null;
}

/** The shape of Razorpay's `payment.failed` event (all of it optional: it is third-party data, never trusted). */
export interface RazorpayFailedEvent {
  error?: {
    code?: unknown;
    description?: unknown;
    source?: unknown;
    step?: unknown;
    reason?: unknown;
    metadata?: { order_id?: unknown; payment_id?: unknown };
  };
}

/** Razorpay's event, flattened to plain strings (anything that is not a string is dropped). */
export function failureDetailsFromRazorpayEvent(event: unknown): PaymentFailureDetails {
  const err = (event as RazorpayFailedEvent | null | undefined)?.error;
  const s = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);
  return {
    code: s(err?.code),
    description: s(err?.description),
    source: s(err?.source),
    step: s(err?.step),
    reason: s(err?.reason),
    orderId: s(err?.metadata?.order_id),
    paymentId: s(err?.metadata?.payment_id),
  };
}

/**
 * PAY-1168: Strict open-redirect guard for hosted Razorpay fallback links.
 * Allows ONLY `https:` URLs whose hostname is `rzp.io`, `razorpay.com`, or `*.razorpay.com` (e.g. `pages.razorpay.com`).
 */
export function toSafeRazorpayHostedUrl(raw: string | null | undefined): string | null {
  const safe = toSafeHttpsUrl(raw);
  if (!safe) return null;
  try {
    const parsed = new URL(safe);
    if (parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    const host = parsed.hostname.toLowerCase();
    if (host === 'rzp.io' || host === 'razorpay.com' || host.endsWith('.razorpay.com')) {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function buildFailureTelemetryBody(
  failure: PaymentFailureDetails,
  extras?: Record<string, unknown>,
): Record<string, unknown> {
  return {
    razorpayOrderId: failure.orderId ?? null,
    razorpayPaymentId: failure.paymentId ?? null,
    errorCode: failure.code ?? null,
    errorDescription: failure.description ?? null,
    errorSource: failure.source ?? null,
    errorStep: failure.step ?? null,
    errorReason: failure.reason ?? null,
    method: failure.method ?? null,
    websiteHost: typeof window !== 'undefined' ? window.location.host : null,
    ...(extras ?? {}),
  };
}

/** Fire-and-forget: a failed report must never disturb the guest, who is looking at "Payment didn't go through". */
export function reportPaymentFailure(
  bookingId: number | string | null | undefined,
  token: string | null | undefined,
  tenantSlug: string | null | undefined,
  failure: PaymentFailureDetails,
): void {
  const id = Number(bookingId);
  const t = typeof token === 'string' ? token.trim() : '';
  if (!Number.isFinite(id) || id <= 0 || !t) return;
  try {
    const url = buildApiUrl(`/api/guest/bookings/${id}/payment-failure?t=${encodeURIComponent(t)}`);
    void fetch(url, {
      method: 'POST',
      headers: { ...getApiHeaders(tenantSlug), 'Content-Type': 'application/json' },
      keepalive: true,
      body: JSON.stringify(buildFailureTelemetryBody(failure)),
    }).catch(() => { /* fire-and-forget */ });
  } catch {
    /* fire-and-forget */
  }
}

/** PAY-1169: Fire-and-forget `payment.failed` / init failure telemetry for `/pay/:token` pay-link checkout. */
export function reportPayLinkPaymentFailure(
  payLinkToken: string | null | undefined,
  tenantSlug: string | null | undefined,
  failure: PaymentFailureDetails,
): void {
  const t = typeof payLinkToken === 'string' ? payLinkToken.trim() : '';
  if (!t) return;
  try {
    const url = buildApiUrl(`/api/guest/payments/link/${encodeURIComponent(t)}/payment-failure`);
    void fetch(url, {
      method: 'POST',
      headers: { ...getApiHeaders(tenantSlug), 'Content-Type': 'application/json' },
      keepalive: true,
      body: JSON.stringify(buildFailureTelemetryBody(failure)),
    }).catch(() => { /* fire-and-forget */ });
  } catch {
    /* fire-and-forget */
  }
}

/** PAY-1169: Fire-and-forget `payment.failed` telemetry for non-booking Razorpay surfaces (gift certificates, QR pay-now, etc.). */
export function reportOrderPaymentFailure(
  tenantSlug: string | null | undefined,
  surface: string,
  failure: PaymentFailureDetails,
): void {
  const cleanSurface = typeof surface === 'string' && surface.trim() ? surface.trim() : 'checkout';
  try {
    const url = buildApiUrl('/api/Razorpay/checkout-failure');
    void fetch(url, {
      method: 'POST',
      headers: { ...getApiHeaders(tenantSlug), 'Content-Type': 'application/json' },
      keepalive: true,
      body: JSON.stringify(buildFailureTelemetryBody(failure, { surface: cleanSurface })),
    }).catch(() => { /* fire-and-forget */ });
  } catch {
    /* fire-and-forget */
  }
}

export interface HostedPaymentFallbackRequest {
  bookingId: number | string | null | undefined;
  bookingToken?: string | null;
  holdToken?: string | null;
  tenantSlug?: string | null;
  failure?: PaymentFailureDetails | null;
}

export interface HostedPaymentFallbackResult {
  paymentUrl: string;
  paymentLinkId?: string | null;
}

/**
 * PAY-1168: Requests a Razorpay hosted payment link (`rzp.io` / `*.razorpay.com`) when in-page Checkout
 * is refused for domain/website mismatch or fails to open. Always fails safe (returns `null`) and strictly
 * validates the returned URL against Razorpay hostnames to make open redirects impossible.
 */
export async function requestHostedPaymentFallback(
  params: HostedPaymentFallbackRequest,
): Promise<HostedPaymentFallbackResult | null> {
  const id = Number(params.bookingId);
  if (!Number.isFinite(id) || id <= 0) return null;
  const bookingToken = typeof params.bookingToken === 'string' ? params.bookingToken.trim() : '';
  const holdToken = typeof params.holdToken === 'string' ? params.holdToken.trim() : '';
  try {
    const path = bookingToken
      ? `/api/Razorpay/hosted-fallback?t=${encodeURIComponent(bookingToken)}`
      : '/api/Razorpay/hosted-fallback';
    const res = await fetch(buildApiUrl(path), {
      method: 'POST',
      headers: { ...getApiHeaders(params.tenantSlug), 'Content-Type': 'application/json' },
      body: JSON.stringify({
        bookingId: id,
        bookingToken: bookingToken || null,
        holdToken: holdToken || null,
        websiteHost: typeof window !== 'undefined' ? window.location.host : null,
        errorCode: params.failure?.code ?? null,
        errorReason: params.failure?.reason ?? null,
        errorDescription: params.failure?.description ?? null,
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json().catch(() => null)) as {
      paymentUrl?: unknown;
      paymentLinkId?: unknown;
    } | null;
    const safeUrl = toSafeRazorpayHostedUrl(typeof data?.paymentUrl === 'string' ? data.paymentUrl : null);
    if (!safeUrl) return null;
    return {
      paymentUrl: safeUrl,
      paymentLinkId: typeof data?.paymentLinkId === 'string' && data.paymentLinkId.trim() ? data.paymentLinkId.trim() : null,
    };
  } catch {
    return null;
  }
}
