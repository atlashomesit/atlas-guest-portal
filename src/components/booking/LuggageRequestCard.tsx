import React, { useState } from "react";
import { buildApiUrl, getApiHeaders } from "../../api/client";
import { clampMin, toEditableInt } from "../../utils/numericInput";
import { useTranslation } from '@/hooks/useTranslation';
import { guestErrorText, serverReason } from "@/utils/serverReason";

export interface LuggageRequestCardProps {
  bookingId: string | number;
  bookingToken?: string | null;
}

export const LuggageRequestCard: React.FC<LuggageRequestCardProps> = ({
  bookingId,
  bookingToken,
}) => {
  const { t } = useTranslation();
  const [direction, setDirection] = useState<"drop_off" | "pick_up">("drop_off");
  const [requestedTime, setRequestedTime] = useState("11:00");
  const [bagCount, setBagCount] = useState<number | "">(2);
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  const resolvedBagCount = Math.min(20, clampMin(bagCount, 1));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!requestedTime.trim()) {
      setError(t('sweep.pleaseSelectAPreferredTime'));
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const qs = bookingToken ? `?token=${encodeURIComponent(bookingToken)}` : "";
      const res = await fetch(buildApiUrl(`/api/public/bookings/${bookingId}/luggage-request${qs}`), {
        method: "POST",
        headers: { ...getApiHeaders(), "Content-Type": "application/json" },
        body: JSON.stringify({
          direction,
          requestedTime: requestedTime.trim(),
          bagCount: resolvedBagCount,
          notes: notes.trim() || undefined,
        }),
      });
      if (!res.ok) {
        throw new Error(serverReason(await res.json().catch(() => null)) ?? t('sweep.couldNotSubmitLuggageRequest'));
      }
      setSubmitted(true);
    } catch (err) {
      setError(guestErrorText(err, t('sweep.couldNotSubmitLuggageRequest')));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section
      className="rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm"
      aria-label={t('sweep.luggageAndBagDrop')}
      data-testid="luggage-request-card"
    >
      <h3 data-fold-heading className="text-base font-semibold text-neutral-900">{t('sweep.luggageBagDrop')}</h3>
      <p className="mt-1 text-xs text-neutral-600">
        {t('sweep.arrivingEarlyOrDepartingLateLet')}
      </p>

      {submitted ? (
        <div className="mt-3 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800" data-testid="luggage-request-success">
          {t('sweep.luggageRequestSent', { direction: direction === "drop_off" ? t('sweep.earlyBagDrop') : t('sweep.postCheckoutStorage'), bags: resolvedBagCount === 1 ? t('sweep.bagCountOne', { count: resolvedBagCount }) : t('sweep.bagCountMany', { count: resolvedBagCount }), time: requestedTime })} {t('sweep.theHostHasBeenNotified')}
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="mt-3 space-y-3">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setDirection("drop_off")}
              className={`flex-1 rounded-xl border px-3 py-2 text-xs font-medium ${
                direction === "drop_off"
                  ? "border-neutral-900 bg-neutral-900 text-white"
                  : "border-neutral-300 bg-white text-neutral-700"
              }`}
            >
              {t('sweep.earlyBagDrop')}
            </button>
            <button
              type="button"
              onClick={() => setDirection("pick_up")}
              className={`flex-1 rounded-xl border px-3 py-2 text-xs font-medium ${
                direction === "pick_up"
                  ? "border-neutral-900 bg-neutral-900 text-white"
                  : "border-neutral-300 bg-white text-neutral-700"
              }`}
            >
              {t('sweep.postCheckoutStorage')}
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="luggage-time" className="block text-xs font-medium text-neutral-700 mb-1">
                {t('sweep.time')}
              </label>
              <input
                id="luggage-time"
                type="time"
                value={requestedTime}
                onChange={(e) => setRequestedTime(e.target.value)}
                className="w-full rounded-xl border border-neutral-300 px-3 py-2 text-sm"
                required
              />
            </div>
            <div>
              <label htmlFor="luggage-bags" className="block text-xs font-medium text-neutral-700 mb-1">
                {t('sweep.bags')}
              </label>
              <input
                id="luggage-bags"
                type="number"
                min={1}
                max={20}
                value={bagCount}
                onChange={(e) => setBagCount(toEditableInt(e.target.value))}
                onBlur={() => setBagCount((prev) => Math.min(20, clampMin(prev, 1)))}
                className="w-full rounded-xl border border-neutral-300 px-3 py-2 text-sm"
                required
              />
            </div>
          </div>

          <div>
            <label htmlFor="luggage-notes" className="block text-xs font-medium text-neutral-700 mb-1">
              {t('sweep.notesOptional')}
            </label>
            <input
              id="luggage-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={t('sweep.eGSuitcasesStroller')}
              className="w-full rounded-xl border border-neutral-300 px-3 py-2 text-sm"
            />
          </div>

          {error && (
            <p role="alert" className="text-xs text-red-600">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-xl bg-neutral-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
          >
            {submitting ? "Sending..." : "Request luggage storage"}
          </button>
        </form>
      )}
    </section>
  );
};

export default LuggageRequestCard;
