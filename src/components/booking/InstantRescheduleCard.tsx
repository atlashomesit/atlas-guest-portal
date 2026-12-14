import React, { useState } from 'react';
import { buildApiUrl, getApiHeaders } from '@/api/client';
import { formatCurrency } from '@/utils/formatting';
import { useTranslation } from '@/hooks/useTranslation';

export interface InstantRescheduleQuote {
  eligible: boolean;
  reason?: string | null;
  newTotalInr: number;
  paidTotalInr: number;
  deltaInr: number;
  newCheckIn: string;
  newCheckOut: string;
}

export interface InstantRescheduleCardProps {
  bookingId: number | string;
  token?: string | null;
  currentCheckIn?: string | null;
  currentCheckOut?: string | null;
  onRescheduled?: (newCheckIn: string, newCheckOut: string) => void;
}

/**
 * GUEST-117: Instant self-service reschedule for eligible flexible direct bookings
 * with exact all-in price difference and online confirmation.
 */
export const InstantRescheduleCard: React.FC<InstantRescheduleCardProps> = ({
  bookingId,
  token,
  currentCheckIn,
  currentCheckOut,
  onRescheduled,
}) => {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [newCheckIn, setNewCheckIn] = useState(currentCheckIn || '');
  const [newCheckOut, setNewCheckOut] = useState(currentCheckOut || '');
  const [loading, setLoading] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [quote, setQuote] = useState<InstantRescheduleQuote | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmedMsg, setConfirmedMsg] = useState<string | null>(null);

  const authQuery = token ? `?t=${encodeURIComponent(token)}` : '';

  const handleCheckQuote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCheckIn || !newCheckOut) {
      setError(t('sweep.pleaseSelectBothCheckInAnd'));
      return;
    }
    setLoading(true);
    setError(null);
    setQuote(null);
    try {
      const res = await fetch(
        buildApiUrl(`/api/public/bookings/${bookingId}/reschedule-quote${authQuery}`),
        {
          method: 'POST',
          headers: { ...getApiHeaders(), 'Content-Type': 'application/json' },
          body: JSON.stringify({ newCheckIn, newCheckOut }),
        },
      );
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setError(body?.error || body?.message || t('sweep.couldNotQuoteTheseDatesYou'));
        return;
      }
      const data: InstantRescheduleQuote = await res.json();
      setQuote(data);
    } catch {
      setError(t('sweep.unableToCheckRescheduleAvailabilityRight'));
    } finally {
      setLoading(false);
    }
  };

  const handleConfirm = async () => {
    if (!quote || !quote.eligible) return;
    setConfirming(true);
    setError(null);
    try {
      const res = await fetch(
        buildApiUrl(`/api/public/bookings/${bookingId}/reschedule-confirm${authQuery}`),
        {
          method: 'POST',
          headers: { ...getApiHeaders(), 'Content-Type': 'application/json' },
          body: JSON.stringify({ newCheckIn: quote.newCheckIn, newCheckOut: quote.newCheckOut }),
        },
      );
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setError(body?.error || body?.message || t('sweep.couldNotConfirmReschedule'));
        return;
      }
      setConfirmedMsg(`Your stay has been rescheduled to ${quote.newCheckIn} – ${quote.newCheckOut}.`);
      onRescheduled?.(quote.newCheckIn, quote.newCheckOut);
    } catch {
      setError(t('sweep.unableToConfirmRescheduleRightNow'));
    } finally {
      setConfirming(false);
    }
  };

  return (
    <section
      data-testid="instant-reschedule-card"
      className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-3 shadow-sm"
    >
      <div className="flex items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-bold text-slate-900">{t('searchPage.changeDates')}</h3>
          <p className="text-xs text-slate-600">
            {t('sweep.flexibleDirectBookingsCanRescheduleInsta')}
          </p>
        </div>
        <button
          type="button"
          data-testid="instant-reschedule-toggle"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
          className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-50"
        >
          {open ? 'Close' : 'Change dates'}
        </button>
      </div>

      {confirmedMsg && (
        <div role="status" data-testid="instant-reschedule-confirmed" className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-sm text-emerald-900 font-medium">
          {confirmedMsg}
        </div>
      )}

      {open && !confirmedMsg && (
        <form onSubmit={handleCheckQuote} className="space-y-3 pt-2 border-t border-slate-100">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block text-xs font-medium text-slate-700">
              {t('confirmation.newCheckIn')}
              <input
                type="date"
                data-testid="reschedule-checkin-input"
                value={newCheckIn}
                onChange={(e) => setNewCheckIn(e.target.value)}
                className="mt-1 w-full min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm"
              />
            </label>
            <label className="block text-xs font-medium text-slate-700">
              {t('confirmation.newCheckOut')}
              <input
                type="date"
                data-testid="reschedule-checkout-input"
                value={newCheckOut}
                onChange={(e) => setNewCheckOut(e.target.value)}
                className="mt-1 w-full min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm"
              />
            </label>
          </div>

          {error && (
            <p role="alert" data-testid="reschedule-error" className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-2.5">
              {error}
            </p>
          )}

          <button
            type="submit"
            data-testid="reschedule-check-quote-btn"
            disabled={loading}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold disabled:opacity-50"
          >
            {loading ? 'Checking availability...' : 'Check new dates & price'}
          </button>

          {quote && (
            <div data-testid="reschedule-quote-result" className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
              {quote.eligible ? (
                <>
                  <p className="text-sm font-semibold text-slate-900">{t('sweep.newTotal', { formatCurrency: formatCurrency(quote.newTotalInr) })}</p>
                  <p className="text-xs text-slate-700">
                    {quote.deltaInr > 0
                      ? `Price difference to pay: ${formatCurrency(quote.deltaInr)}`
                      : quote.deltaInr < 0
                        ? `Price reduction: ${formatCurrency(Math.abs(quote.deltaInr))}`
                        : 'No price difference — instant confirmation'}
                  </p>
                  <button
                    type="button"
                    data-testid="reschedule-confirm-btn"
                    disabled={confirming}
                    onClick={handleConfirm}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50"
                  >
                    {confirming
                      ? 'Confirming...'
                      : quote.deltaInr > 0
                        ? `Pay ${formatCurrency(quote.deltaInr)} & confirm`
                        : 'Confirm instant reschedule'}
                  </button>
                </>
              ) : (
                <p className="text-xs text-amber-900">
                  {quote.reason || 'Instant reschedule is not available for these dates. Please send a modification request to the host.'}
                </p>
              )}
            </div>
          )}
        </form>
      )}
    </section>
  );
};

export default InstantRescheduleCard;
