import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchGuestPriceBreakdown, fetchPublicListingRatePlans } from '../pricingClient';

describe('R11-P11 Row 8: pricingClient infants query parameter forwarding', () => {
  const fetchSpy = vi.fn();

  beforeEach(() => {
    fetchSpy.mockReset();
    vi.stubGlobal('fetch', fetchSpy);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const okJson = (body: unknown) => ({ ok: true, json: async () => body });

  it('forwards infants to /rate-plans/public only when > 0', async () => {
    fetchSpy.mockResolvedValueOnce(okJson([]));
    await fetchPublicListingRatePlans(42, '2027-06-10', '2027-06-12', 2, undefined, null, null, null, 2);
    expect(String(fetchSpy.mock.calls[0][0])).toContain('infants=2');

    fetchSpy.mockResolvedValueOnce(okJson([]));
    await fetchPublicListingRatePlans(42, '2027-06-10', '2027-06-12', 2, undefined, null, null, null, 0);
    expect(String(fetchSpy.mock.calls[1][0])).not.toContain('infants=');
  });

  it('forwards infants to /pricing/guest-breakdown only when > 0', async () => {
    fetchSpy.mockResolvedValueOnce(okJson({ baseAmount: 4000, finalAmount: 4000 }));
    await fetchGuestPriceBreakdown(42, '2027-06-10', '2027-06-12', undefined, null, 2, null, null, null, null, {
      bypassCache: true,
      infants: 1,
    });
    expect(String(fetchSpy.mock.calls[0][0])).toContain('infants=1');

    fetchSpy.mockResolvedValueOnce(okJson({ baseAmount: 4000, finalAmount: 4000 }));
    await fetchGuestPriceBreakdown(42, '2027-06-10', '2027-06-12', undefined, null, 2, null, null, null, null, {
      bypassCache: true,
      infants: 0,
    });
    expect(String(fetchSpy.mock.calls[1][0])).not.toContain('infants=');
  });
});
