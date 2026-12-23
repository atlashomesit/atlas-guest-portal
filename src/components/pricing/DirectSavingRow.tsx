import type { ConnectedOtaComparisonDto } from '@/api/pricingClient';
import type { DirectPriceDisplay } from '@/utils/directBookingPrice';
import { directSavingsLabel } from '@/utils/directBookingPrice';
import { useTranslation } from '@/hooks/useTranslation';
import { mayShowStruckPrice, promoBadgeLabel } from '@/tenant/struckPrice';

/**
 * Founder ruling 2026-10-21: "₹5,998 (struck)  ₹4,499 / night · 25% off — booked direct" — the line that
 * shows the guest the direct-booking saving instead of only ever showing them the higher standard rate.
 * MRP-108: When live verified connected-OTA markups exist (`connectedOtaComparisons`), also displays an
 * honest live comparison strip derived strictly from real connected channels (zero fabricated OTA prices).
 * Renders nothing when there is neither a real direct saving nor a verified live connected-OTA comparison.
 */
export default function DirectSavingRow({
  display,
  formatAmount,
  connectedOtaComparisons,
  directTotalInr,
}: {
  display?: DirectPriceDisplay | null;
  formatAmount: (amount: number) => string;
  connectedOtaComparisons?: ConnectedOtaComparisonDto[] | null;
  directTotalInr?: number | null;
}) {
  const { t } = useTranslation();
  const hasDirectDiscount = Boolean(
    display && display.standardNightly != null && display.savingsPercent > 0,
  );
  const liveComparisons = Array.isArray(connectedOtaComparisons)
    ? connectedOtaComparisons.filter(
        (c) =>
          c &&
          typeof c.channelName === 'string' &&
          c.channelName.trim().length > 0 &&
          Number.isFinite(c.otaTotalInr) &&
          c.otaTotalInr > 0 &&
          Number.isFinite(c.directSavingsInr) &&
          c.directSavingsInr > 0,
      )
    : [];

  if (!hasDirectDiscount && liveComparisons.length === 0) return null;

  return (
    <div>
      {hasDirectDiscount && display && display.standardNightly != null && (
        <div
          data-testid="bw-direct-saving"
          style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: 8, marginBottom: 4, fontSize: 14 }}
        >
          {mayShowStruckPrice() && (
            <span
              data-testid="bw-standard-nightly"
              style={{ textDecoration: 'line-through', color: 'var(--text-muted, #6b5a55)' }}
            >
              <span className="sr-only">{t('marketplace.standardPrice')} </span>
              {formatAmount(display.standardNightly)}
            </span>
          )}
          <span data-testid="bw-real-nightly" style={{ fontWeight: 600, color: 'var(--text-primary, #3b1f1e)' }}>
            {formatAmount(display.realNightly)}
            <span style={{ fontWeight: 400, color: 'var(--text-muted, #6b5a55)' }}> / night</span>
          </span>
          {mayShowStruckPrice() && (
            <span data-testid="bw-saving-label" style={{ fontWeight: 600, color: '#b8472f' }}>
              {directSavingsLabel(display.savingsPercent)}
            </span>
          )}
          {display.appliedPromotionLabel && promoBadgeLabel(display.appliedPromotionLabel, display.standardNightly ?? 0, display.realNightly) && (
            <span
              data-testid="merchandising-deal-badge"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                padding: '2px 8px',
                borderRadius: 999,
                background: '#ecfdf5',
                border: '1px solid #a7f3d0',
                color: '#065f46',
                fontSize: 12,
                fontWeight: 600,
              }}
            >
              {promoBadgeLabel(display.appliedPromotionLabel, display.standardNightly ?? 0, display.realNightly)}
            </span>
          )}
        </div>
      )}
      {liveComparisons.length > 0 && (
        <div
          data-testid="bw-live-ota-comparison"
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 4,
            marginBottom: 6,
            padding: '6px 10px',
            borderRadius: 8,
            background: '#ecfdf5',
            border: '1px solid #a7f3d0',
            color: '#065f46',
            fontSize: 12,
            lineHeight: 1.4,
          }}
        >
          {liveComparisons.map((c) => {
            const directAmt =
              directTotalInr != null && directTotalInr > 0
                ? directTotalInr
                : Math.max(0, c.otaTotalInr - c.directSavingsInr);
            return (
              <div key={c.channelName} data-testid={`bw-live-ota-row-${c.channelName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}>
                <strong>{t('sweep.save2', { formatAmount: formatAmount(Math.round(c.directSavingsInr)) })}</strong> vs {c.channelName} ({formatAmount(Math.round(c.otaTotalInr))})
                {directAmt > 0 ? ` · Book direct ${formatAmount(Math.round(directAmt))}` : ''}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
