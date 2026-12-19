import React, { useEffect, useState } from 'react';
import { buildApiUrl, getApiHeaders } from '@/api/client';
import { useTranslation } from '@/i18n';

export interface ArrivalSlotItem {
  slot: string;
  capacity: number;
  booked: number;
  remaining: number;
  isFull: boolean;
}

interface ArrivalSlotsResponse {
  enabled?: boolean;
  date?: string;
  selectedSlot?: string | null;
  slots?: ArrivalSlotItem[];
}

export interface ArrivalSlotPickerCardProps {
  bookingRef: string;
  bookingToken?: string | null;
  checkinDate?: string | null;
  onSlotSaved?: (slot: string) => void;
}

/**
 * BNB-134: Guest pre-arrival slot picker wired live to /api/bnb/arrival-slots
 * and /api/bnb/arrival-slots/select (handles atomic 409 SLOT_FULL).
 */
export const ArrivalSlotPickerCard: React.FC<ArrivalSlotPickerCardProps> = ({
  bookingRef,
  bookingToken,
  checkinDate,
  onSlotSaved,
}) => {
  const { t } = useTranslation();
  const [slots, setSlots] = useState<ArrivalSlotItem[]>([]);
  const [selectedSlot, setSelectedSlot] = useState<string | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [savingSlot, setSavingSlot] = useState<string | null>(null);
  const [savedSlot, setSavedSlot] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const cleanRef = bookingRef.trim();
    if (!cleanRef) return;
    let cancelled = false;
    const params = new URLSearchParams();
    params.set('bookingRef', cleanRef);
    if (bookingToken) params.set('t', bookingToken);
    if (checkinDate) params.set('date', checkinDate.slice(0, 10));

    const req = fetch(buildApiUrl(`/api/bnb/arrival-slots?${params.toString()}`), {
      headers: {
        Accept: 'application/json',
        ...getApiHeaders(),
        ...(bookingToken ? { 'X-Booking-Token': bookingToken } : {}),
      },
    });
    if (req && typeof req.then === 'function') {
      void req
        .then(async (res) => {
          if (!res || !res.ok) return null;
          return (await res.json()) as ArrivalSlotsResponse;
        })
        .then((data) => {
          if (cancelled || !data) return;
          const list = Array.isArray(data.slots) ? data.slots : [];
          setEnabled(Boolean(data.enabled) && list.length > 0);
          setSlots(list);
          if (data.selectedSlot) {
            setSelectedSlot(data.selectedSlot);
          }
        })
        .catch(() => {
          if (!cancelled) setEnabled(false);
        });
    }

    return () => {
      cancelled = true;
    };
  }, [bookingRef, bookingToken, checkinDate]);

  if (!enabled || slots.length === 0) return null;

  const handleSelectSlot = async (slotLabel: string) => {
    if (savingSlot) return;
    setSavingSlot(slotLabel);
    setError(null);
    setSavedSlot(null);
    try {
      const qs = bookingToken ? `?t=${encodeURIComponent(bookingToken)}` : '';
      const res = await fetch(buildApiUrl(`/api/bnb/arrival-slots/select${qs}`), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          ...getApiHeaders(),
          ...(bookingToken ? { 'X-Booking-Token': bookingToken } : {}),
        },
        body: JSON.stringify({
          bookingRef: bookingRef.trim(),
          slot: slotLabel,
          token: bookingToken ?? undefined,
        }),
      });
      const body = (await res.json().catch(() => null)) as {
        error?: string;
        selectedSlot?: string;
        slots?: ArrivalSlotItem[];
      } | null;

      if (res.status === 409 || body?.error === 'SLOT_FULL') {
        if (Array.isArray(body?.slots)) setSlots(body.slots);
        setError(t('w4d3.arrivalSlotFullError'));
        return;
      }
      if (!res.ok) {
        setError(t('w4d3.arrivalSlotSaveError'));
        return;
      }
      const nextSlot = body?.selectedSlot ?? slotLabel;
      setSelectedSlot(nextSlot);
      setSavedSlot(nextSlot);
      if (Array.isArray(body?.slots)) setSlots(body.slots);
      onSlotSaved?.(nextSlot);
    } catch {
      setError(t('w4d3.arrivalSlotSaveError'));
    } finally {
      setSavingSlot(null);
    }
  };

  return (
    <section
      className="mb-5 rounded-xl border border-border-subtle bg-bg-page p-4"
      data-testid="bnb-arrival-slots-card"
    >
      <h2 className="text-base font-semibold text-text-primary">{t('w4d3.arrivalSlotsTitle')}</h2>
      <p className="mt-1 text-xs text-text-secondary">{t('w4d3.arrivalSlotsSubtitle')}</p>

      <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2" role="radiogroup" aria-label={t('w4d3.arrivalSlotsTitle')}>
        {slots.map((item) => {
          const isSelected = selectedSlot === item.slot;
          const disabled = (item.isFull && !isSelected) || savingSlot !== null;
          return (
            <button
              key={item.slot}
              type="button"
              role="radio"
              aria-checked={isSelected}
              disabled={disabled}
              onClick={() => void handleSelectSlot(item.slot)}
              data-testid={`bnb-arrival-slot-${item.slot.replace(/[^a-zA-Z0-9]+/g, '-').toLowerCase()}`}
              className={`min-h-[44px] w-full rounded-lg border px-3 py-2 text-left text-sm transition-colors ${
                isSelected
                  ? 'border-brand-primary bg-brand-primary/10 font-semibold text-brand-primary'
                  : item.isFull
                    ? 'cursor-not-allowed border-border-subtle bg-bg-subtle text-text-muted opacity-60'
                    : 'border-border-subtle bg-bg-surface text-text-primary hover:border-brand-primary'
              }`}
            >
              <span className="flex items-center justify-between gap-2">
                <span>{item.slot}</span>
                {isSelected ? (
                  <span className="rounded-full bg-brand-primary px-2 py-0.5 text-[11px] font-semibold text-white">
                    {t('w4d3.arrivalSlotSelected')}
                  </span>
                ) : item.isFull ? (
                  <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                    {t('w4d3.arrivalSlotFull')}
                  </span>
                ) : null}
              </span>
            </button>
          );
        })}
      </div>

      {savedSlot && (
        <p role="status" data-testid="bnb-arrival-slot-saved" className="mt-2.5 text-xs font-medium text-emerald-700">
          {t('w4d3.arrivalSlotSaved', { slot: savedSlot })}
        </p>
      )}
      {error && (
        <p role="alert" data-testid="bnb-arrival-slot-error" className="mt-2.5 text-xs font-medium text-red-700">
          {error}
        </p>
      )}
    </section>
  );
};

export default ArrivalSlotPickerCard;
