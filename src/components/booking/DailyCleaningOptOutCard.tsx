import { useState } from "react";
import { buildApiUrl, getApiHeaders } from "@/api/client";
import { useTranslation } from '@/hooks/useTranslation';
import { translate } from '@/i18n/i18n';

export type CleaningPreference = "daily" | "fresh_towels_only" | "skip_cleaning";

export interface DailyCleaningOptOutCardProps {
  /** Optional numeric booking ID — when set, POSTs to the live GuestBnbPreferencesController route. */
  bookingId?: number;
  bookingToken: string;
  initialPreference?: CleaningPreference;
  onSaved?: (pref: CleaningPreference) => void;
}

const API_DEFAULT_PREFERENCE: Record<CleaningPreference, "FullClean" | "FreshTowelsOnly" | "SkipCleaning"> = {
  daily: "FullClean",
  fresh_towels_only: "FreshTowelsOnly",
  skip_cleaning: "SkipCleaning",
};

const OPTIONS: { value: CleaningPreference; title: string; subtitle: string }[] = [
  { value: "daily", get title() { return translate('sweep.standardDailyCleaning'); }, get subtitle() { return translate('sweep.fullHousekeepingRefreshEachMorning'); } },
  { value: "fresh_towels_only", get title() { return translate('sweep.freshTowelsOnly'); }, get subtitle() { return translate('sweep.quickTowelSwapBinEmptyNo'); } },
  { value: "skip_cleaning", get title() { return translate('sweep.skipCleaning'); }, get subtitle() { return translate('sweep.doNotDisturbNoHousekeepingService'); } },
];

export default function DailyCleaningOptOutCard({
  bookingId,
  bookingToken,
  initialPreference = "daily",
  onSaved,
}: DailyCleaningOptOutCardProps) {
  const { t } = useTranslation();
  const [selected, setSelected] = useState<CleaningPreference>(initialPreference);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleSave(next: CleaningPreference) {
    setSelected(next);
    setSaving(true);
    setSavedNotice(null);
    setError(null);
    try {
      const useGuestBookingRoute = typeof bookingId === "number" && bookingId > 0;
      const url = useGuestBookingRoute
        ? buildApiUrl(`/api/guest/bookings/${bookingId}/housekeeping-preference?t=${encodeURIComponent(bookingToken)}`)
        : buildApiUrl(`/api/public/bookings/${encodeURIComponent(bookingToken)}/housekeeping-preference`);
      const res = await fetch(url, {
        method: useGuestBookingRoute ? "POST" : "PUT",
        headers: { "Content-Type": "application/json", ...getApiHeaders() },
        body: JSON.stringify(
          useGuestBookingRoute
            ? { defaultPreference: API_DEFAULT_PREFERENCE[next] }
            : { cleaningPreference: next },
        ),
      });
      if (!res.ok) {
        setError(t('sweep.couldNotUpdateYourCleaningPreference'));
        return;
      }
      setSavedNotice(t('sweep.housekeepingPreferenceSaved'));
      onSaved?.(next);
    } catch {
      setError(t('sweep.couldNotReachTheServerPlease'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section
      data-testid="bnb035-daily-cleaning-card"
      aria-label={t('sweep.dailyRoomCleaningPreference')}
      style={{
        background: "#fff",
        border: "1px solid #e2e8f0",
        borderRadius: 12,
        padding: 18,
        marginTop: 16,
      }}
    >
      <h3 style={{ fontSize: 16, fontWeight: 700, color: "#0f172a", margin: "0 0 6px" }}>
        {t('sweep.dailyRoomCleaning')}
      </h3>
      <p style={{ fontSize: 13, color: "#475569", margin: "0 0 12px" }}>
        {t('sweep.chooseHowYouWouldLikeHousekeeping')}
      </p>
      <div role="radiogroup" aria-label={t('sweep.cleaningPreference')} style={{ display: "grid", gap: 8 }}>
        {OPTIONS.map((opt) => {
          const active = selected === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              role="radio"
              aria-checked={active}
              disabled={saving}
              onClick={() => handleSave(opt.value)}
              style={{
                textAlign: "left",
                minHeight: 48,
                padding: "10px 14px",
                borderRadius: 10,
                border: active ? "2px solid #0f172a" : "1px solid #cbd5e1",
                background: active ? "#f8fafc" : "#fff",
                cursor: saving ? "not-allowed" : "pointer",
              }}
            >
              <div style={{ fontWeight: 600, fontSize: 14, color: "#0f172a" }}>{opt.title}</div>
              <div style={{ fontSize: 12, color: "#64748b" }}>{opt.subtitle}</div>
            </button>
          );
        })}
      </div>
      {savedNotice && <p role="status" style={{ color: "#15803d", fontSize: 13, margin: "10px 0 0" }}>{savedNotice}</p>}
      {error && <p role="alert" style={{ color: "#b91c1c", fontSize: 13, margin: "10px 0 0" }}>{error}</p>}
    </section>
  );
}
