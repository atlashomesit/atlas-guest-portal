/**
 * GUEST-199 (founder ruling 2026-12-22, "accept first"): on atlastays.com only, a listing whose host has the fee switched
 * on but has not accepted the terms shows "Message the host" and never offers online payment. The API says so with
 * `messageHostOnly` on the public guest reads; a missing flag means "exactly as before".
 */
import { useEffect, useState } from 'react';
import { isMarketplacePricingSurface } from '@/api/client';
import { fetchListingCheckoutInfo } from '@/api/checkoutInfoClient';

export interface MessageHostContact {
  /** The HOST's own WhatsApp, digits only; null when the host has none. */
  whatsappDigits: string | null;
  /** The HOST's own phone for a call link, digits only; null when none. */
  phoneDigits: string | null;
}

/** True only for the flag itself AND on atlastays.com: a host's own website is never affected. */
export function isMessageHostOnly(flag: unknown): boolean {
  return flag === true && isMarketplacePricingSurface();
}

/**
 * The listing owner's "Message the host" state for a property page, from GET .../checkout-info.
 * Asks only on atlastays.com; null everywhere else and until the server says `messageHostOnly`.
 */
export function useMessageHost(listingId: unknown, tenantSlug?: string | null): MessageHostContact | null {
  const id = Number(listingId);
  const [state, setState] = useState<{ id: number; contact: MessageHostContact } | null>(null);

  useEffect(() => {
    if (!Number.isFinite(id) || id <= 0 || !isMarketplacePricingSurface()) return;
    const controller = new AbortController();
    void fetchListingCheckoutInfo(id, tenantSlug, controller.signal).then((info) => {
      if (controller.signal.aborted) return;
      setState(
        isMessageHostOnly(info?.messageHostOnly)
          ? { id, contact: { whatsappDigits: info?.hostWhatsAppDigits ?? null, phoneDigits: info?.hostPhoneDigits ?? null } }
          : null,
      );
    });
    return () => controller.abort();
  }, [id, tenantSlug]);

  return state && state.id === id ? state.contact : null;
}
