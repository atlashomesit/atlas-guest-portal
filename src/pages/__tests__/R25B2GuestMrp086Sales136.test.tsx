import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  fetchPublicListingRatePlans,
  fetchGuestPriceBreakdown,
  mapGuestPriceBreakdown,
} from '../../api/pricingClient';
import { createOrder } from '../../api/payment';

describe('R25 B2 Guest Portal: MRP-086 child pricing & checkout wiring', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('sends childAges query params on fetchPublicListingRatePlans and maps childPricing', async () => {
    const fetchSpy = vi.fn(async () =>
      new Response(
        JSON.stringify([
          {
            id: 201,
            listingId: 20,
            name: 'Family Plan',
            isDefault: true,
            sortOrder: 0,
            baseNightlyRate: 4000,
            effectiveNightlyRate: 4000,
            totalStayRate: 9000,
            guests: 4,
            childPricing: {
              freeCount: 1,
              payingCount: 1,
              adultRatedCount: 0,
              childChargeInr: 1000,
              summaryLine: 'Children (1 paying, 1 free): ₹1,000',
            },
          },
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    vi.stubGlobal('fetch', fetchSpy);

    const plans = await fetchPublicListingRatePlans(20, '2026-12-10', '2026-12-12', 2, undefined, 't1', [3, 9]);
    const calledUrl = String((fetchSpy.mock.calls[0] as unknown[])[0]);
    expect(calledUrl).toContain('childAges=3');
    expect(calledUrl).toContain('childAges=9');
    expect(plans[0].totalStayAmount).toBe(9000);
  });

  it('maps childChargeAmount and childPricingSummary on fetchGuestPriceBreakdown', async () => {
    const fetchSpy = vi.fn(async () =>
      new Response(
        JSON.stringify({
          baseAmount: 8000,
          discountAmount: 0,
          convenienceFeeAmount: 0,
          convenienceFeePercent: 0,
          touristTaxAmount: 0,
          finalAmount: 9000,
          childChargeAmount: 1000,
          childPricingSummary: 'Children (1 paying, 1 free): ₹1,000',
          childPricingConfigured: true,
          childAges: [3, 9],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    vi.stubGlobal('fetch', fetchSpy);

    const breakdown = await fetchGuestPriceBreakdown(20, '2026-12-10', '2026-12-12', undefined, 201, 2, 't1', null, null, [3, 9]);
    expect(breakdown.childChargeAmount).toBe(1000);
    expect(breakdown.childPricingSummary).toContain('1 paying, 1 free');
    expect(breakdown.finalAmount).toBe(9000);

    const noChild = mapGuestPriceBreakdown({
      baseAmount: 8000,
      finalAmount: 8000,
      childChargeAmount: 0,
      childPricingSummary: 'No child charge set on this rate plan.',
      childPricingConfigured: false,
    });
    expect(noChild.childChargeAmount).toBeUndefined();
    expect(noChild.childPricingSummary).toContain('No child charge');
    expect(noChild.childPricingConfigured).toBe(false);
  });

  it('forwards childAges in bookingDraft on createOrder checkout request', async () => {
    const fetchSpy = vi.fn(async () =>
      new Response(JSON.stringify({ orderId: 'order_1', amount: 900000 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    vi.stubGlobal('fetch', fetchSpy);

    await createOrder(
      {
        bookingDraft: {
          listingId: 20,
          checkinDate: '2026-12-10',
          checkoutDate: '2026-12-12',
          guests: 2,
          childAges: [3, 9],
          listingRatePlanId: 201,
        },
        currency: 'INR',
      },
      'idem-mrp086',
      't1',
    );

    const body = JSON.parse(String(((fetchSpy.mock.calls[0] as unknown[])[1] as RequestInit).body));
    expect(body.bookingDraft.childAges).toEqual([3, 9]);
  });
});
