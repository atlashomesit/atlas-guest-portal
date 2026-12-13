import React from 'react';
import { PAYMENT_METHOD_BADGES } from './paymentMethodBadges';
import { useTranslation } from '@/hooks/useTranslation';

export interface GuestCheckoutPaymentBadgesProps {
  className?: string;
}

export const GuestCheckoutPaymentBadges: React.FC<GuestCheckoutPaymentBadgesProps> = React.memo(({ className }) => {
  const { t } = useTranslation();
  return (
    <div
      className={`gd-pay-rail${className ? ` ${className}` : ''}`}
      data-testid="checkout-payment-rail-badges"
      aria-label={t('sweep.supportedPaymentMethods')}
    >
      <span className="gd-pay-rail-label">{t('bookingWidget.payWith')}</span>
      <div className="gd-pay-rail-badges" role="list" aria-label={t('sweep.availablePaymentMethods')}>
        {PAYMENT_METHOD_BADGES.map((badge) => (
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
});

export default GuestCheckoutPaymentBadges;
