import { useTranslation } from '@/hooks/useTranslation';
export type DirectBookingTrustCalloutProps = {
  allInTotalLabel: string;
  directDiscountLabel?: string | null;
};

/**
 * GUEST-145: Honest direct-booking value inside the price card — ₹0 OTA guest service fee
 * (never a fabricated competitor quote) plus verified direct discount when the server applied one.
 */
export default function DirectBookingTrustCallout({
  allInTotalLabel,
  directDiscountLabel,
}: DirectBookingTrustCalloutProps) {
  const { t } = useTranslation();
  return (
    <div
      className="w-full min-w-0 break-words rounded-xl border border-emerald-200/80 bg-emerald-50/90 px-3 py-2.5 text-left"
      data-testid="direct-booking-trust-callout"
      role="note"
    >
      <p className="text-xs font-semibold text-emerald-900 leading-snug">{t('sweep.bookDirectAllIn', { allInTotalLabel })}</p>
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