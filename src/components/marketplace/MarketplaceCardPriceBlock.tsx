import { formatCurrency } from '@/utils/formatting';
import { allInTotalLabel, directSavingsLabel } from '@/utils/directBookingPrice';
import { AboutPrice, type About } from '@/components/marketplace/AboutCurrency';
import { type MarketplaceCardPrice } from '@/hooks/useMarketplaceCardPrices';
import { useTranslation } from '@/i18n';
import { mayShowStruckPrice, promoBadgeLabel } from '@/tenant/struckPrice';

/**
 * TASK-10298999: the marketplace card price, in the same words as the tenant homepage card —
 * struck standard rate, real nightly price, the direct-booking saving and the all-in total.
 * Without a quote it shows no number: a guessed price is exactly what this task removed.
 */
export default function MarketplaceCardPriceBlock({
  price,
  priceDisplayMode = 'per_night',
  about,
  perBed = false,
}: {
  price: MarketplaceCardPrice | undefined;
  priceDisplayMode?: 'per_night' | 'total';
  about?: About | null;
  /** A HostelDorm listing sells beds, so its nightly price is per bed. */
  perBed?: boolean;
}) {
  const { t, intlLocale } = useTranslation();
  if (!price || price.status === 'loading') {
    return (
      <div
        className="space-y-1.5 py-0.5 tabular-nums"
        data-testid="marketplace-card-price-loading"
        aria-busy="true"
      >
        <span className="sr-only">{t('marketplace.loadingPrice')}</span>
        <div className="atlas-shimmer motion-reduce:animate-none h-5 w-28 rounded-md" aria-hidden="true" />
        <div className="atlas-shimmer motion-reduce:animate-none h-3 w-20 rounded" aria-hidden="true" />
      </div>
    );
  }
  if (price.status === 'unavailable') {
    return (
      <p className="text-sm text-text-muted" data-testid="marketplace-card-price-unavailable">
        {t('marketplace.chooseDatesForPrice')}
      </p>
    );
  }
  const { display } = price;
  const allInPerNight = Math.round(display.total / Math.max(1, display.nights));
  return (
    <div data-testid="marketplace-card-price">
      {display.appliedPromotionLabel && display.savingsPercent > 0 && promoBadgeLabel(display.appliedPromotionLabel, display.standardNightly ?? 0, display.realNightly) && (
        <span
          className="mb-1 inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-800"
          data-testid="marketplace-card-deal-badge"
        >
          {promoBadgeLabel(display.appliedPromotionLabel, display.standardNightly ?? 0, display.realNightly)}
        </span>
      )}
      {priceDisplayMode === 'total' ? (
        <>
          <p className="text-xl font-bold text-text-primary">
            <span data-testid="marketplace-card-total-primary">
              {formatCurrency(display.total, { locale: intlLocale, maximumFractionDigits: 0 })}
            </span>
            <span className="ml-1 text-sm font-normal text-text-muted">
              {t('marketplace.totalStayInclTaxes')}
            </span>
          </p>
          {mayShowStruckPrice() && display.savingsPercent > 0 && (
            <p className="text-xs font-semibold text-green-700" data-testid="marketplace-card-saving">
              {directSavingsLabel(display.savingsPercent)}
            </p>
          )}
          <p className="text-xs text-text-muted" data-testid="marketplace-card-total">
            {display.nights === 1
              ? t('marketplace.perNightAllInAvgOne', {
                  amount: formatCurrency(allInPerNight, { locale: intlLocale, maximumFractionDigits: 0 }),
                })
              : t('marketplace.perNightAllInAvgMany', {
                  amount: formatCurrency(allInPerNight, { locale: intlLocale, maximumFractionDigits: 0 }),
                  nights: display.nights,
                })}
          </p>
        </>
      ) : (
        <>
          <p className="text-xl font-bold text-text-primary">
            {mayShowStruckPrice() && display.standardNightly != null && (
              <span
                className="mr-2 text-base font-normal text-text-muted line-through"
                data-testid="marketplace-card-standard-price"
              >
                <span className="sr-only">{t('marketplace.standardPrice')} </span>
                {formatCurrency(display.standardNightly, { locale: intlLocale, maximumFractionDigits: 0 })}
              </span>
            )}
            <span data-testid="marketplace-card-real-price">
              {formatCurrency(display.realNightly, { locale: intlLocale, maximumFractionDigits: 0 })}
            </span>
            <span className="ml-1 text-sm font-normal text-text-muted" data-testid="price-unit-label">
              {perBed ? t('searchPage.perBedNight') : t('marketplace.perNightSlash')}
            </span>
          </p>
          {mayShowStruckPrice() && display.savingsPercent > 0 && (
            <p className="text-xs font-semibold text-green-700" data-testid="marketplace-card-saving">
              {directSavingsLabel(display.savingsPercent)}
            </p>
          )}
          <p className="text-xs text-text-muted" data-testid="marketplace-card-total">
            {allInTotalLabel(formatCurrency(display.total, { locale: intlLocale, maximumFractionDigits: 0 }), display.nights)}
          </p>
        </>
      )}
      <AboutPrice inr={priceDisplayMode === 'total' ? display.total : display.realNightly} about={about} />
    </div>
  );
}
