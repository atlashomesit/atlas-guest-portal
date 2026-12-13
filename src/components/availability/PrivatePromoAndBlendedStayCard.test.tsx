import { settle } from '@/test/settle';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { PrivatePromoAndBlendedStayCard } from './PrivatePromoAndBlendedStayCard';

describe('MRP-090 & MRP-091 guest portal card', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('unlocks private promo offer only when matching code is returned and renders blended nightly breakdown', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      json: async () => [
        {
          id: 99,
          name: 'VIP Secret Offer',
          baseNightlyRate: 3200,
          visibilityMode: 'PrivatePromo',
          isPrivatePromoUnlocked: true,
          allowMixedRateBlendedStay: true,
        },
      ],
    } as Response);

    render(
      <PrivatePromoAndBlendedStayCard
        listingId={7}
        checkinDate="2026-12-20"
        blendedNights={[
          { date: '2026-12-20', rate: 3200, sourcePlanName: 'VIP Secret Offer', isPromoNight: true },
          { date: '2026-12-21', rate: 4500, sourcePlanName: 'Standard BAR', isPromoNight: false },
        ]}
      />
    );

    expect(screen.getByTestId('blended-nightly-breakdown').textContent).toContain('VIP Secret Offer');
    expect(screen.getByTestId('blended-nightly-breakdown').textContent).toContain('Standard BAR');

    fireEvent.change(screen.getByLabelText('Private offer voucher code'), { target: { value: 'VIP2026' } });
    fireEvent.click(screen.getByText('Unlock Offer'));

    await settle();
      expect(screen.getByTestId('unlocked-private-offers').textContent).toContain('VIP Secret Offer');
    ;
    expect(String(fetchSpy.mock.calls[0][0])).toContain(
      'https://api.test/api/listings/7/rate-plans/public?promoCode=VIP2026&checkinDate=2026-12-20',
    );
  });
});
