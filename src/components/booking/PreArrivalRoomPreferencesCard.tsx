import { useState } from "react";
import { buildApiUrl, getApiHeaders } from "@/api/client";
import { useTranslation } from '@/hooks/useTranslation';

export interface PreArrivalRoomPreferences {
  bedSetup: "default" | "king" | "twin";
  extraPillows: boolean;
  babyCrib: boolean;
  groundFloor: boolean;
  notes: string;
}

export interface PreArrivalRoomPreferencesCardProps {
  /** Optional booking id + token — when provided, enables saving directly to GuestBnbPreferencesController. */
  bookingId?: number;
  bookingToken?: string;
  value?: Partial<PreArrivalRoomPreferences>;
  onChange?: (next: PreArrivalRoomPreferences) => void;
  onSaved?: (saved: PreArrivalRoomPreferences) => void;
}

const API_BED_SETUP: Record<PreArrivalRoomPreferences["bedSetup"], "NoPreference" | "King" | "Twin"> = {
  default: "NoPreference",
  king: "King",
  twin: "Twin",
};

export default function PreArrivalRoomPreferencesCard({
  bookingId,
  bookingToken,
  value,
  onChange,
  onSaved,
}: PreArrivalRoomPreferencesCardProps) {
  const { t } = useTranslation();
  const [prefs, setPrefs] = useState<PreArrivalRoomPreferences>({
    bedSetup: value?.bedSetup ?? "default",
    extraPillows: Boolean(value?.extraPillows),
    babyCrib: Boolean(value?.babyCrib),
    groundFloor: Boolean(value?.groundFloor),
    notes: value?.notes ?? "",
  });
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const canPersist = typeof bookingId === "number" && bookingId > 0 && Boolean(bookingToken?.trim());

  function update(patch: Partial<PreArrivalRoomPreferences>) {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    setSavedNotice(null);
    setError(null);
    onChange?.(next);
  }

  async function handleSave() {
    if (!canPersist || !bookingToken) return;
    setSaving(true);
    setSavedNotice(null);
    setError(null);
    try {
      const res = await fetch(
        buildApiUrl(`/api/guest/bookings/${bookingId}/room-preferences?t=${encodeURIComponent(bookingToken)}`),
        {
          method: "POST",
          headers: { "Content-Type": "application/json", ...getApiHeaders() },
          body: JSON.stringify({
            bedSetup: API_BED_SETUP[prefs.bedSetup],
            extraPillows: prefs.extraPillows,
            babyCrib: prefs.babyCrib,
            quietOrGroundFloor: prefs.groundFloor,
            customNote: prefs.notes.trim() || null,
          }),
        },
      );
      if (!res.ok) {
        setError(t('sweep.couldNotReachTheServerPlease'));
        return;
      }
      setSavedNotice(t('sweep.preferencesSaved'));
      onSaved?.(prefs);
    } catch {
      setError(t('sweep.couldNotReachTheServerPlease'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section
      data-testid="bnb036-room-preferences-card"
      aria-label={t('sweep.preArrivalRoomPreferences')}
      style={{
        background: "#fff",
        border: "1px solid #e2e8f0",
        borderRadius: 12,
        padding: 18,
        marginTop: 16,
      }}
    >
      <h3 style={{ fontSize: 16, fontWeight: 700, color: "#0f172a", margin: "0 0 6px" }}>
        {t('sweep.roomPreferencesSubjectToAvailability')}
      </h3>
      <p style={{ fontSize: 13, color: "#475569", margin: "0 0 12px" }}>
        {t('sweep.letTheHostPrepareYourRoom')}
      </p>

      <div style={{ display: "grid", gap: 10 }}>
        <label style={{ display: "grid", gap: 4, fontSize: 13, fontWeight: 600, color: "#0f172a" }}>
          {t('sweep.preferredBedSetup')}
          <select
            value={prefs.bedSetup}
            onChange={(e) => update({ bedSetup: e.target.value as PreArrivalRoomPreferences["bedSetup"] })}
            style={{ minHeight: 40, padding: "8px 10px", borderRadius: 8, border: "1px solid #cbd5e1", fontSize: 14 }}
          >
            <option value="default">{t('bunkPreference.noPreference')}</option>
            <option value="king">{t('sweep.doubleKingBed')}</option>
            <option value="twin">{t('sweep.twinSeparateBeds')}</option>
          </select>
        </label>

        <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14 }}>
          <input
            type="checkbox"
            checked={prefs.extraPillows}
            onChange={(e) => update({ extraPillows: e.target.checked })}
          />
          {t('sweep.extraPillows')}
        </label>

        <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14 }}>
          <input
            type="checkbox"
            checked={prefs.babyCrib}
            onChange={(e) => update({ babyCrib: e.target.checked })}
          />
          {t('sweep.babyCribCot')}
        </label>

        <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14 }}>
          <input
            type="checkbox"
            checked={prefs.groundFloor}
            onChange={(e) => update({ groundFloor: e.target.checked })}
          />
          {t('sweep.groundFloorStepFreeAccess')}
        </label>

        <label style={{ display: "grid", gap: 4, fontSize: 13, fontWeight: 600, color: "#0f172a" }}>
          {t('sweep.additionalRoomNotesOptional')}
          <input
            type="text"
            value={prefs.notes}
            onChange={(e) => update({ notes: e.target.value })}
            placeholder={t('sweep.eGLateArrivalAroundPm')}
            style={{ minHeight: 40, padding: "8px 12px", borderRadius: 8, border: "1px solid #cbd5e1", fontSize: 14 }}
          />
        </label>

        {canPersist && (
          <div style={{ marginTop: 4 }}>
            <button
              type="button"
              data-testid="bnb036-save-room-preferences"
              disabled={saving}
              onClick={() => void handleSave()}
              style={{
                minHeight: 44,
                padding: "8px 16px",
                borderRadius: 8,
                background: "#0f172a",
                color: "#fff",
                fontWeight: 600,
                fontSize: 13,
                border: "none",
                cursor: saving ? "not-allowed" : "pointer",
                opacity: saving ? 0.65 : 1,
              }}
            >
              {saving ? t('preArrival.saving') : t('sweep.savePreferences')}
            </button>
          </div>
        )}
        {savedNotice && <p role="status" style={{ color: "#15803d", fontSize: 13, margin: "4px 0 0" }}>{savedNotice}</p>}
        {error && <p role="alert" style={{ color: "#b91c1c", fontSize: 13, margin: "4px 0 0" }}>{error}</p>}
      </div>
    </section>
  );
}
