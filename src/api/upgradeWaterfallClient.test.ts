import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchUpgradeWaterfallOffer } from './upgradeWaterfallClient';

vi.mock('@/runtime-config', () => ({
  getApiBaseUrl: () => 'https://api.test',
  hasRuntimeConfig: () => false,
  getRuntimeConfig: () => ({}),
}));

vi.mock('@/tenant/tenantResolver', () => ({
  getTenantSlug: () => null,
  isMarketplaceMode: () => false,
}));

describe('fetchUpgradeWaterfallOffer (DATA-003)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('passes tenantSlug string to getApiHeaders and sends X-Tenant-Slug without throwing', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        availableViaUpgradeWaterfall: true,
        upgradeMode: 'PaidUpgrade',
        upgradeTargetListingId: 202,
        upgradeTargetListingName: 'Deluxe Suite',
        upgradeDeltaPerNightInr: 1500,
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const offer = await fetchUpgradeWaterfallOffer(101, '2026-12-20', '2026-12-22', 'royal-palace');

    expect(offer).toEqual({
      availableViaUpgradeWaterfall: true,
      upgradeMode: 'PaidUpgrade',
      upgradeTargetListingId: 202,
      upgradeTargetListingName: 'Deluxe Suite',
      upgradeDeltaPerNightInr: 1500,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.test/api/public/listings/101/upgrade-waterfall?startDate=2026-12-20&endDate=2026-12-22&units=1');
    expect((init.headers as Record<string, string>)['X-Tenant-Slug']).toBe('royal-palace');
  });

  it('returns null without fetching when listingId or dates are invalid', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    expect(await fetchUpgradeWaterfallOffer(0, '2026-12-20', '2026-12-22', 'royal-palace')).toBeNull();
    expect(await fetchUpgradeWaterfallOffer(101, '', '2026-12-22', 'royal-palace')).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
