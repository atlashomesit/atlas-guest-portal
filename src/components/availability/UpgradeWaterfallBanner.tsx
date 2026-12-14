import React from 'react';
import type { PublicUpgradeWaterfallOffer } from '@/api/upgradeWaterfallClient';
import { translate } from '@/i18n/i18n';

export function formatUpgradeWaterfallCopy(
  offer: PublicUpgradeWaterfallOffer | null | undefined,
): string | null {
  if (!offer?.availableViaUpgradeWaterfall || !offer.upgradeTargetListingName) {
    return null;
  }
  const target = offer.upgradeTargetListingName.trim();
  if (!target) return null;

  const isPaid = (offer.upgradeMode ?? '').toLowerCase() === 'paidupgrade';
  const delta = Number(offer.upgradeDeltaPerNightInr ?? 0);
  if (isPaid && Number.isFinite(delta) && delta > 0) {
    return `Upgrade to ${target} (+₹${Math.round(delta).toLocaleString('en-IN')}/night)`;
  }
  return `Complimentary upgrade to ${target}`;
}

export interface UpgradeWaterfallDateAlertInput {
  hasWaterfallUpgrade: boolean;
  dateError: string | null;
  availabilityConflict: boolean;
  checkinUnavailable: boolean;
  availabilityFailed: boolean;
}

export interface UpgradeWaterfallDateAlertState {
  show: boolean;
  message: string | null;
  isCheckinUnavailableAlert: boolean;
}

/**
 * HTL-129: When an upgrade waterfall keeps a sold-out base room tier bookable,
 * suppress ONLY availability-conflict / check-in-unavailable alerts — still surface
 * non-availability validation messages such as min-stay or advance-notice errors.
 */
export function resolveUpgradeWaterfallDateAlert(
  input: UpgradeWaterfallDateAlertInput,
): UpgradeWaterfallDateAlertState {
  const { hasWaterfallUpgrade, dateError, availabilityConflict, checkinUnavailable, availabilityFailed } = input;
  const hasNonAvailabilityDateError = Boolean(dateError) && !availabilityConflict;
  const hasAvailabilityDateAlert =
    !hasWaterfallUpgrade && ((Boolean(dateError) && availabilityConflict) || (checkinUnavailable && !availabilityFailed));

  if (!hasNonAvailabilityDateError && !hasAvailabilityDateAlert) {
    return { show: false, message: null, isCheckinUnavailableAlert: false };
  }

  return {
    show: true,
    message: dateError ?? translate('sweep.theseDatesArenTAvailablePlease'),
    isCheckinUnavailableAlert: !hasWaterfallUpgrade && checkinUnavailable,
  };
}

export interface UpgradeWaterfallBannerProps {
  offer: PublicUpgradeWaterfallOffer | null | undefined;
}

/**
 * HTL-129: Displays the clear complimentary or paid upgrade notice when a sold-out base room tier
 * stays bookable via an automatic room-type upgrade waterfall.
 */
export const UpgradeWaterfallBanner: React.FC<UpgradeWaterfallBannerProps> = ({ offer }) => {
  const copy = formatUpgradeWaterfallCopy(offer);
  if (!copy) return null;

  const isPaid = (offer?.upgradeMode ?? '').toLowerCase() === 'paidupgrade';

  return (
    <div
      role="status"
      data-testid="upgrade-waterfall-banner"
      style={{
        marginTop: 10,
        padding: '10px 12px',
        borderRadius: 10,
        border: isPaid ? '1px solid #f59e0b' : '1px solid #16a34a',
        background: isPaid ? '#fffbeb' : '#f0fdf4',
        color: isPaid ? '#92400e' : '#166534',
        fontSize: 13,
        fontWeight: 600,
        lineHeight: 1.4,
      }}
    >
      {copy}
    </div>
  );
};
