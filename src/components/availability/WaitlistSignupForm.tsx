import React, { useState } from 'react';
import { buildApiUrl, getApiHeaders } from '@/api/client';
import { getTenantContext } from '@/tenant/tenantContext';
import { getTenantSlug } from '@/tenant/tenantResolver';
import { getCurrentLanguage } from '@/i18n/i18n';
import { clampMin, toEditableInt } from '@/utils/numericInput';
import { useTranslation } from '@/hooks/useTranslation';
import { serverReason } from '@/utils/serverReason';

export interface WaitlistSignupFormProps {
  listingId?: number | null;
  checkinDate: string;
  checkoutDate: string;
  guestsCount?: number;
  roomsRequested?: number;
  onDatesActuallyFree?: () => void;
}

/**
 * BNB-092: "Tell me if this opens" public website waitlist signup shown when dates are full.
 * Posts to POST /api/public/waitlist with explicit consent and handles 409 DATES_FREE_NOW honestly.
 */
export const WaitlistSignupForm: React.FC<WaitlistSignupFormProps> = ({
  listingId = null,
  checkinDate,
  checkoutDate,
  guestsCount = 2,
  roomsRequested: initialRooms = 1,
  onDatesActuallyFree,
}) => {
  const { t } = useTranslation();
  const [guestName, setGuestName] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [guestEmail, setGuestEmail] = useState('');
  const [rooms, setRooms] = useState<number | ''>(Math.max(1, initialRooms));
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [datesFreeMessage, setDatesFreeMessage] = useState<string | null>(null);
  const [joined, setJoined] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (!guestName.trim()) {
      setError(t('r5.quickPay.enterName'));
      return;
    }
    if (!guestPhone.trim() && !guestEmail.trim()) {
      setError(t('sweep.pleaseEnterYourPhoneNumberOr'));
      return;
    }
    if (!consentAccepted) {
      setError(t('sweep.pleaseTickTheBoxToAgree'));
      return;
    }

    setSubmitting(true);
    setError(null);
    setDatesFreeMessage(null);
    try {
      const tenantSlug = getTenantContext()?.slug || getTenantSlug() || undefined;
      const res = await fetch(buildApiUrl('/api/public/waitlist'), {
        method: 'POST',
        headers: { ...getApiHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({
          listingId: listingId ?? null,
          checkinDate,
          checkoutDate,
          guestsCount: Math.max(1, guestsCount),
          roomsRequested: Math.min(10, clampMin(rooms, 1)),
          guestName: guestName.trim(),
          guestPhone: guestPhone.trim() || null,
          guestEmail: guestEmail.trim() || null,
          consentAccepted,
          preferredLanguage: getCurrentLanguage(),
          tenantSlug,
        }),
      });
      const data = await res.json().catch(() => null);
      if (res.status === 409) {
        setDatesFreeMessage(serverReason(data) ?? t('sweep.goodNewsRoomsAreFreeFor'));
        onDatesActuallyFree?.();
        return;
      }
      if (!res.ok) {
        setError(serverReason(data) ?? t('sweep.couldNotAddYouToThe'));
        return;
      }
      setJoined(true);
    } catch {
      setError(t('sweep.couldNotConnectRightNowPlease'));
    } finally {
      setSubmitting(false);
    }
  };

  if (joined) {
    return (
      <div
        className="mx-auto mt-6 max-w-lg rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-left text-emerald-950"
        role="status"
        data-testid="waitlist-signup-success"
      >
        <h3 className="text-base font-bold">{t('sweep.youReOnTheWaitingList')}</h3>
        <p className="mt-1 text-sm">
          {t('sweep.ifARoomOpensFor')} <strong>{checkinDate}</strong> to <strong>{checkoutDate}</strong>, {t('sweep.weLlSendYouOneAlert')}
        </p>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="mx-auto mt-6 max-w-lg rounded-2xl border border-border-subtle bg-bg-surface p-5 text-left shadow-sm space-y-3"
      data-testid="waitlist-signup-form"
    >
      <div>
        <h3 className="text-base font-bold text-text-primary">{t('sweep.tellMeIfThisOpens')}</h3>
        <p className="mt-0.5 text-xs text-text-muted">{t('sweep.datesFullToLeaveYourContact', { checkinDate, checkoutDate })}</p>
      </div>

      {error && (
        <div className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700" role="alert">
          {error}
        </div>
      )}
      {datesFreeMessage && (
        <div className="rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-800" role="status" data-testid="waitlist-dates-free">
          {datesFreeMessage}
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="wl-name" className="block text-xs font-medium text-text-primary">{t('sweep.yourName')}</label>
          <input
            id="wl-name"
            type="text"
            required
            value={guestName}
            onChange={(e) => setGuestName(e.target.value)}
            className="mt-1 min-h-[44px] w-full rounded-xl border border-border-subtle px-3 py-2 text-sm"
            placeholder={t('sweep.meeraNair')}
          />
        </div>
        <div>
          <label htmlFor="wl-rooms" className="block text-xs font-medium text-text-primary">{t('sweep.roomsNeeded')}</label>
          <input
            id="wl-rooms"
            type="number"
            min={1}
            max={10}
            value={rooms}
            onChange={(e) => setRooms(toEditableInt(e.target.value))}
            onBlur={() => setRooms(Math.min(10, clampMin(rooms, 1)))}
            className="mt-1 min-h-[44px] w-full rounded-xl border border-border-subtle px-3 py-2 text-sm"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="wl-phone" className="block text-xs font-medium text-text-primary">Phone / WhatsApp</label>
          <input
            id="wl-phone"
            type="tel"
            value={guestPhone}
            onChange={(e) => setGuestPhone(e.target.value)}
            className="mt-1 min-h-[44px] w-full rounded-xl border border-border-subtle px-3 py-2 text-sm"
            placeholder="+91 98765 43210"
          />
        </div>
        <div>
          <label htmlFor="wl-email" className="block text-xs font-medium text-text-primary">{t('checkout.email')}</label>
          <input
            id="wl-email"
            type="email"
            value={guestEmail}
            onChange={(e) => setGuestEmail(e.target.value)}
            className="mt-1 min-h-[44px] w-full rounded-xl border border-border-subtle px-3 py-2 text-sm"
            placeholder={t('sweep.meeraExampleCom')}
          />
        </div>
      </div>

      <label className="flex items-start gap-2 text-xs text-text-primary cursor-pointer">
        <input
          type="checkbox"
          checked={consentAccepted}
          onChange={(e) => setConsentAccepted(e.target.checked)}
          data-testid="waitlist-consent-checkbox"
          className="mt-0.5 h-4 w-4 rounded border-gray-300"
        />
        <span>{t('sweep.iAgreeToReceiveOneAlert')}</span>
      </label>

      <button
        type="submit"
        disabled={submitting}
        data-testid="waitlist-submit-btn"
        className="w-full min-h-[44px] rounded-xl bg-cta-primary px-4 py-2.5 text-sm font-semibold text-[var(--text-on-cta)] hover:bg-cta-secondary disabled:opacity-50"
      >
        {submitting ? 'Joining waiting list...' : 'Tell me if this opens'}
      </button>
    </form>
  );
};
