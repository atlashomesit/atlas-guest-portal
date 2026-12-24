/**
 * GUEST-201: who collects the guest's money for one home on this website (the API's `paymentCollectedBy`, PAY-1158).
 * `ATLASTAYS` counts only on atlastays.com; a host's own website, and a missing or unknown value, read as before.
 */
import { useEffect, useState } from 'react';
import { isMarketplacePricingSurface } from '@/api/client';
import { fetchListingCheckoutInfo } from '@/api/checkoutInfoClient';

export function isPaidOnAtlastays(paymentCollectedBy: unknown): boolean {
  return paymentCollectedBy === 'ATLASTAYS' && isMarketplacePricingSurface();
}

/** The same answer for a listing page, from GET .../checkout-info. Asks only on atlastays.com; false until the server says so. */
export function usePaidOnAtlastays(listingId: unknown, tenantSlug?: string | null): boolean {
  const id = Number(listingId);
  const [paidId, setPaidId] = useState<number | null>(null);

  useEffect(() => {
    if (!Number.isFinite(id) || id <= 0 || !isMarketplacePricingSurface()) return;
    const controller = new AbortController();
    void fetchListingCheckoutInfo(id, tenantSlug, controller.signal).then((info) => {
      if (!controller.signal.aborted) setPaidId(isPaidOnAtlastays(info?.paymentCollectedBy) ? id : null);
    });
    return () => controller.abort();
  }, [id, tenantSlug]);

  return paidId === id;
}
