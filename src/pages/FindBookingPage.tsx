import React, { useState } from 'react';
import { buildApiUrl, getApiHeaders } from '@/api/client';
import SEO from '@/components/SEO';
import { useTranslation } from '@/i18n';
import { isMarketplaceMode } from '@/tenant/tenantResolver';

/**
 * GUEST-175: Public "Find my booking" self-service lookup that triggers a rate-limited
 * resend of the signed stay-hub link without exposing booking PII or enumeration signals.
 */
export default function FindBookingPage() {
  const { t } = useTranslation();
  const [bookingRef, setBookingRef] = useState('');
  const [contact, setContact] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const cleanRef = bookingRef.trim();
    const cleanContact = contact.trim();
    if (!cleanRef || !cleanContact) {
      setError(t('w4d3.findBookingValidation'));
      return;
    }
    setSubmitting(true);
    setError(null);
    setSubmitted(false);
    try {
      // STAY-015: On shared atlastays.com (marketplace mode), omit X-Tenant-Slug so
      // POST /api/public/bookings/resend-link resolves across all hosts rather than scoping
      // to Tenant 1 ("atlas"). Host custom domains & subdomains keep X-Tenant-Slug for strict isolation.
      const apiHeaders = getApiHeaders();
      if (isMarketplaceMode()) {
        delete apiHeaders['X-Tenant-Slug'];
      }
      const res = await fetch(buildApiUrl('/api/public/bookings/resend-link'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          ...apiHeaders,
        },
        body: JSON.stringify({
          bookingRef: cleanRef,
          phoneOrEmail: cleanContact,
        }),
      });
      if (!res.ok) {
        setError(t('w4d3.findBookingError'));
        return;
      }
      setSubmitted(true);
    } catch {
      setError(t('w4d3.findBookingError'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-8 sm:py-12" data-testid="find-booking-page">
      <SEO title={t('w4d3.findBookingTitle')} description={t('w4d3.findBookingSubtitle')} noindex />
      <div className="rounded-2xl border border-border-subtle bg-bg-surface p-6 shadow-level1">
        <h1 className="text-xl font-bold text-text-primary">{t('w4d3.findBookingTitle')}</h1>
        <p className="mt-1.5 text-sm text-text-secondary">{t('w4d3.findBookingSubtitle')}</p>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 space-y-4">
          <div>
            <label htmlFor="find-booking-ref" className="mb-1 block text-xs font-medium text-text-primary">
              {t('w4d3.findBookingRefLabel')}
            </label>
            <input
              id="find-booking-ref"
              data-testid="find-booking-ref-input"
              type="text"
              value={bookingRef}
              onChange={(e) => {
                setBookingRef(e.target.value);
                if (error) setError(null);
              }}
              placeholder={t('w4d3.findBookingRefPlaceholder')}
              className="min-h-[44px] w-full rounded-lg border border-border-subtle bg-bg-page px-3 py-2 text-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
            />
          </div>

          <div>
            <label htmlFor="find-booking-contact" className="mb-1 block text-xs font-medium text-text-primary">
              {t('w4d3.findBookingContactLabel')}
            </label>
            <input
              id="find-booking-contact"
              data-testid="find-booking-contact-input"
              type="text"
              value={contact}
              onChange={(e) => {
                setContact(e.target.value);
                if (error) setError(null);
              }}
              placeholder={t('w4d3.findBookingContactPlaceholder')}
              className="min-h-[44px] w-full rounded-lg border border-border-subtle bg-bg-page px-3 py-2 text-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
            />
          </div>

          {error && (
            <p role="alert" data-testid="find-booking-error" className="text-xs font-medium text-red-700">
              {error}
            </p>
          )}

          {submitted && (
            <div
              role="status"
              data-testid="find-booking-success"
              className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-medium text-emerald-900"
            >
              {t('w4d3.findBookingSuccess')}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            data-testid="find-booking-submit"
            className="min-h-[44px] w-full rounded-lg bg-brand-primary px-4 py-2.5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60"
          >
            {submitting ? t('w4d3.findBookingSending') : t('w4d3.findBookingSubmit')}
          </button>
        </form>
      </div>
    </div>
  );
}
