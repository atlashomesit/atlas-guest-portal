import { buildApiUrl, getApiHeaders } from "../api/client";

export interface CheckoutRecoveryPrefill {
  recoveryToken?: string;
  name?: string;
  email?: string;
  phone?: string;
}

/**
 * GUEST-131: Parse pre-filled checkout return link query parameters.
 */
export function readCheckoutRecoveryPrefill(search: string): CheckoutRecoveryPrefill {
  const params = new URLSearchParams(search);
  const recoveryToken = params.get("recoveryToken")?.trim() || undefined;
  const name = params.get("guestName")?.trim() || params.get("name")?.trim() || undefined;
  const email = params.get("guestEmail")?.trim() || params.get("email")?.trim() || undefined;
  const phone = params.get("guestPhone")?.trim() || params.get("phone")?.trim() || undefined;
  return { recoveryToken, name, email, phone };
}

export interface AbandonedCheckoutCapturePayload {
  listingId: number;
  checkIn?: string;
  checkOut?: string;
  guests?: number;
  name?: string;
  email?: string;
  phone?: string;
}

/**
 * GUEST-131: Fire-and-forget contact capture for abandoned checkout recovery.
 * Only fires when at least email or phone was entered by the guest.
 */
export async function captureAbandonedCheckoutContact(
  payload: AbandonedCheckoutCapturePayload
): Promise<boolean> {
  const hasContact = Boolean(payload.email?.trim() || payload.phone?.trim());
  if (!hasContact || !payload.listingId || payload.listingId <= 0) {
    return false;
  }
  try {
    const res = await fetch(buildApiUrl("/api/public/checkout/abandon-capture"), {
      method: "POST",
      headers: { ...getApiHeaders(), "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      keepalive: true,
    });
    return res.ok;
  } catch {
    return false;
  }
}
