import { render, screen } from '@testing-library/react';
import { settle } from '@/test/settle';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import DirectBookingTrustCallout, {
  NET_ANCHOR_DIRECT_BADGE_COPY,
  NET_ANCHOR_MARKETPLACE_BADGE_COPY,
} from '../DirectBookingTrustCallout';
import DirectVsOtaComparisonCard from '../DirectVsOtaComparisonCard';
import { getOrderRequestHeaders, getStorefrontPricingHeaders } from '@/api/client';
import { mapGuestPriceBreakdown } from '@/api/pricingClient';
import {
  _resetTenantResolutionForTests,
  setDomainResolvedSlug,
  setMarketplaceMode,
} from '@/tenant/tenantResolver';

describe('DYN-165 NetDirectBase Storefront Quoting & Honest Value Copy', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    _resetTenantResolutionForTests();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    _resetTenantResolutionForTests();
    vi.restoreAllMocks();
  });

  it('maps NetDirectBase and AtlastaysMarketplace breakdown fields accurately from API response', () => {
    const mapped = mapGuestPriceBreakdown({
      baseAmount: 3330,
      netDirectBaseAmount: 3000,
      discountAmount: 0,
      globalDiscountPercent: 0,
      convenienceFeeAmount: 0,
      convenienceFeePercent: 0,
      finalAmount: 3330,
      pricingAnchorMode: 'NetDirectBase',
      storefrontChannel: 'AtlastaysMarketplace',
      platformCommissionPercent: 10,
      platformCommissionAmount: 333,
      gatewayFeeBorneBy: 'Platform',
      hostNetInHandAmount: 2997,
    });

    expect(mapped.pricingAnchorMode).toBe('NetDirectBase');
    expect(mapped.storefrontChannel).toBe('AtlastaysMarketplace');
    expect(mapped.netDirectBaseAmount).toBe(3000);
    expect(mapped.platformCommissionPercent).toBe(10);
    expect(mapped.platformCommissionAmount).toBe(333);
    expect(mapped.gatewayFeeBorneBy).toBe('Platform');
    expect(mapped.hostNetInHandAmount).toBe(2997);
    expect(mapped.finalAmount).toBe(3330);
    expect(mapped.discountAmount).toBe(0);
  });

  it('attaches X-Atlas-Surface: marketplace on marketplace storefront and omits it on direct site', () => {
    setDomainResolvedSlug('sample-villa');
    setMarketplaceMode(false);
    const directHeaders = getStorefrontPricingHeaders('sample-villa');
    expect(directHeaders['X-Tenant-Slug']).toBe('sample-villa');
    expect(directHeaders['X-Atlas-Surface']).toBeUndefined();

    setMarketplaceMode(true);
    const mktHeaders = getStorefrontPricingHeaders('sample-villa');
    expect(mktHeaders['X-Tenant-Slug']).toBe('sample-villa');
    expect(mktHeaders['X-Atlas-Surface']).toBe('marketplace');

    const orderHeaders = getOrderRequestHeaders('idem-dyn165', 'sample-villa');
    expect(orderHeaders['X-Atlas-Surface']).toBe('marketplace');
    expect(orderHeaders['Idempotency-Key']).toBe('idem-dyn165');
  });

  it('renders honest NetDirectBase copy on Direct Booking Engine and suppresses "Direct discount" copy', () => {
    render(
      <DirectBookingTrustCallout
        allInTotalLabel="₹3,000"
        directDiscountLabel="Host direct discount saves ₹450 on this stay"
        pricingAnchorMode="NetDirectBase"
        storefrontChannel="DirectSite"
      />,
    );

    expect(screen.getByTestId('net-anchor-value-badge')).toHaveTextContent(NET_ANCHOR_DIRECT_BADGE_COPY);
    expect(screen.queryByTestId('direct-booking-discount-line')).toBeNull();
    expect(screen.queryByText(/direct discount/i)).toBeNull();
  });

  it('renders honest NetDirectBase copy on www.atlastays.com marketplace ("Lower than OTAs · No hidden booking fees")', () => {
    render(
      <DirectBookingTrustCallout
        allInTotalLabel="₹3,330"
        pricingAnchorMode="NetDirectBase"
        storefrontChannel="AtlastaysMarketplace"
      />,
    );

    expect(screen.getByTestId('net-anchor-value-badge')).toHaveTextContent(NET_ANCHOR_MARKETPLACE_BADGE_COPY);
    expect(screen.getByTestId('direct-booking-ota-fee-line')).toHaveTextContent(/zero checkout service fees/i);
    expect(screen.queryByText(/direct discount/i)).toBeNull();
  });

  it('renders NetDirectBase verified OTA comparison card on AtlastaysMarketplace without legacy direct-discount line', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        hasVerifiedComparison: true,
        directTotalInr: 3330,
        maxSavingsInr: 210,
        channels: [
          { channelCode: 'airbnb', channelName: 'Airbnb', otaTotalInr: 3540, savingsInr: 210, verifiedMarkupPercent: 18 },
        ],
      }),
    }) as unknown as typeof fetch;

    render(
      <DirectVsOtaComparisonCard
        listingId={42}
        checkIn="2027-02-10"
        checkOut="2027-02-11"
        guests={2}
        tenantSlug="sample-villa"
        allInTotalLabel="₹3,330"
        directDiscountLabel="Host direct discount saves ₹300"
        pricingAnchorMode="NetDirectBase"
        storefrontChannel="AtlastaysMarketplace"
        formatAmount={(n) => `₹${n.toLocaleString('en-IN')}`}
      />,
    );

    await settle();
    expect(screen.getByTestId('direct-vs-ota-comparison-card')).toBeInTheDocument();
    expect(screen.getByTestId('net-anchor-value-badge')).toHaveTextContent(NET_ANCHOR_MARKETPLACE_BADGE_COPY);
    expect(screen.getByTestId('direct-vs-ota-row-direct')).toHaveTextContent('atlastays.com');
    expect(screen.getByTestId('direct-vs-ota-row-direct')).toHaveTextContent('₹3,330');
    expect(screen.getByTestId('direct-vs-ota-row-airbnb')).toHaveTextContent('₹3,540');
    expect(screen.queryByTestId('direct-booking-discount-line')).toBeNull();
  });
});
