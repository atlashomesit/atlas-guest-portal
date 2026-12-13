import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import {
  UpgradeWaterfallBanner,
  formatUpgradeWaterfallCopy,
  resolveUpgradeWaterfallDateAlert,
} from './UpgradeWaterfallBanner';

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

  it('suppresses ONLY availability conflicts when hasWaterfallUpgrade is true, still surfacing min-stay and advance-notice errors', () => {
    // Availability-conflict dateError is suppressed under active waterfall upgrade
    expect(
      resolveUpgradeWaterfallDateAlert({
        hasWaterfallUpgrade: true,
        dateError: 'These dates overlap an existing booking or hold.',
        availabilityConflict: true,
        checkinUnavailable: false,
        availabilityFailed: false,
      }),
    ).toEqual({ show: false, message: null, isCheckinUnavailableAlert: false });

    // Check-in-unavailable fallback is suppressed under active waterfall upgrade
    expect(
      resolveUpgradeWaterfallDateAlert({
        hasWaterfallUpgrade: true,
        dateError: null,
        availabilityConflict: false,
        checkinUnavailable: true,
        availabilityFailed: false,
      }),
    ).toEqual({ show: false, message: null, isCheckinUnavailableAlert: false });

    // Non-availability min-stay dateError MUST STILL render even when hasWaterfallUpgrade & checkinUnavailable are true
    expect(
      resolveUpgradeWaterfallDateAlert({
        hasWaterfallUpgrade: true,
        dateError: 'Minimum stay is 2 nights.',
        availabilityConflict: false,
        checkinUnavailable: true,
        availabilityFailed: false,
      }),
    ).toEqual({
      show: true,
      message: 'Minimum stay is 2 nights.',
      isCheckinUnavailableAlert: false,
    });

    // Non-availability advance-notice dateError MUST STILL render under active waterfall upgrade
    expect(
      resolveUpgradeWaterfallDateAlert({
        hasWaterfallUpgrade: true,
        dateError: 'This stay requires at least 2 days advance notice.',
        availabilityConflict: false,
        checkinUnavailable: false,
        availabilityFailed: false,
      }),
    ).toEqual({
      show: true,
      message: 'This stay requires at least 2 days advance notice.',
      isCheckinUnavailableAlert: false,
    });

    // Without waterfall upgrade, check-in unavailable alert still shows with checkinUnavailable flag preserved
    expect(
      resolveUpgradeWaterfallDateAlert({
        hasWaterfallUpgrade: false,
        dateError: null,
        availabilityConflict: false,
        checkinUnavailable: true,
        availabilityFailed: false,
      }),
    ).toEqual({
      show: true,
      message: 'These dates aren’t available. Please select a different check-in date.',
      isCheckinUnavailableAlert: true,
    });
  });
});
