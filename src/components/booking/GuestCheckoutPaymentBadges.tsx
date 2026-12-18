import React from 'react';
import { PAYMENT_METHOD_BADGES } from './paymentMethodBadges';
import { useTranslation } from '@/hooks/useTranslation';

export interface GuestCheckoutPaymentBadgesProps {
  className?: string;
  paymentMethodOrder?: string[] | null;
  defaultPaymentMethod?: string | null;
}

const RAIL_LABEL_KEYS: Record<string, string> = {
  upi_intent: 'w4d3.railUpiIntent',
  upi_qr: 'w4d3.railUpiQr',
  card: 'w4d3.railCard',
  netbanking: 'w4d3.railNetbanking',
  wallet: 'w4d3.railWallet',
};

export const GuestCheckoutPaymentBadges: React.FC<GuestCheckoutPaymentBadgesProps> = React.memo(
  ({ className, paymentMethodOrder, defaultPaymentMethod }) => {
    const { t } = useTranslation();
    const customOrder = Array.isArray(paymentMethodOrder)
      ? paymentMethodOrder.filter((code) => Boolean(RAIL_LABEL_KEYS[code]))
      : [];

    return (
      <div
        className={`gd-pay-rail${className ? ` ${className}` : ''}`}
        data-testid="checkout-payment-rail-badges"
        aria-label={t('sweep.supportedPaymentMethods')}
      >
        <span className="gd-pay-rail-label">{t('bookingWidget.payWith')}</span>
        <div className="gd-pay-rail-badges" role="list" aria-label={t('sweep.availablePaymentMethods')}>
          {customOrder.length > 0
            ? customOrder.map((code) => {
                const isDefault = defaultPaymentMethod === code;
                const label = t(RAIL_LABEL_KEYS[code]);
                return (
                  <span
                    key={code}
                    role="listitem"
                    className={`gd-pay-mark gd-pay-mark--${code}${isDefault ? ' ring-1 ring-brand-primary font-semibold' : ''}`}
                    aria-label={label}
                    data-testid={`payment-rail-${code}`}
                    data-default-rail={isDefault ? 'true' : undefined}
                  >
                    {label}
                    {isDefault && (
                      <span className="ml-1 rounded bg-brand-primary/15 px-1 py-0.5 text-[10px] text-brand-primary">
                        {t('w4d3.railRecommended')}
                      </span>
                    )}
                  </span>
                );
              })
            : PAYMENT_METHOD_BADGES.map((badge) => (
                <span
                  key={badge.id}
                  role="listitem"
                  className={`gd-pay-mark gd-pay-mark--${badge.id}${badge.id === 'razorpay' ? ' razorpay' : ''}`}
                  aria-label={badge.label}
                  data-testid={`payment-badge-${badge.id}`}
                >
                  {badge.name}
                </span>
              ))}
        </div>
      </div>
    );
  },
);

export default GuestCheckoutPaymentBadges;
