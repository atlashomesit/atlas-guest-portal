import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { UpgradeWaterfallBanner, formatUpgradeWaterfallCopy } from './UpgradeWaterfallBanner';

describe('HTL-129 UpgradeWaterfallBanner (guest portal)', () => {
  it('renders complimentary upgrade notice with target room name', () => {
    render(
      <UpgradeWaterfallBanner
        offer={{
          availableViaUpgradeWaterfall: true,
          upgradeMode: 'Complimentary',
          upgradeTargetListingId: 20,
          upgradeTargetListingName: 'Deluxe Room',
          upgradeDeltaPerNightInr: 0,
        }}
      />,
    );
    expect(screen.getByTestId('upgrade-waterfall-banner')).toHaveTextContent(
      'Complimentary upgrade to Deluxe Room',
    );
  });

  it('renders paid upgrade notice with nightly delta in INR', () => {
    render(
      <UpgradeWaterfallBanner
        offer={{
          availableViaUpgradeWaterfall: true,
          upgradeMode: 'PaidUpgrade',
          upgradeTargetListingId: 30,
          upgradeTargetListingName: 'Executive Suite',
          upgradeDeltaPerNightInr: 1200,
        }}
      />,
    );
    expect(screen.getByTestId('upgrade-waterfall-banner')).toHaveTextContent(
      /Upgrade to Executive Suite \(\+₹1,200\/night\)/,
    );
  });

  it('returns null when offer is not available via upgrade waterfall', () => {
    const { container } = render(
      <UpgradeWaterfallBanner
        offer={{
          availableViaUpgradeWaterfall: false,
        }}
      />,
    );
    expect(container.firstChild).toBeNull();
    expect(formatUpgradeWaterfallCopy(null)).toBeNull();
  });
});
