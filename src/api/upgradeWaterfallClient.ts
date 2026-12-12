/**
 * HTL-129: Public upgrade-waterfall check (`GET /api/public/listings/{listingId}/upgrade-waterfall`).
 * When a base room tier is sold out, determines whether an automatic complimentary or paid upgrade
 * into a higher room tier is available so the guest widget keeps the stay bookable.
 */
import { buildApiUrl, getApiHeaders } from '@/api/client';

export interface PublicUpgradeWaterfallOffer {
  availableViaUpgradeWaterfall: boolean;
  upgradeMode?: 'Complimentary' | 'PaidUpgrade' | string | null;
  upgradeTargetListingId?: number | null;
  upgradeTargetListingName?: string | null;
  upgradeDeltaPerNightInr?: number | null;
}

export async function fetchUpgradeWaterfallOffer(
  listingId: number,
  checkInIso: string,
  checkOutIso: string,
  tenantSlug?: string | null,
  signal?: AbortSignal,
): Promise<PublicUpgradeWaterfallOffer | null> {
  if (!Number.isInteger(listingId) || listingId <= 0 || !checkInIso || !checkOutIso) {
    return null;
  }
  try {
    const url = new URL(buildApiUrl(`/api/public/listings/${listingId}/upgrade-waterfall`));
    url.searchParams.set('startDate', checkInIso);
    url.searchParams.set('endDate', checkOutIso);
    url.searchParams.set('units', '1');
    const res = await fetch(url.toString(), {
      method: 'GET',
      headers: getApiHeaders(tenantSlug ? { tenantSlug } : undefined),
      signal,
    });
    if (!res.ok) return null;
    const raw = (await res.json()) as Partial<PublicUpgradeWaterfallOffer> | null;
    if (!raw || raw.availableViaUpgradeWaterfall !== true || !raw.upgradeTargetListingName) {
      return null;
    }
    return {
      availableViaUpgradeWaterfall: true,
      upgradeMode: raw.upgradeMode ?? 'Complimentary',
      upgradeTargetListingId: typeof raw.upgradeTargetListingId === 'number' ? raw.upgradeTargetListingId : null,
      upgradeTargetListingName: raw.upgradeTargetListingName,
      upgradeDeltaPerNightInr: typeof raw.upgradeDeltaPerNightInr === 'number' ? raw.upgradeDeltaPerNightInr : 0,
    };
  } catch {
    return null;
  }
}
