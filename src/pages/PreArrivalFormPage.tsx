import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import SEO from '../components/SEO';
import { buildApiUrl, getApiHeaders } from '../api/client';
import { useTranslation } from '@/hooks/useTranslation';
import { useRegisterGuestStayMeta } from '@/contexts/GuestStayContext';
import { guestErrorText, serverReason } from '@/utils/serverReason';

interface PreArrivalContext {
  bookingId: number;
  guestName?: string | null;
  propertyName?: string | null;
  listingName?: string | null;
  checkInDate?: string | null;
  checkOutDate?: string | null;
  estimatedArrivalTime?: string | null;
  guestCount?: number | null;
  effectiveMaxGuests?: number | null;
  roomCapacity?: number | null;
  roomPreference?: string | null;
  dietaryNotes?: string | null;
}

function formatStayDate(value: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim());
  if (!m) return value;
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  if (Number.isNaN(dt.getTime())) return value;
  try {
    return new Intl.DateTimeFormat('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(dt);
  } catch {
    return value;
  }
}

export default function PreArrivalFormPage() {
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  const bookingIdParam = searchParams.get('bookingId') ?? '';
  const tokenParam = searchParams.get('token') ?? '';
  const bookingId = Number(bookingIdParam);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [context, setContext] = useState<PreArrivalContext | null>(null);
  useRegisterGuestStayMeta(
    context
      ? { hostBrandName: context.propertyName?.trim() || context.listingName?.trim() || null }
      : null,
  );
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const [estimatedArrivalTime, setEstimatedArrivalTime] = useState('');
  const [guestCount, setGuestCount] = useState('');
  const [roomPreference, setRoomPreference] = useState('');
  const [dietaryNotes, setDietaryNotes] = useState('');

  useEffect(() => {
    let active = true;
    if (!Number.isFinite(bookingId) || bookingId <= 0 || !tokenParam.trim()) {
      setError(t('r5.preArrival.invalidLink'));
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    const url = buildApiUrl(
      `/api/public/pre-arrival?bookingId=${encodeURIComponent(String(bookingId))}&token=${encodeURIComponent(tokenParam)}`,
    );
    fetch(url, { headers: getApiHeaders() })
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(serverReason(await res.json().catch(() => null)) ?? 'This pre-arrival link is invalid or has expired.');
        }
        return res.json() as Promise<PreArrivalContext>;
      })
      .then((data) => {
        if (!active) return;
        setContext(data);
        setEstimatedArrivalTime(data.estimatedArrivalTime ?? '');
        setGuestCount(data.guestCount && data.guestCount > 0 ? String(data.guestCount) : '');
        setRoomPreference(data.roomPreference ?? '');
        setDietaryNotes(data.dietaryNotes ?? '');
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(guestErrorText(err, t('r5.preArrival.loadFailed')));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [bookingId, tokenParam]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const serverMax =
        (context?.roomCapacity && context.roomCapacity > 0 ? context.roomCapacity : null) ??
        (context?.effectiveMaxGuests && context.effectiveMaxGuests > 0 ? context.effectiveMaxGuests : null);
      const rawNum = Math.floor(Number(guestCount));
      const parsedCount =
        Number.isFinite(rawNum) && rawNum >= 1
          ? (serverMax != null ? Math.min(serverMax, rawNum) : rawNum)
          : null;
      const res = await fetch(buildApiUrl('/api/public/pre-arrival'), {
        method: 'POST',
        headers: { ...getApiHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bookingId,
          token: tokenParam,
          estimatedArrivalTime: estimatedArrivalTime.trim() || null,
          guestCount: parsedCount,
          roomPreference: roomPreference.trim() || null,
          dietaryNotes: dietaryNotes.trim() || null,
        }),
      });
      if (!res.ok) {
        throw new Error(serverReason(await res.json().catch(() => null)) ?? 'We could not save your arrival details. Please try again.');
      }
      setSaved(true);
    } catch (err: unknown) {
      setError(guestErrorText(err, t('r5.preArrival.saveFailed')));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-bg-page">
      <section className="mx-auto max-w-lg px-4 sm:px-6 py-6 sm:py-10 pb-28 sm:pb-16" data-testid="pre-arrival-form-page">
        <SEO title={t('preArrival.seoTitle')} description={t('preArrival.seoDescription')} robots="noindex, nofollow" />
        <h1 className="text-2xl sm:text-3xl font-bold text-text-primary">{t('preArrival.heading')}</h1>

        {loading && (
          <div className="mt-4 rounded-2xl border border-border-subtle bg-bg-surface p-5 shadow-level1">
            <p role="status" className="text-sm text-text-secondary">
              {t('preArrival.loadingStayDetails')}
            </p>
          </div>
        )}

        {error && !context && !loading && (
          <div className="mt-4 rounded-2xl border border-border-subtle bg-bg-surface p-5 sm:p-6 shadow-level1 space-y-5">
            <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
              {error}
            </div>
            <div className="flex flex-col sm:flex-row gap-3 items-stretch" data-testid="pre-arrival-recovery-actions">
              <Link
                to="/my-bookings"
                className="inline-flex min-h-[44px] w-full sm:w-auto flex-1 items-center justify-center rounded-xl bg-[color:var(--cta-primary)] px-5 py-3 text-base font-semibold text-[var(--text-on-cta)] shadow-level1 hover:opacity-95 transition-opacity"
              >
                {t('nav.myBookings')}
              </Link>
              <Link
                to="/"
                className="inline-flex min-h-[44px] w-full sm:w-auto flex-1 items-center justify-center rounded-xl border border-border-subtle bg-bg-surface px-5 py-3 text-base font-medium text-text-primary hover:bg-bg-muted transition-colors"
              >
                {t('myBookings.returnHomepage')}
              </Link>
            </div>
          </div>
        )}

        {error && context && (
          <div role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
            {error}
          </div>
        )}

        {!loading && context && !saved && (
          <form onSubmit={handleSubmit} className="mt-4 space-y-4 rounded-2xl border border-border-subtle bg-bg-surface p-5 sm:p-6 shadow-level1">
            <div className="rounded-xl bg-bg-muted p-3.5 text-sm text-text-secondary">
              <p className="font-semibold text-text-primary">
                {[context.propertyName, context.listingName].filter(Boolean).join(' · ') || `Booking #${context.bookingId}`}
              </p>
              {context.checkInDate && context.checkOutDate && (
                <p className="mt-1 text-xs text-text-muted">
                  {t('preArrival.stayDatesAndBooking', {
                    checkIn: formatStayDate(context.checkInDate),
                    checkOut: formatStayDate(context.checkOutDate),
                    bookingId: context.bookingId,
                  })}
                </p>
              )}
            </div>

            <label className="block text-sm font-medium text-text-primary">
              {t('selfCheckIn.estimatedArrival')}
              <input
                type="text"
                placeholder={t('sweep.egTime24h')}
                maxLength={40}
                value={estimatedArrivalTime}
                onChange={(e) => setEstimatedArrivalTime(e.target.value)}
                className="mt-1.5 block min-h-[44px] w-full rounded-xl border border-border-subtle bg-bg-surface px-3.5 py-2.5 text-base text-text-primary focus:border-brand-primary focus:outline-none focus:ring-2 focus:ring-brand-primary/30"
              />
            </label>

            <label className="block text-sm font-medium text-text-primary">
              {t('selfCheckIn.numberOfGuests')}
              <input
                type="number"
                min={1}
                max={
                  (context?.roomCapacity && context.roomCapacity > 0 ? context.roomCapacity : null) ??
                  (context?.effectiveMaxGuests && context.effectiveMaxGuests > 0 ? context.effectiveMaxGuests : undefined)
                }
                value={guestCount}
                onChange={(e) => setGuestCount(e.target.value)}
                className="mt-1.5 block min-h-[44px] w-full rounded-xl border border-border-subtle bg-bg-surface px-3.5 py-2.5 text-base text-text-primary focus:border-brand-primary focus:outline-none focus:ring-2 focus:ring-brand-primary/30"
              />
            </label>

            <label className="block text-sm font-medium text-text-primary">
              {t('preArrival.roomPreference')}
              <input
                type="text"
                maxLength={250}
                placeholder={t('preArrival.roomPreferencePlaceholder')}
                value={roomPreference}
                onChange={(e) => setRoomPreference(e.target.value)}
                className="mt-1.5 block min-h-[44px] w-full rounded-xl border border-border-subtle bg-bg-surface px-3.5 py-2.5 text-base text-text-primary focus:border-brand-primary focus:outline-none focus:ring-2 focus:ring-brand-primary/30"
              />
            </label>

            <label className="block text-sm font-medium text-text-primary">
              {t('preArrival.dietaryNotes')}
              <textarea
                rows={3}
                maxLength={400}
                placeholder={t('preArrival.dietaryNotesPlaceholder')}
                value={dietaryNotes}
                onChange={(e) => setDietaryNotes(e.target.value)}
                className="mt-1.5 block min-h-[96px] w-full rounded-xl border border-border-subtle bg-bg-surface p-3.5 text-base text-text-primary focus:border-brand-primary focus:outline-none focus:ring-2 focus:ring-brand-primary/30"
              />
            </label>

            <button
              type="submit"
              disabled={saving}
              className="min-h-[48px] w-full rounded-xl bg-[color:var(--cta-primary)] px-4 py-3 text-base font-semibold text-[var(--text-on-cta)] shadow-level1 hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:ring-offset-2 disabled:opacity-60 transition-opacity"
            >
              {saving ? t('preArrival.saving') : t('preArrival.saveArrivalDetails')}
            </button>
          </form>
        )}

        {saved && (
          <div
            role="status"
            data-testid="pre-arrival-confirmed"
            className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-5 sm:p-6 text-sm text-emerald-950 shadow-level1"
          >
            <p className="text-base font-semibold">{t('preArrival.savedTitle')}</p>
            <p className="mt-1.5 text-sm text-emerald-900 leading-relaxed">
              {t('preArrival.savedBody', { property: context?.propertyName || t('preArrival.yourStayFallback') })}
            </p>
          </div>
        )}
      </section>
    </div>
  );
}
