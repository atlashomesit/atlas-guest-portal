import React, { useEffect, useState } from 'react';
import { buildApiUrl, getApiHeaders } from '@/api/client';
import { useTranslation } from '@/i18n';

export interface ArrivalEtaLiveCardProps {
  bookingRef: string;
  bookingToken?: string | null;
  checkinDate?: string | null;
}

interface ArrivalEtaDto {
  etaLabel?: string | null;
  etaMinutes?: number | null;
  estimatedArrivalUtc?: string | null;
  updatedAtUtc?: string | null;
}

function isCheckinDayOrNearby(checkinDate?: string | null): boolean {
  if (!checkinDate) return true;
  const datePart = checkinDate.slice(0, 10);
  const parsed = Date.parse(`${datePart}T00:00:00Z`);
  if (!Number.isFinite(parsed)) return true;
  const now = new Date();
  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const diffDays = Math.round((parsed - todayUtc) / 86400000);
  // Show on check-in day and within ±1 day window to tolerate timezone offsets cleanly.
  return diffDays >= -1 && diffDays <= 1;
}

/**
 * GUEST-176: Arrival-day one-tap "On my way" live ETA chips (30 min / 1 hr / custom).
 */
export const ArrivalEtaLiveCard: React.FC<ArrivalEtaLiveCardProps> = ({
  bookingRef,
  bookingToken,
  checkinDate,
}) => {
  const { t } = useTranslation();
  const [savedEta, setSavedEta] = useState<string | null>(null);
  const [showCustom, setShowCustom] = useState(false);
  const [customEta, setCustomEta] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const visible = isCheckinDayOrNearby(checkinDate);

  useEffect(() => {
    if (!visible || !bookingRef.trim()) return;
    let cancelled = false;
    const qs = bookingToken ? `?t=${encodeURIComponent(bookingToken)}` : '';
    fetch(buildApiUrl(`/api/public/bookings/${encodeURIComponent(bookingRef.trim())}/arrival-eta${qs}`), {
      headers: {
        Accept: 'application/json',
        ...getApiHeaders(),
        ...(bookingToken ? { 'X-Booking-Token': bookingToken } : {}),
      },
    })
      .then(async (res) => (res.ok ? ((await res.json()) as ArrivalEtaDto) : null))
      .then((data) => {
        if (!cancelled && data?.etaLabel) {
          setSavedEta(data.etaLabel);
        }
      })
      .catch(() => {
        /* non-blocking */
      });
    return () => {
      cancelled = true;
    };
  }, [bookingRef, bookingToken, visible]);

  if (!visible || !bookingRef.trim()) return null;

  const submitEta = async (payload: { etaMinutes?: number; etaLabel?: string }) => {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      const qs = bookingToken ? `?t=${encodeURIComponent(bookingToken)}` : '';
      const res = await fetch(
        buildApiUrl(`/api/public/bookings/${encodeURIComponent(bookingRef.trim())}/arrival-eta${qs}`),
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            ...getApiHeaders(),
            ...(bookingToken ? { 'X-Booking-Token': bookingToken } : {}),
          },
          body: JSON.stringify({
            ...payload,
            token: bookingToken ?? undefined,
          }),
        },
      );
      if (!res.ok) {
        setError(t('w4d3.arrivalEtaError'));
        return;
      }
      const data = (await res.json().catch(() => null)) as ArrivalEtaDto | null;
      setSavedEta(data?.etaLabel ?? payload.etaLabel ?? (payload.etaMinutes ? `${payload.etaMinutes}m` : null));
      setShowCustom(false);
    } catch {
      setError(t('w4d3.arrivalEtaError'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <section
      className="rounded-2xl border border-border-subtle bg-bg-surface p-5 space-y-3"
      data-testid="arrival-eta-card"
    >
      <div>
        <h2 className="text-sm font-semibold text-text-primary">{t('w4d3.arrivalEtaTitle')}</h2>
        <p className="mt-1 text-xs text-text-secondary">{t('w4d3.arrivalEtaSubtitle')}</p>
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={saving}
          onClick={() => void submitEta({ etaMinutes: 30 })}
          data-testid="arrival-eta-chip-30m"
          className="min-h-[44px] rounded-full border border-border-subtle bg-bg-page px-4 py-2 text-xs font-semibold text-text-primary hover:border-brand-primary disabled:opacity-60"
        >
          {t('w4d3.arrivalEtaMinChip', { minutes: 30 })}
        </button>
        <button
          type="button"
          disabled={saving}
          onClick={() => void submitEta({ etaMinutes: 60 })}
          data-testid="arrival-eta-chip-1h"
          className="min-h-[44px] rounded-full border border-border-subtle bg-bg-page px-4 py-2 text-xs font-semibold text-text-primary hover:border-brand-primary disabled:opacity-60"
        >
          {t('w4d3.arrivalEtaHourChip', { hours: 1 })}
        </button>
        <button
          type="button"
          disabled={saving}
          onClick={() => setShowCustom((prev) => !prev)}
          data-testid="arrival-eta-chip-custom"
          className="min-h-[44px] rounded-full border border-border-subtle bg-bg-page px-4 py-2 text-xs font-semibold text-text-primary hover:border-brand-primary disabled:opacity-60"
        >
          {t('w4d3.arrivalEtaCustomChip')}
        </button>
      </div>

      {showCustom && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!customEta.trim()) return;
            void submitEta({ etaLabel: customEta.trim() });
          }}
          className="flex flex-col gap-2 sm:flex-row"
        >
          <input
            type="text"
            value={customEta}
            onChange={(e) => setCustomEta(e.target.value)}
            placeholder={t('w4d3.arrivalEtaCustomPlaceholder')}
            aria-label={t('w4d3.arrivalEtaCustomPlaceholder')}
            data-testid="arrival-eta-custom-input"
            className="min-h-[44px] flex-1 rounded-lg border border-border-subtle bg-bg-page px-3 py-2 text-sm text-text-primary"
          />
          <button
            type="submit"
            disabled={saving || !customEta.trim()}
            data-testid="arrival-eta-custom-submit"
            className="min-h-[44px] rounded-lg bg-brand-primary px-4 py-2 text-xs font-semibold text-white disabled:opacity-60"
          >
            {t('w4d3.arrivalEtaSendCustom')}
          </button>
        </form>
      )}

      {savedEta && (
        <p role="status" data-testid="arrival-eta-confirmed" className="text-xs font-medium text-emerald-700">
          {t('w4d3.arrivalEtaConfirmed', { eta: savedEta })}
        </p>
      )}
      {error && (
        <p role="alert" data-testid="arrival-eta-error" className="text-xs font-medium text-red-700">
          {error}
        </p>
      )}
    </section>
  );
};

export interface SpecialRequestsEditorCardProps {
  bookingRef: string;
  bookingToken?: string | null;
}

interface SpecialRequestsDto {
  specialRequests?: string | null;
  arrivalNotes?: string | null;
}

/**
 * GUEST-178: Editable special stay requests & arrival notes on the confirmation / stay-hub page.
 */
export const SpecialRequestsEditorCard: React.FC<SpecialRequestsEditorCardProps> = ({
  bookingRef,
  bookingToken,
}) => {
  const { t } = useTranslation();
  const [specialRequests, setSpecialRequests] = useState('');
  const [arrivalNotes, setArrivalNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!bookingRef.trim()) return;
    let cancelled = false;
    const qs = bookingToken ? `?t=${encodeURIComponent(bookingToken)}` : '';
    fetch(buildApiUrl(`/api/public/bookings/${encodeURIComponent(bookingRef.trim())}/special-requests${qs}`), {
      headers: {
        Accept: 'application/json',
        ...getApiHeaders(),
        ...(bookingToken ? { 'X-Booking-Token': bookingToken } : {}),
      },
    })
      .then(async (res) => (res.ok ? ((await res.json()) as SpecialRequestsDto) : null))
      .then((data) => {
        if (cancelled || !data) return;
        if (typeof data.specialRequests === 'string') setSpecialRequests(data.specialRequests);
        if (typeof data.arrivalNotes === 'string') setArrivalNotes(data.arrivalNotes);
      })
      .catch(() => {
        /* non-blocking */
      });
    return () => {
      cancelled = true;
    };
  }, [bookingRef, bookingToken]);

  if (!bookingRef.trim()) return null;

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setSaved(false);
    setError(null);
    try {
      const qs = bookingToken ? `?t=${encodeURIComponent(bookingToken)}` : '';
      const res = await fetch(
        buildApiUrl(`/api/public/bookings/${encodeURIComponent(bookingRef.trim())}/special-requests${qs}`),
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            ...getApiHeaders(),
            ...(bookingToken ? { 'X-Booking-Token': bookingToken } : {}),
          },
          body: JSON.stringify({
            specialRequests: specialRequests.trim(),
            arrivalNotes: arrivalNotes.trim(),
            token: bookingToken ?? undefined,
          }),
        },
      );
      if (!res.ok) {
        setError(t('w4d3.specialRequestsError'));
        return;
      }
      setSaved(true);
    } catch {
      setError(t('w4d3.specialRequestsError'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <section
      className="rounded-2xl border border-border-subtle bg-bg-surface p-5 space-y-3"
      data-testid="special-requests-card"
    >
      <div>
        <h2 data-fold-heading className="text-sm font-semibold text-text-primary">{t('w4d3.specialRequestsTitle')}</h2>
        <p className="mt-1 text-xs text-text-secondary">{t('w4d3.specialRequestsSubtitle')}</p>
      </div>

      <form onSubmit={(e) => void handleSave(e)} className="space-y-3">
        <div>
          <label htmlFor="guest-special-requests" className="mb-1 block text-xs font-medium text-text-primary">
            {t('w4d3.specialRequestsLabel')}
          </label>
          <textarea
            id="guest-special-requests"
            data-testid="special-requests-input"
            rows={2}
            maxLength={500}
            value={specialRequests}
            onChange={(e) => {
              setSpecialRequests(e.target.value);
              if (saved) setSaved(false);
            }}
            placeholder={t('w4d3.specialRequestsPlaceholder')}
            className="w-full rounded-lg border border-border-subtle bg-bg-page px-3 py-2 text-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
          />
        </div>

        <div>
          <label htmlFor="guest-arrival-notes" className="mb-1 block text-xs font-medium text-text-primary">
            {t('w4d3.arrivalNotesLabel')}
          </label>
          <textarea
            id="guest-arrival-notes"
            data-testid="arrival-notes-input"
            rows={2}
            maxLength={500}
            value={arrivalNotes}
            onChange={(e) => {
              setArrivalNotes(e.target.value);
              if (saved) setSaved(false);
            }}
            placeholder={t('w4d3.arrivalNotesPlaceholder')}
            className="w-full rounded-lg border border-border-subtle bg-bg-page px-3 py-2 text-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
          />
        </div>

        {saved && (
          <p role="status" data-testid="special-requests-saved" className="text-xs font-medium text-emerald-700">
            {t('w4d3.specialRequestsSaved')}
          </p>
        )}
        {error && (
          <p role="alert" data-testid="special-requests-error" className="text-xs font-medium text-red-700">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={saving}
          data-testid="special-requests-save"
          className="min-h-[44px] rounded-lg bg-brand-primary px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-60"
        >
          {saving ? t('w4d3.specialRequestsSaving') : t('w4d3.specialRequestsSave')}
        </button>
      </form>
    </section>
  );
};
