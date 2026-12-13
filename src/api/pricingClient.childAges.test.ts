import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchGuestPriceBreakdown } from './pricingClient';

describe('MRP-064/MRP-071: fetchGuestPriceBreakdown childAges query param', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('appends comma-separated childAges to the guest-breakdown request URL', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          baseAmount: 4000,
          discountAmount: 0,
          convenienceFeeAmount: 0,
          finalAmount: 4480,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    await fetchGuestPriceBreakdown(101, '2026-12-10', '2026-12-12', undefined, null, 2, null, null, null, [5, 11]);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const calledUrl = String(fetchMock.mock.calls[0]?.[0]);
    expect(calledUrl).toContain('childAges=5%2C11');
  });

  it('omits childAges when empty or undefined', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ baseAmount: 4000, finalAmount: 4000 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    await fetchGuestPriceBreakdown(101, '2026-12-10', '2026-12-12', undefined, null, 2, null, null, null, []);

    const calledUrl = String(fetchMock.mock.calls[0]?.[0]);
    expect(calledUrl).not.toContain('childAges=');
  });
});
