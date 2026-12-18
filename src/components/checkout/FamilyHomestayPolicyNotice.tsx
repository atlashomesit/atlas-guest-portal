import React from 'react';
import { Home } from 'lucide-react';
import { useTranslation } from '@/hooks/useTranslation';

/**
 * Warm, empathetic, non-blocking expectation notice shown on guest checkout right
 * above the consent/pay block. Explains how small independent family-run homestays
 * handle strict no-refund bookings, best-effort resell refunds, and travel insurance.
 */
export const FamilyHomestayPolicyNotice: React.FC = () => {
  const { t } = useTranslation();

  return (
    <section
      aria-labelledby="checkout-family-homestay-policy-heading"
      data-testid="checkout-family-homestay-policy-notice"
      className="mt-5 mb-4 w-full rounded-xl border border-amber-200/90 bg-amber-50/70 p-4 text-left shadow-xs"
    >
      <div className="flex items-start gap-2.5">
        <Home
          className="mt-0.5 h-4 w-4 shrink-0 text-amber-700"
          aria-hidden="true"
        />
        <div className="min-w-0 space-y-2">
          <h3
            id="checkout-family-homestay-policy-heading"
            className="text-sm font-semibold text-text-primary leading-snug break-words"
          >
            {t('checkout.familyHomestayPolicyHeading')}
          </h3>
          <p className="text-xs text-text-secondary leading-relaxed break-words">
            {t('checkout.familyHomestayPolicyBody')}
          </p>
          <p className="text-xs text-text-secondary leading-relaxed break-words">
            <strong className="font-semibold text-text-primary">
              {t('checkout.familyHomestayPolicyPromiseLabel')}
            </strong>{' '}
            {t('checkout.familyHomestayPolicyPromiseBody')}
          </p>
        </div>
      </div>
    </section>
  );
};

export default FamilyHomestayPolicyNotice;
