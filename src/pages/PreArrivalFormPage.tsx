import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import SEO from '../components/SEO';
import { buildApiUrl, getApiHeaders } from '../api/client';
import { useTranslation } from '@/hooks/useTranslation';

interface PreArrivalContext {
  bookingId: number;
  guestName?: string | null;
  propertyName?: string | null;
  listingName?: string | null;
  checkInDate?: string | null;
  checkOutDate?: string | null;
  estimatedArrivalTime?: string | null;
  guestCount?: number | null;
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
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const [estimatedArrivalTime, setEstimatedArrivalTime] = useState('');
  const [guestCount, setGuestCount] = useState('2');
  const [roomPreference, setRoomPreference] = useState('');
  const [dietaryNotes, setDietaryNotes] = useState('');

  useEffect(() => {
    let active = true;
    if (!Number.isFinite(bookingId) || bookingId <= 0 || !tokenParam.trim()) {
      setError('This pre-arrival link is invalid or incomplete. Please use the link sent by your host.');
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
          const body = await res.json().catch(() => ({}));
          throw new Error(
            typeof body?.message === 'string'
              ? body.message
              : 'This pre-arrival link is invalid or has expired.',
          );
        }
        return res.json() as Promise<PreArrivalContext>;
      })
      .then((data) => {
        if (!active) return;
        setContext(data);
        setEstimatedArrivalTime(data.estimatedArrivalTime ?? '');
        setGuestCount(data.guestCount && data.guestCount > 0 ? String(data.guestCount) : '2');
        setRoomPreference(data.roomPreference ?? '');
        setDietaryNotes(data.dietaryNotes ?? '');
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Unable to load pre-arrival details.');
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
      const parsedCount = Math.max(1, Math.min(50, Math.floor(Number(guestCount) || 1)));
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
        const body = await res.json().catch(() => ({}));
        throw new Error(
          typeof body?.message === 'string'
            ? body.message
            : 'We could not save your arrival details. Please try again.',
        );
      }
      setSaved(true);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'We could not save your arrival details.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-bg-page">
      <main className="mx-auto max-w-lg px-4 py-8" data-testid="pre-arrival-form-page">
        <SEO title={t('preArrival.seoTitle')} description={t('preArrival.seoDescription')} robots="noindex, nofollow" />
        <h1 className="text-xl font-semibold text-stone-900">{t('preArrival.heading')}</h1>

        {loading && (
          <p role="status" className="mt-4 text-sm text-stone-600">
            {t('preArrival.loadingStayDetails')}
          </p>
        )}

        {error && (
          <div role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
            {error}
          </div>
        )}

        {!loading && context && !saved && (
          <form onSubmit={handleSubmit} className="mt-4 space-y-4 rounded-xl border border-stone-200 bg-white p-5">
            <div className="rounded-lg bg-stone-50 p-3 text-sm text-stone-700">
              <p className="font-semibold text-stone-900">
                {[context.propertyName, context.listingName].filter(Boolean).join(' · ') || `Booking #${context.bookingId}`}
              </p>
              {context.checkInDate && context.checkOutDate && (
                <p className="mt-0.5 text-xs text-stone-600">
                  {t('preArrival.stayDatesAndBooking', {
                    checkIn: formatStayDate(context.checkInDate),
                    checkOut: formatStayDate(context.checkOutDate),
                    bookingId: context.bookingId,
                  })}
                </p>
              )}
            </div>

            <label className="block text-sm font-medium text-stone-800">
              {t('selfCheckIn.estimatedArrival')}
              <input
                type="text"
                placeholder="e.g. 14:30"
                maxLength={40}
                value={estimatedArrivalTime}
                onChange={(e) => setEstimatedArrivalTime(e.target.value)}
                className="mt-1 block min-h-[44px] w-full rounded-lg border border-stone-300 px-3 text-base text-stone-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/30"
              />
            </label>

            <label className="block text-sm font-medium text-stone-800">
              {t('selfCheckIn.numberOfGuests')}
              <input
                type="number"
                min={1}
                max={50}
                value={guestCount}
                onChange={(e) => setGuestCount(e.target.value)}
                className="mt-1 block min-h-[44px] w-full rounded-lg border border-stone-300 px-3 text-base text-stone-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/30"
              />
            </label>

            <label className="block text-sm font-medium text-stone-800">
              {t('preArrival.roomPreference')}
              <input
                type="text"
                maxLength={250}
                placeholder={t('preArrival.roomPreferencePlaceholder')}
                value={roomPreference}
                onChange={(e) => setRoomPreference(e.target.value)}
                className="mt-1 block min-h-[44px] w-full rounded-lg border border-stone-300 px-3 text-base text-stone-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/30"
              />
            </label>

            <label className="block text-sm font-medium text-stone-800">
              {t('preArrival.dietaryNotes')}
              <textarea
                rows={3}
                maxLength={400}
                placeholder={t('preArrival.dietaryNotesPlaceholder')}
                value={dietaryNotes}
                onChange={(e) => setDietaryNotes(e.target.value)}
                className="mt-1 block min-h-[88px] w-full rounded-lg border border-stone-300 p-3 text-base text-stone-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/30"
              />
            </label>

            <button
              type="submit"
              disabled={saving}
              className="min-h-[44px] w-full rounded-lg bg-emerald-700 px-4 py-3 text-base font-semibold text-white hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2 disabled:opacity-60"
            >
              {saving ? t('preArrival.saving') : t('preArrival.saveArrivalDetails')}
            </button>
          </form>
        )}

        {saved && (
          <div
            role="status"
            data-testid="pre-arrival-confirmed"
            className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-5 text-sm text-emerald-950"
          >
            <p className="text-base font-semibold">{t('preArrival.savedTitle')}</p>
            <p className="mt-1 text-xs text-emerald-900">
              {t('preArrival.savedBody', { property: context?.propertyName || t('preArrival.yourStayFallback') })}
            </p>
          </div>
        )}
      </main>
    </div>
  );
}
