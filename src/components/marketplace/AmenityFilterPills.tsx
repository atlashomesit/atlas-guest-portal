import {
  DEFAULT_MARKETPLACE_AMENITY_PILLS,
  parseSelectedAmenities,
  toggleSelectedAmenity,
  type AmenityFilterPillItem,
} from '@/utils/amenityFilters';
import { useTranslation } from '@/hooks/useTranslation';

export type PaymentTimingFilter = 'pay_at_property' | 'partial_advance' | 'no_full_prepayment';

export type AmenityFilterPillsProps = {
  selectedAmenity: string | null;
  onSelectAmenity: (amenity: string | null) => void;
  pills?: AmenityFilterPillItem[];
  freeCancellation?: boolean;
  onToggleFreeCancellation?: () => void;
  breakfastIncluded?: boolean;
  onToggleBreakfastIncluded?: () => void;
  showTopHost?: boolean;
  topHost?: boolean;
  onToggleTopHost?: () => void;
  selfCheckIn?: boolean;
  onToggleSelfCheckIn?: () => void;
  minRating?: number | null;
  onSelectMinRating?: (rating: number | null) => void;
  instantBook?: boolean;
  onToggleInstantBook?: () => void;
  workation?: boolean;
  onToggleWorkation?: () => void;
  couplesWelcome?: boolean;
  onToggleCouplesWelcome?: () => void;
  paymentTiming?: PaymentTimingFilter | null;
  onSelectPaymentTiming?: (value: PaymentTimingFilter | null) => void;
  /** MKT-085: GST-invoice-assured filter pill */
  gstInvoiceAssured?: boolean;
  onToggleGstInvoiceAssured?: () => void;
  /** MKT-086: Eco-certified / sustainability filter pill */
  ecoCertified?: boolean;
  onToggleEcoCertified?: () => void;
  /** MKT-107 */
  dealsOnly?: boolean;
  onToggleDealsOnly?: () => void;
};

export default function AmenityFilterPills({
  selectedAmenity,
  onSelectAmenity,
  pills = DEFAULT_MARKETPLACE_AMENITY_PILLS,
  freeCancellation = false,
  onToggleFreeCancellation,
  breakfastIncluded = false,
  onToggleBreakfastIncluded,
  showTopHost = false,
  topHost = false,
  onToggleTopHost,
  selfCheckIn = false,
  onToggleSelfCheckIn,
  minRating = null,
  onSelectMinRating,
  instantBook = false,
  onToggleInstantBook,
  workation = false,
  onToggleWorkation,
  couplesWelcome = false,
  onToggleCouplesWelcome,
  paymentTiming = null,
  onSelectPaymentTiming,
  gstInvoiceAssured = false,
  onToggleGstInvoiceAssured,
  ecoCertified = false,
  onToggleEcoCertified,
  dealsOnly = false,
  onToggleDealsOnly,
}: AmenityFilterPillsProps) {
  const { t } = useTranslation();
  const selectedList = parseSelectedAmenities(selectedAmenity);
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2" data-testid="marketplace-amenities-pills">
      <span className="text-xs font-semibold text-text-muted uppercase tracking-wider mr-1">Amenities:</span>
      {showTopHost && onToggleTopHost && (
        <button
          type="button"
          data-testid="marketplace-filter-top-host"
          aria-pressed={topHost}
          className={`min-h-[44px] rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors border flex items-center gap-1.5 ${
            topHost
              ? 'bg-amber-900 text-white border-amber-900'
              : 'bg-amber-50 text-amber-900 border-amber-300 hover:border-amber-500'
          }`}
          onClick={onToggleTopHost}
        >
          <span aria-hidden="true">★</span>
          <span>{t('sweep.topHosts')}</span>
        </button>
      )}
      {onToggleFreeCancellation && (
        <button
          type="button"
          data-testid="marketplace-filter-free-cancellation"
          aria-pressed={freeCancellation}
          className={`min-h-[44px] rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors border flex items-center gap-1.5 ${
            freeCancellation
              ? 'bg-black text-white border-black'
              : 'bg-white text-gray-700 border-gray-200 hover:border-gray-400'
          }`}
          onClick={onToggleFreeCancellation}
        >
          <span aria-hidden="true">✓</span>
          <span>{t('cancellation.freeCancellation')}</span>
        </button>
      )}
      {onToggleBreakfastIncluded && (
        <button
          type="button"
          data-testid="marketplace-filter-breakfast"
          aria-pressed={breakfastIncluded}
          className={`min-h-[44px] rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors border flex items-center gap-1.5 ${
            breakfastIncluded
              ? 'bg-black text-white border-black'
              : 'bg-white text-gray-700 border-gray-200 hover:border-gray-400'
          }`}
          onClick={onToggleBreakfastIncluded}
        >
          <span aria-hidden="true">☕</span>
          <span>{t('marketplace.breakfastIncluded')}</span>
        </button>
      )}
      {onToggleSelfCheckIn && (
        <button
          type="button"
          data-testid="marketplace-filter-self-checkin"
          aria-pressed={selfCheckIn}
          className={`min-h-[44px] rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors border flex items-center gap-1.5 ${
            selfCheckIn
              ? 'bg-black text-white border-black'
              : 'bg-white text-gray-700 border-gray-200 hover:border-gray-400'
          }`}
          onClick={onToggleSelfCheckIn}
        >
          <span aria-hidden="true">🔑</span>
          <span>{t('marketplace.selfCheckIn')}</span>
        </button>
      )}
      {onSelectMinRating && (
        <button
          type="button"
          data-testid="marketplace-filter-min-rating-45"
          aria-pressed={minRating === 4.5}
          className={`min-h-[44px] rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors border flex items-center gap-1.5 ${
            minRating === 4.5
              ? 'bg-black text-white border-black'
              : 'bg-white text-gray-700 border-gray-200 hover:border-gray-400'
          }`}
          onClick={() => onSelectMinRating(minRating === 4.5 ? null : 4.5)}
        >
          <span aria-hidden="true">★</span>
          <span>4.5★ &amp; up</span>
        </button>
      )}
      {onToggleInstantBook && (
        <button
          type="button"
          data-testid="marketplace-filter-instant-book"
          aria-pressed={instantBook}
          className={`min-h-[44px] rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors border flex items-center gap-1.5 ${
            instantBook
              ? 'bg-black text-white border-black'
              : 'bg-white text-gray-700 border-gray-200 hover:border-gray-400'
          }`}
          onClick={onToggleInstantBook}
        >
          <span aria-hidden="true">⚡</span>
          <span>{t('marketplace.instantBook')}</span>
        </button>
      )}
      {onToggleWorkation && (
        <button
          type="button"
          data-testid="marketplace-filter-workation"
          aria-pressed={workation}
          className={`min-h-[44px] rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors border flex items-center gap-1.5 ${
            workation
              ? 'bg-black text-white border-black'
              : 'bg-white text-gray-700 border-gray-200 hover:border-gray-400'
          }`}
          onClick={onToggleWorkation}
        >
          <span aria-hidden="true">💻</span>
          <span>{t('sweep.workationWiFiDesk')}</span>
        </button>
      )}
      {onToggleCouplesWelcome && (
        <button
          type="button"
          data-testid="marketplace-filter-couples-welcome"
          aria-pressed={couplesWelcome}
          className={`min-h-[44px] rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors border flex items-center gap-1.5 ${
            couplesWelcome
              ? 'bg-black text-white border-black'
              : 'bg-white text-gray-700 border-gray-200 hover:border-gray-400'
          }`}
          onClick={onToggleCouplesWelcome}
        >
          <span aria-hidden="true">♥</span>
          <span>{t('marketplace.couplesWelcome')}</span>
        </button>
      )}
      {onSelectPaymentTiming && (
        <>
          <button
            type="button"
            data-testid="marketplace-filter-pay-at-property"
            aria-pressed={paymentTiming === 'pay_at_property'}
            className={`min-h-[44px] rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors border flex items-center gap-1.5 ${
              paymentTiming === 'pay_at_property'
                ? 'bg-black text-white border-black'
                : 'bg-white text-gray-700 border-gray-200 hover:border-gray-400'
            }`}
            onClick={() =>
              onSelectPaymentTiming(paymentTiming === 'pay_at_property' ? null : 'pay_at_property')
            }
          >
            <span>{t('marketplace.payAtProperty')}</span>
          </button>
          <button
            type="button"
            data-testid="marketplace-filter-partial-advance"
            aria-pressed={paymentTiming === 'partial_advance'}
            className={`min-h-[44px] rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors border flex items-center gap-1.5 ${
              paymentTiming === 'partial_advance'
                ? 'bg-black text-white border-black'
                : 'bg-white text-gray-700 border-gray-200 hover:border-gray-400'
            }`}
            onClick={() =>
              onSelectPaymentTiming(paymentTiming === 'partial_advance' ? null : 'partial_advance')
            }
          >
            <span>{t('sweep.partialAdvance')}</span>
          </button>
        </>
      )}
      {onToggleGstInvoiceAssured && (
        <button
          type="button"
          data-testid="marketplace-filter-gst-invoice-assured"
          aria-pressed={gstInvoiceAssured}
          className={`min-h-[44px] rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors border flex items-center gap-1.5 ${
            gstInvoiceAssured
              ? 'bg-black text-white border-black'
              : 'bg-white text-gray-700 border-gray-200 hover:border-gray-400'
          }`}
          onClick={onToggleGstInvoiceAssured}
        >
          <span aria-hidden="true">🧾</span>
          <span>{t('sweep.gstInvoiceAssured')}</span>
        </button>
      )}
      {onToggleDealsOnly && (
        <button
          type="button"
          data-testid="marketplace-filter-deals"
          aria-pressed={dealsOnly}
          className={`min-h-[44px] rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors border flex items-center gap-1.5 ${
            dealsOnly
              ? 'bg-rose-900 text-white border-rose-900'
              : 'bg-rose-50 text-rose-900 border-rose-200 hover:border-rose-400'
          }`}
          onClick={onToggleDealsOnly}
        >
          <span>{t('sweep.specialDeals')}</span>
        </button>
      )}
      {onToggleEcoCertified && (
        <button
          type="button"
          data-testid="marketplace-filter-eco-certified"
          aria-pressed={ecoCertified}
          className={`min-h-[44px] rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors border flex items-center gap-1.5 ${
            ecoCertified
              ? 'bg-emerald-900 text-white border-emerald-900'
              : 'bg-emerald-50 text-emerald-900 border-emerald-200 hover:border-emerald-400'
          }`}
          onClick={onToggleEcoCertified}
        >
          <span aria-hidden="true">🌿</span>
          <span>{t('marketplace.ecoCertified')}</span>
        </button>
      )}
      {pills.map(({ label, icon }) => {
        const isSelected = selectedList.some((l) => l.toLowerCase() === label.toLowerCase());
        return (
          <button
            key={label}
            type="button"
            data-testid={`marketplace-amenity-${label.toLowerCase().replace(/\s+/g, '-')}`}
            className={`min-h-[44px] rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors border flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cta-primary)] focus-visible:ring-offset-1 ${
              isSelected
                ? 'bg-black text-white border-black shadow-sm'
                : 'bg-bg-surface text-text-body border-border-subtle hover:border-border hover:bg-bg-muted/60'
            }`}
            aria-pressed={isSelected}
            onClick={() => onSelectAmenity(toggleSelectedAmenity(selectedAmenity, label))}
          >
            <span aria-hidden="true">{icon}</span>
            <span>{label}</span>
          </button>
        );
      })}
      {selectedAmenity && (
        <button
          type="button"
          className="text-xs text-text-muted hover:text-black underline ml-1"
          onClick={() => onSelectAmenity(null)}
        >
          {t('searchPage.clear')}
        </button>
      )}
    </div>
  );
}
