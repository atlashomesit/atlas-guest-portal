import { buildApiUrl, getApiHeaders } from "../api/client";

export interface CheckoutRecoveryPrefill {
  recoveryToken?: string;
  intentId?: string;
  prefillToken?: string;
  name?: string;
  email?: string;
  phone?: string;
}

/**
 * GUEST-131 / BNB-120: Parse pre-filled checkout return link query parameters
 * (including ?intentId=<id>&token=<prefillToken> from BookingAbandonmentService).
 */
export function readCheckoutRecoveryPrefill(search: string): CheckoutRecoveryPrefill {
  const params = new URLSearchParams(search);
  const recoveryToken = params.get("recoveryToken")?.trim() || undefined;
  const intentId =
    params.get("intentId")?.trim() ||
    params.get("prefill")?.trim() ||
    undefined;
  const prefillToken =
    params.get("token")?.trim() ||
    params.get("prefillToken")?.trim() ||
    undefined;
  const name = params.get("guestName")?.trim() || params.get("name")?.trim() || undefined;
  const email = params.get("guestEmail")?.trim() || params.get("email")?.trim() || undefined;
  const phone = params.get("guestPhone")?.trim() || params.get("phone")?.trim() || undefined;
  return { recoveryToken, intentId, prefillToken, name, email, phone };
}

export interface BookingIntentCapturePayload {
  listingId: number;
  guestEmail: string;
  guestPhone?: string;
  checkIn?: string;
  checkOut?: string;
  tenantSlug?: string | null;
}

const SIMPLE_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * BNB-120: Keepalive POST /api/booking-intents so abandoned checkout contact details
 * persist durably to SQL BookingIntents for BookingAbandonmentHostedService recovery.
 */
export async function captureBookingIntent(
  payload: BookingIntentCapturePayload
): Promise<boolean> {
  const email = payload.guestEmail?.trim() ?? "";
  if (!payload.listingId || payload.listingId <= 0 || !SIMPLE_EMAIL_RE.test(email)) {
    return false;
  }
  try {
    const res = await fetch(buildApiUrl("/api/booking-intents"), {
      method: "POST",
      headers: {
        ...getApiHeaders(payload.tenantSlug),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        listingId: payload.listingId,
        guestEmail: email,
        ...(payload.guestPhone?.trim() ? { guestPhone: payload.guestPhone.trim() } : {}),
        ...(payload.checkIn ? { checkIn: payload.checkIn } : {}),
        ...(payload.checkOut ? { checkOut: payload.checkOut } : {}),
      }),
      keepalive: true,
    });
    return res.ok;
  } catch {
    return false;
  }
}

export interface BookingIntentPrefillData {
  checkIn?: string | null;
  checkOut?: string | null;
  guestEmail?: string | null;
  guestPhone?: string | null;
}

/**
 * BNB-120: Hydrate checkout form & stay dates from a signed recovery link
 * (?intentId=<id>&token=<prefillToken>) via GET /api/public/listings/{listingId}/booking-intents/{intentId}/prefill.
 */
export async function fetchBookingIntentPrefill(
  listingId: number,
  intentId: string | number,
  token: string,
  tenantSlug?: string | null
): Promise<BookingIntentPrefillData | null> {
  if (!listingId || listingId <= 0 || !intentId || !token.trim()) {
    return null;
  }
  try {
    const res = await fetch(
      buildApiUrl(
        `/api/public/listings/${listingId}/booking-intents/${encodeURIComponent(String(intentId))}/prefill?token=${encodeURIComponent(token.trim())}`
      ),
      {
        headers: getApiHeaders(tenantSlug),
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as BookingIntentPrefillData | null;
    return data && typeof data === "object" ? data : null;
  } catch {
    return null;
  }
}

export interface AbandonedCheckoutCapturePayload {
  listingId: number;
  checkIn?: string;
  checkOut?: string;
  guests?: number;
  name?: string;
  email?: string;
  phone?: string;
  tenantSlug?: string | null;
}

/**
 * GUEST-131 / GUEST-160: Fire-and-forget contact capture for abandoned checkout recovery.
 * Fires when at least email OR phone was entered by the guest (never holds inventory).
 */
export async function captureAbandonedCheckoutContact(
  payload: AbandonedCheckoutCapturePayload
): Promise<boolean> {
  const hasContact = Boolean(payload.email?.trim() || payload.phone?.trim());
  if (!hasContact || !payload.listingId || payload.listingId <= 0) {
    return false;
  }
  const { tenantSlug, ...body } = payload;
  try {
    const res = await fetch(buildApiUrl("/api/public/checkout/abandon-capture"), {
      method: "POST",
      headers: { ...getApiHeaders(tenantSlug), "Content-Type": "application/json" },
      body: JSON.stringify(body),
      keepalive: true,
    });
    return res.ok;
  } catch {
    return false;
  }
}
