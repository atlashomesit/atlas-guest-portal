import { useTranslation } from '@/hooks/useTranslation';
export type DirectBookingTrustCalloutProps = {
  allInTotalLabel: string;
  directDiscountLabel?: string | null;
  /** DYN-165: When 'NetDirectBase', replaces legacy "Direct discount" copy with honest commission-based value copy. */
  pricingAnchorMode?: 'NetDirectBase' | 'LegacyOtaBase' | null;
  /** DYN-165: Server-resolved storefront channel ('DirectSite' | 'AtlastaysMarketplace'). */
  storefrontChannel?: 'DirectSite' | 'AtlastaysMarketplace' | null;
  /** GUEST-201 / GUEST-211: true on atlastays.com when Atlastays collects payment instead of the host directly. */
  paidOnAtlastays?: boolean;
};

import enLocale from '@/i18n/locales/en.json';

/** DYN-165 (Founder Ruling 2026-12-21): Canonical honest value badges for NetDirectBase storefronts. */
export const NET_ANCHOR_DIRECT_BADGE_COPY = enLocale.sweep.netAnchorDirectBadge;
export const NET_ANCHOR_MARKETPLACE_BADGE_COPY = enLocale.sweep.netAnchorMarketplaceBadge;

/**
 * GUEST-145 + DYN-165: Honest storefront value inside the price card —
 * under NetDirectBase shows transparent commission-free direct or lower-than-OTA marketplace value
 * without confusing "Direct discount" copy; preserves legacy GUEST-145 copy for LegacyOtaBase.
 */
export default function DirectBookingTrustCallout({
  allInTotalLabel,
  directDiscountLabel,
  pricingAnchorMode,
  storefrontChannel,
  paidOnAtlastays = false,
}: DirectBookingTrustCalloutProps) {
  const { t } = useTranslation();

  if (pricingAnchorMode === 'NetDirectBase') {
    const isMarketplace = storefrontChannel === 'AtlastaysMarketplace';
    const headline = paidOnAtlastays
      ? t('propertyDetails.payOnAtlastays', { site: 'atlastays.com' })
      : isMarketplace
        ? NET_ANCHOR_MARKETPLACE_BADGE_COPY
        : NET_ANCHOR_DIRECT_BADGE_COPY;
    return (
      <div
        className="w-full min-w-0 break-words rounded-xl border border-emerald-200/80 bg-emerald-50/90 px-3 py-2.5 text-left"
        data-testid="direct-booking-trust-callout"
        data-pricing-anchor="NetDirectBase"
        data-storefront-channel={isMarketplace ? 'AtlastaysMarketplace' : 'DirectSite'}
        role="note"
      >
        <p
          className="text-xs font-semibold text-emerald-900 leading-snug"
          data-testid="net-anchor-value-badge"
        >
          {headline}
        </p>
        <p className="mt-1 text-[11px] text-emerald-900/90 sm:text-xs" data-testid="direct-booking-ota-fee-line">
          {isMarketplace || paidOnAtlastays
            ? `All-in total ${allInTotalLabel} — zero checkout service fees.`
            : `All-in direct total ${allInTotalLabel} — booked straight with the host.`}
        </p>
      </div>
    );
  }

  return (
    <div
      className="w-full min-w-0 break-words rounded-xl border border-emerald-200/80 bg-emerald-50/90 px-3 py-2.5 text-left"
      data-testid="direct-booking-trust-callout"
      role="note"
    >
      <p className="text-xs font-semibold text-emerald-900 leading-snug">
        {paidOnAtlastays
          ? t('propertyDetails.payOnAtlastays', { site: 'atlastays.com' })
          : t('sweep.bookDirectAllIn', { allInTotalLabel })}
      </p>
      <ul className="mt-1 space-y-0.5 text-[11px] text-emerald-900/90 sm:text-xs">
        <li data-testid="direct-booking-ota-fee-line">{t('sweep.otaGuestServiceFeeOnThis')}</li>
        {directDiscountLabel ? (
          <li data-testid="direct-booking-discount-line">{directDiscountLabel}</li>
        ) : null}
      </ul>
      <p className="mt-1 text-[10px] text-emerald-800/80 leading-snug">
        {t('sweep.weNeverShowEstimatedOtaPrices')}
      </p>
    </div>
  );
}