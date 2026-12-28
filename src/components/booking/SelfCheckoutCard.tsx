import React, { useEffect, useMemo, useState } from 'react';
import { LogOut, CheckCircle2, Star, CreditCard, Sparkles, RefreshCw, AlertTriangle } from 'lucide-react';
import { buildApiUrl, getApiHeaders } from '@/api/client';
import { toISODate } from '@/utils/dateRange';
import { toSafeRedirectUrl } from '@/utils/safeUrl';
import { translate, useTranslation } from '@/i18n';
import { guestErrorText, serverReason } from '@/utils/serverReason';

const DEFAULT_CHECKOUT_ITEM_KEYS = [
  'selfCheckout.defaultItemKeys',
  'selfCheckout.defaultItemLights',
  'selfCheckout.defaultItemLocks',
] as const;

const WINDOWS_TO_IANA_TZ: Record<string, string> = {
  'india standard time': 'Asia/Kolkata',
  'eastern standard time': 'America/New_York',
  'central standard time': 'America/Chicago',
  'mountain standard time': 'America/Denver',
  'pacific standard time': 'America/Los_Angeles',
  'gmt standard time': 'Europe/London',
  'utc': 'UTC',
  'singapore standard time': 'Asia/Singapore',
  'arabian standard time': 'Asia/Dubai',
  'aus eastern standard time': 'Australia/Sydney',
  'tokyo standard time': 'Asia/Tokyo',
  'se asia standard time': 'Asia/Bangkok',
  'w. europe standard time': 'Europe/Berlin',
  'romance standard time': 'Europe/Paris',
};

function resolveIanaTimezone(propertyTimezoneId?: string | null): string {
  const raw = (propertyTimezoneId ?? '').trim();
  if (!raw) return 'Asia/Kolkata';
  const mapped = WINDOWS_TO_IANA_TZ[raw.toLowerCase()] ?? raw;
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone: mapped });
    return mapped;
  } catch {
    return 'Asia/Kolkata';
  }
}

/**
 * Returns YYYY-MM-DD in the property's local IANA (or mapped Windows) timezone.
 * STAY-017-FE: avoids hardcoded browser/IST offset when propertyTimezoneId is provided.
 */
export function getDateIsoInTimezone(now: Date = new Date(), propertyTimezoneId?: string | null): string {
  const tz = resolveIanaTimezone(propertyTimezoneId);
  try {
    const formatted = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now);
    if (/^\d{4}-\d{2}-\d{2}$/.test(formatted)) return formatted;
  } catch {
    // fall through to Luxon IST fallback
  }
  return toISODate(now);
}

/**
 * STAY-017-FE: True when today in the property's local timezone matches the booking's checkout date (YYYY-MM-DD).
 */
export function isDepartureDayInPropertyTimezone(
  checkoutDateIso?: string | null,
  propertyTimezoneId?: string | null,
  now: Date = new Date(),
): boolean {
  if (!checkoutDateIso) return false;
  const normalized = checkoutDateIso.trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(normalized)) return false;
  return normalized === getDateIsoInTimezone(now, propertyTimezoneId);
}

/**
 * Returns YYYY-MM-DD in Asia/Kolkata (IST) for the given Date.
 */
export function getIstDateIso(now: Date = new Date()): string {
  return getDateIsoInTimezone(now, 'Asia/Kolkata');
}

/**
 * True when today in IST matches the booking's checkout date (YYYY-MM-DD).
 */
export function isDepartureDayIst(checkoutDateIso?: string | null, now: Date = new Date()): boolean {
  return isDepartureDayInPropertyTimezone(checkoutDateIso, 'Asia/Kolkata', now);
}

export function parseCheckoutChecklist(raw?: string | null): string[] {
  const defaults = DEFAULT_CHECKOUT_ITEM_KEYS.map((k) => translate(k));
  if (!raw?.trim()) return defaults;
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.replace(/^[\s\-•*·\d.)]+/, '').trim())
    .filter(Boolean);
  return lines.length > 0 ? lines.slice(0, 8) : defaults;
}

export interface SelfCheckoutCardProps {
  bookingId: number | string;
  token?: string | null;
  status: string;
  checkoutDateIso?: string | null;
  /** STAY-017-FE: Property's IANA/Windows timezone ID for local departure-day evaluation. */
  propertyTimezoneId?: string | null;
  /** Optional server-computed departure-day flag (overrides local timezone comparison when boolean). */
  isDepartureDay?: boolean;
  guidebookCheckoutChecklistText?: string | null;
  guestReportedCheckoutAtUtc?: string | null;
  /** Server-computed balance due (GuestBalance.For -> OTA-prepaid is always 0). */
  balanceDue?: number;
  currency?: string;
  paymentUrl?: string | null;
  now?: Date;
}

/**
 * GUEST-087 / GUEST-105 / GUEST-135: Departure-day "I have checked out" self-checkout card.
 * - Shows server-computed balance (OTA-prepaid = 0).
 * - Opening the payment link NEVER marks the balance settled; only a server re-check confirming balanceDue <= 0 does.
 * - Checkout is never blocked by an unpaid balance; it completes honestly and notifies the host in the inbox.
 */
export const SelfCheckoutCard: React.FC<SelfCheckoutCardProps> = ({
  bookingId,
  token,
  status,
  checkoutDateIso,
  propertyTimezoneId,
  isDepartureDay,
  guidebookCheckoutChecklistText,
  guestReportedCheckoutAtUtc,
  balanceDue = 0,
  currency = 'INR',
  paymentUrl,
  now,
}) => {
  const { t, language } = useTranslation();
  const items = useMemo(
    () => parseCheckoutChecklist(guidebookCheckoutChecklistText),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- recompute default translated checklist when language changes
    [guidebookCheckoutChecklistText, language],
  );
  const [checked, setChecked] = useState<Record<number, boolean>>({});
  const [rating, setRating] = useState<number>(0);
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [checkingPayment, setCheckingPayment] = useState(false);
  const [currentBalance, setCurrentBalance] = useState<number>(Math.max(0, balanceDue));
  const [paymentLinkOpened, setPaymentLinkOpened] = useState(false);
  const [balanceDueAtCheckout, setBalanceDueAtCheckout] = useState<number>(0);
  const [cleanerNotified, setCleanerNotified] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [checkedOutAt, setCheckedOutAt] = useState<string | null>(guestReportedCheckoutAtUtc ?? null);

  useEffect(() => {
    setCurrentBalance(Math.max(0, balanceDue));
  }, [balanceDue]);

  const balanceSettled = currentBalance <= 0;

  const normalizedStatus = (status || '').toLowerCase();
  const eligibleStatus = normalizedStatus === 'confirmed' || normalizedStatus === 'checkedin' || normalizedStatus === 'checked_in';
  const departureDayMatches =
    typeof isDepartureDay === 'boolean'
      ? isDepartureDay
      : isDepartureDayInPropertyTimezone(checkoutDateIso, propertyTimezoneId, now);
  const showCard = Boolean(checkedOutAt) || (eligibleStatus && departureDayMatches);

  if (!showCard) return null;

  const toggleItem = (idx: number) => {
    setChecked((prev) => ({ ...prev, [idx]: !prev[idx] }));
  };

  const handleOpenPayLink = () => {
    setError(null);
    const safeUrl = toSafeRedirectUrl(paymentUrl);
    if (safeUrl) {
      window.open(safeUrl, '_blank', 'noopener,noreferrer');
      // GUEST-135: Opening the link MUST NOT mark the balance settled.
      setPaymentLinkOpened(true);
    } else {
      setError(t('selfCheckout.payLinkUnavailable'));
    }
  };

  const handleRefreshPaymentStatus = async () => {
    if (checkingPayment) return;
    setError(null);
    setCheckingPayment(true);
    try {
      const qs = token ? `?t=${encodeURIComponent(token)}` : '';
      const res = await fetch(buildApiUrl(`/api/guest/bookings/${bookingId}/summary${qs}`), {
        headers: getApiHeaders(),
      });
      if (!res.ok) {
        setError(t('selfCheckout.verifyPaymentError'));
        return;
      }
      const data = await res.json().catch(() => null);
      if (data && typeof data.balanceDue === 'number') {
        setCurrentBalance(Math.max(0, data.balanceDue));
      }
    } catch {
      setError(t('selfCheckout.serverReachError'));
    } finally {
      setCheckingPayment(false);
    }
  };

  const handleConfirmCheckout = async () => {
    if (submitting || checkedOutAt) return;
    setError(null);
    setSubmitting(true);
    try {
      const qs = token ? `?t=${encodeURIComponent(token)}` : '';
      const checkedItems = items.filter((_, i) => Boolean(checked[i]));
      const res = await fetch(buildApiUrl(`/api/public/bookings/${bookingId}/guest-checkout${qs}`), {
        method: 'POST',
        headers: {
          ...getApiHeaders(),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          completedChecklistItems: checkedItems,
          checkedItems,
          rating: rating > 0 ? rating : undefined,
          note: note.trim() || undefined,
          notifyHousekeeping: true,
        }),
      });
      if (!res.ok) {
        throw new Error(serverReason(await res.json().catch(() => null)) ?? t('selfCheckout.recordCheckoutError'));
      }
      const data = await res.json().catch(() => null);
      const serverBalance = typeof data?.balanceDue === 'number' ? Math.max(0, data.balanceDue) : currentBalance;
      setCurrentBalance(serverBalance);
      setBalanceDueAtCheckout(data?.balanceDueAtCheckout ? serverBalance : 0);
      if (typeof data?.cleanerNotified === 'boolean') {
        setCleanerNotified(data.cleanerNotified);
      }
      setCheckedOutAt(data?.guestReportedCheckoutAtUtc || new Date().toISOString());
    } catch (err) {
      setError(guestErrorText(err, t('selfCheckout.recordCheckoutError')));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section
      className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-5 space-y-4"
      data-testid="self-checkout-card"
      aria-label={t('selfCheckout.ariaLabel')}
    >
      <div className="flex items-center gap-2">
        <LogOut className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
        <h2 className="text-sm font-semibold text-text-primary">{t('selfCheckout.title')}</h2>
      </div>

      {checkedOutAt ? (
        <div
          className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900"
          data-testid="self-checkout-confirmed"
        >
          <div className="flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-1">
              <p className="font-semibold">{t('selfCheckout.confirmedTitle')}</p>
              <p className="text-emerald-800">{t('selfCheckout.confirmedBody')}</p>
              {cleanerNotified === false ? (
                <span
                  className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-900"
                  data-testid="housekeeping-queued-badge"
                >
                  <Sparkles className="w-3 h-3" aria-hidden="true" />
                  {t('selfCheckout.housekeepingQueued')}
                </span>
              ) : (
                <span
                  className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-900"
                  data-testid="housekeeping-notified-badge"
                >
                  <Sparkles className="w-3 h-3" aria-hidden="true" />
                  {t('selfCheckout.cleanerNotified')}
                </span>
              )}
            </div>
          </div>
          {balanceDueAtCheckout > 0 && (
            <div
              data-testid="self-checkout-unpaid-notice"
              className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-amber-950"
            >
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
              <p>
                {t('selfCheckout.balanceDueAtCheckout')}: <strong>{currency} {balanceDueAtCheckout}</strong>. {t('selfCheckout.hostAlertedSettlement')}
              </p>
            </div>
          )}
        </div>
      ) : (
        <>
          <p className="text-xs text-text-secondary">
            {t('selfCheckout.subtitle')}
          </p>

          {!balanceSettled && (
            <div
              className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5"
              data-testid="self-checkout-balance-banner"
            >
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div className="text-xs text-amber-950">
                  <p className="font-semibold">{t('selfCheckout.balanceDue')}</p>
                  <p className="text-amber-800" data-testid="self-checkout-balance-amount">
                    {currency} {currentBalance}
                  </p>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={handleOpenPayLink}
                    data-testid="self-checkout-settle-btn"
                    className="shrink-0 inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
                  >
                    <CreditCard className="w-3.5 h-3.5" aria-hidden="true" />
                    {t('selfCheckout.settleBalance')}
                  </button>
                  {paymentLinkOpened && (
                    <button
                      type="button"
                      disabled={checkingPayment}
                      onClick={() => void handleRefreshPaymentStatus()}
                      data-testid="self-checkout-refresh-balance"
                      className="shrink-0 inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-amber-400 bg-white px-3 py-1.5 text-xs font-semibold text-amber-950 hover:bg-amber-100 disabled:opacity-50"
                    >
                      <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                      {checkingPayment ? t('selfCheckout.checking') : t('selfCheckout.checkPaymentStatus')}
                    </button>
                  )}
                </div>
              </div>
              {paymentLinkOpened && (
                <p className="text-[11px] text-amber-900" data-testid="self-checkout-payment-pending-note">
                  {t('selfCheckout.paymentLinkOpenedNote')}
                </p>
              )}
            </div>
          )}

          {balanceSettled && paymentLinkOpened && (
            <div
              data-testid="self-checkout-balance-settled-badge"
              className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-900"
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
              {t('selfCheckout.balanceSettled')}
            </div>
          )}

          <div className="space-y-2" data-testid="self-checkout-checklist">
            {items.map((item, idx) => (
              <label key={`${idx}-${item}`} className="flex items-start gap-2.5 text-xs text-text-primary cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(checked[idx])}
                  onChange={() => toggleItem(idx)}
                  className="mt-0.5 h-4 w-4 rounded border-border-strong accent-emerald-600"
                  data-testid={`self-checkout-item-${idx}`}
                />
                <span>{item}</span>
              </label>
            ))}
          </div>

          <div className="pt-2 border-t border-emerald-200/70 space-y-2">
            <div className="text-xs font-medium text-text-secondary">{t('selfCheckout.howWasStay')}</div>
            <div className="flex items-center gap-1" role="radiogroup" aria-label={t('selfCheckout.stayRating')}>
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  type="button"
                  onClick={() => setRating(star)}
                  aria-label={`${star} star${star === 1 ? '' : 's'}`}
                  aria-pressed={rating === star}
                  className="p-1 rounded hover:bg-emerald-100/70"
                  data-testid={`self-checkout-star-${star}`}
                >
                  <Star
                    className={`w-5 h-5 ${star <= rating ? 'fill-amber-400 text-amber-500' : 'text-text-muted'}`}
                    aria-hidden="true"
                  />
                </button>
              ))}
            </div>

            <textarea
              rows={2}
              maxLength={300}
              placeholder={t('selfCheckout.notePlaceholder')}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="w-full rounded-lg border border-border-strong bg-bg-surface px-3 py-2 text-xs text-text-primary"
              data-testid="self-checkout-note"
            />
          </div>

          {error && (
            <p className="text-xs text-red-600" role="alert" data-testid="self-checkout-error">
              {error}
            </p>
          )}

          <button
            type="button"
            disabled={submitting}
            onClick={handleConfirmCheckout}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
            data-testid="self-checkout-confirm-btn"
          >
            <LogOut className="w-4 h-4" aria-hidden="true" />
            {submitting ? t('selfCheckout.confirmingCheckout') : t('selfCheckout.confirmCheckoutBtn')}
          </button>
        </>
      )}
    </section>
  );
};
